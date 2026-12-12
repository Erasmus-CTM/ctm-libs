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
