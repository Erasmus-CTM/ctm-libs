// The same effects as tests/guard-restore.test.cjs, in the real interpreter the guard runs in: Pyodide 0.28.3 with
// numpy, sympy and matplotlib (jsDelivr; PYODIDE_INDEX_URL names a local copy of the distribution, offline).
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
    await py.loadPackage(['numpy', 'sympy', 'matplotlib'], {messageCallback() {}, errorCallback() {}});
    py.runPython('import numpy, sympy, matplotlib');
  } catch (error) {
    if (process.env.CI) throw error;
    return t.skip('Pyodide with numpy, sympy and matplotlib is not available here: ' + String(error).split('\n')[0]);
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
  assert.ok(ok >= 20, output.join('\n'));
});
