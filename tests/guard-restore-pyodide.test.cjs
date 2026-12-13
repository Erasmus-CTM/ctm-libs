// The same effects as tests/guard-restore.test.cjs, in the real interpreter the guard runs in: Pyodide 0.28.3 with
// numpy, sympy, matplotlib and pandas (jsDelivr; PYODIDE_INDEX_URL names a local copy of the distribution, offline).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const C = require('./helpers/ctm-libs.cjs');

function guardSource() {
  const text = fs.readFileSync(path.join(C.library, 'runtime', 'pyodide-runtime.js'), 'utf8');
  const body = /var GUARD_PY = \[\n([\s\S]*?)\n\s*\]\.join\('\\n'\);/.exec(text)[1];
  return vm.runInNewContext('[' + body + '].join("\\n")');
}

test('Pyodide: the guard puts back what ordinary learner code changes', {timeout: 600000}, async t => {
  const {loadPyodide} = require('pyodide');
  let py;
  try {
    py = await loadPyodide({...(process.env.PYODIDE_INDEX_URL ? {indexURL: process.env.PYODIDE_INDEX_URL} : {}), env: {MPLBACKEND: 'Agg'}});
    await py.loadPackage(['numpy', 'sympy', 'matplotlib', 'pandas'], {messageCallback() {}, errorCallback() {}});
    py.runPython('import numpy, sympy, matplotlib, pandas');
  } catch (error) {
    if (process.env.CI) throw error;
    return t.skip('Pyodide with numpy, sympy, matplotlib and pandas is not available here: ' + String(error).split('\n')[0]);
  }
  py.FS.writeFile('/guard.py', guardSource());
  py.FS.writeFile('/tests.py', fs.readFileSync(path.join(__dirname, 'guard_restore.py')));
  const output = [];
  py.setStdout({batched: text => output.push(text)}); py.setStderr({batched: text => output.push(text)});
  const ok = py.runPython([
    'import sys, unittest',
    'sys.argv = ["tests", "/guard.py"]',
    'namespace = {"__name__": "guard_tests"}',
    'exec(compile(open("/tests.py").read(), "/tests.py", "exec"), namespace)',
    'result = unittest.TextTestRunner(verbosity=1).run(unittest.defaultTestLoader.loadTestsFromTestCase(namespace["Restored"]))',
    'result.wasSuccessful() and result.testsRun',
  ].join('\n'));
  assert.ok(ok >= 35, output.join('\n'));
});

// The case of the audit's second review: the working folder is "/", and numpy, pandas and matplotlib are imported for
// the first time during a run. The guard must not drop them (a later matplotlib run failed until a reload).
test('Pyodide: numpy, pandas and matplotlib imported during a run at the root stay usable', {timeout: 600000}, async t => {
  const {loadPyodide} = require('pyodide');
  let py;
  try {
    py = await loadPyodide({...(process.env.PYODIDE_INDEX_URL ? {indexURL: process.env.PYODIDE_INDEX_URL} : {}), env: {MPLBACKEND: 'Agg'}});
    await py.loadPackage(['numpy', 'matplotlib', 'pandas'], {messageCallback() {}, errorCallback() {}});
  } catch (error) {
    if (process.env.CI) throw error;
    return t.skip('Pyodide with numpy, matplotlib and pandas is not available here: ' + String(error).split('\n')[0]);
  }
  py.globals.set('guard_source', guardSource());
  const result = py.runPython([
    'import sys, types, os, warnings',
    'warnings.simplefilter("ignore")',
    'guard = types.ModuleType("_ctm_guard"); exec(guard_source, guard.__dict__)',
    'os.chdir("/")',
    'assert not any(name in sys.modules for name in ("numpy", "pandas", "matplotlib"))',
    'def run(code):',
    '    state = guard.snapshot(True)',
    '    try:',
    '        exec(code, {})',
    '    finally:',
    '        guard.restore(state)',
    'run("import numpy as np, pandas as pd, matplotlib.pyplot as plt\\nplt.plot(np.arange(3))\\nprint(pd.Series([1, 2]).sum())")',
    'imported = ["numpy" in sys.modules, "pandas" in sys.modules, "matplotlib.pyplot" in sys.modules]',
    'run("import numpy as np, matplotlib.pyplot as plt\\nplt.plot(np.arange(4))\\nplt.close(\\"all\\")")',
    'run("import pandas as pd\\nprint(pd.Series([3]).sum())")',
    'imported + [getattr(guard, "FAILED", [])]',
  ].join('\n')).toJs();
  assert.deepEqual(result.slice(0, 3), [true, true, true]);
  assert.deepEqual([...result[3]], []);
});

// Runs as py-exercise makes them: runPythonAsync, each with a context of its own. The random numbers of consecutive runs
// differ (they were the same, run after run, when the state was put back with setstate), a seed does not reach the next
// run, and the decimal context of the page is put back in place.
test('Pyodide: consecutive runs under runPythonAsync draw different random numbers, and the decimal context is put back', {timeout: 600000}, async t => {
  const {loadPyodide} = require('pyodide');
  let py;
  try {
    py = await loadPyodide({...(process.env.PYODIDE_INDEX_URL ? {indexURL: process.env.PYODIDE_INDEX_URL} : {}), env: {MPLBACKEND: 'Agg'}});
    await py.loadPackage(['numpy'], {messageCallback() {}, errorCallback() {}});
  } catch (error) {
    if (process.env.CI) throw error;
    return t.skip('Pyodide with numpy is not available here: ' + String(error).split('\n')[0]);
  }
  py.globals.set('guard_source', guardSource());
  py.runPython([
    'import types, decimal, numpy, random',
    'guard = types.ModuleType("_ctm_guard"); exec(guard_source, guard.__dict__)',
    'decimal.getcontext().prec = 11',
    'random.seed(42); numpy.random.seed(42)',   // the page's own streams
    'drawn = []',
  ].join('\n'));
  const run = async code => {
    py.globals.set('learner_code', code);
    await py.runPythonAsync('state = guard.snapshot(True)\ntry:\n    exec(learner_code, {"drawn": drawn})\nfinally:\n    guard.restore(state)\nassert guard.FAILED == [], guard.FAILED');
  };
  for (let i = 0; i < 3; i++) await run('import random\nimport numpy as np\ndrawn.append((random.randint(1, 10**9), int(np.random.randint(1, 10**9))))');
  await run('import random, numpy as np, decimal\nrandom.seed(1)\nnp.random.seed(1)\ndecimal.getcontext().prec = 3');
  await run('import random\nimport numpy as np\ndrawn.append((random.randint(1, 10**9), int(np.random.randint(1, 10**9))))');
  const [stream, pairs, precision, seeded] = py.runPython('[[random.random() == random.Random(42).random(), float(numpy.random.rand()) == float(numpy.random.RandomState(42).rand())], [list(p) for p in drawn], decimal.getcontext().prec, [random.randint(1, 10**9) == random.Random(1).randint(1, 10**9)]]').toJs();
  assert.equal(new Set(pairs.slice(0, 3).map(p => p[0])).size, 3, 'random: ' + JSON.stringify(pairs));
  assert.equal(new Set(pairs.slice(0, 3).map(p => p[1])).size, 3, 'numpy: ' + JSON.stringify(pairs));
  assert.equal(precision, 11, 'the decimal precision of the page');
  assert.ok(pairs.length === 4 && seeded[0] === false);
  assert.deepEqual([...stream], [true, true], 'the page\'s own random streams (seed 42) go on as if no run had happened');
});
