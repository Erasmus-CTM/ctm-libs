// The interpreter state the runtime's guard puts back after a run of learner code (audit part 2, F12): the
// attributes of CTM's own modules, math/cmath, random, warnings, numpy, matplotlib, sympy printing, the files of
// the working folder, the learner's own modules, sys.argv, os.environ and more. The guard is Python in
// runtime/pyodide-runtime.js (GUARD_PY); tests/guard_restore.py runs it with CPython, one test per effect.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const vm = require('node:vm'), {spawnSync} = require('node:child_process');
const C = require('./helpers/ctm-libs.cjs');

function guardSource() {
  const text = fs.readFileSync(path.join(C.library, 'runtime', 'pyodide-runtime.js'), 'utf8');
  const body = /var GUARD_PY = \[\n([\s\S]*?)\n\s*\]\.join\('\\n'\);/.exec(text)[1];
  return vm.runInNewContext('[' + body + '].join("\\n")');
}
const python = spawnSync('python3', ['-c', 'import numpy, sympy, matplotlib, pandas'], {encoding: 'utf8'});
// Under CI a missing package is a failure: the job installs them.
const skip = python.status === 0 || process.env.CI ? false : 'python3 with numpy, sympy, matplotlib and pandas is needed';

test('the guard puts back what ordinary learner code changes', {skip, timeout: 120000}, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctm-guard-'));
  try {
    const file = path.join(dir, 'guard.py');
    fs.writeFileSync(file, guardSource());
    const run = spawnSync('python3', [path.join(__dirname, 'guard_restore.py'), file, '-v'], {encoding: 'utf8', cwd: dir, env: {...process.env, MPLBACKEND: 'Agg', MPLCONFIGDIR: dir}});
    assert.equal(run.status, 0, run.stderr);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});
