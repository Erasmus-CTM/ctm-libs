// Probe the production Lua function in Pandoc with small installed packages.
// Each comparison uses a fresh page cache. No mock hash or saved result.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), {spawnSync} = require('node:child_process');
const C = require('./helpers/ctm-libs.cjs');

test('only changes to the installed grading inputs invalidate results', {skip: !C.hasQuarto}, t => {
  const dir = C.tempdir();
  t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  fs.copyFileSync(path.join(C.library, 'lua/grader.lua'), path.join(dir, 'grader.lua'));
  const cases = {
    all: ['ctm-libs/lua/runtime.lua', 'ctm-libs/lua/checkers.lua', 'ctm-libs/lua/python.lua',
      'ctm-libs/runtime/pyodide-runtime.js', 'ctm-libs/runtime/pyodide-worker.js',
      'ctm-libs/runtime/pyodide-worker-core.js', 'ctm-libs/runtime/pyodide-sympy.json',
      'ctm-libs/runtime/checkers-loader.js', 'ctm-checkers/checkers.json', 'ctm-checkers/ctm-checkers.js',
      'ctm-checkers/ctm-checkers-stack.js', 'ctm-checkers/checker.whl', 'ctm-checkers/stack.whl'],
    math: ['math-exercise/math-exercise.js', 'math-exercise/math-exercise.lua', 'math-exercise/parsons.lua',
      'math-exercise/equiv.lua', 'math-exercise/question-tests.py', 'math-exercise/equiv-admit.mjs'],
    python: ['py-exercise/py-exercise.js', 'py-exercise/py-exercise.lua', 'py-exercise/check-calls.lua',
      'py-exercise/render_checks.py'],
    stack: ['ctm-stack/backends/maxima.js', 'ctm-stack/backends/sympy.js',
      'ctm-stack/ctm-stack.js', 'ctm-stack/ctm-stack.lua', 'ctm-stack/ctm_stack_native.py'],
    native: ['ctm-stack/native/release.json', 'ctm-stack/native/stack-pin.json',
      'ctm-stack/native/question-engine.js', 'ctm-stack/native/equiv-engine.js', 'ctm-stack/native/browser-worker.js',
      'ctm-stack/native/maxima-parser.cjs', 'ctm-stack/native/units-maximalocal.mac',
      'ctm-stack/native/classified-errcatch.lisp', 'ctm-stack/native/maxima.wasm'],
    none: ['ctm-libs/ui/ctm-store.js', 'ctm-libs/ui/ctm-progress.js', 'ctm-libs/ui/ctm-layout.js',
      'ctm-libs/ui/ctm-parsons-input.js', 'ctm-libs/ui/ctm-export.js', 'ctm-libs/ui/ctm-settings.js',
      'ctm-libs/lua/ui.lua', 'ctm-libs/lua/layout.lua', 'ctm-libs/lua/locale.lua', 'ctm-libs/lua/store.lua',
      'ctm-libs/lua/grader.lua', 'ctm-libs/feedback/ai-feedback.js', 'ctm-libs/locales/ui.js',
      'ctm-checkers/native-authoring/review.py', 'math-exercise/math-store.js', 'math-exercise/math-exercise.css',
      'py-exercise/py-exercise-feedback.js', 'ctm-stack/native/feedback.js', 'ctm-stack/print-tex.lua',
      'ctm-stack/stack-board/host.js', 'ctm-stack/native/__pycache__/x.pyc']
  };
  C.write(dir, Object.fromEntries(Object.values(cases).flat().map(p => [p, 'initial\n'])));
  C.write(dir, {'cases.json': JSON.stringify(cases), 'probe.lua': `
local function write(path, bytes)
  local file = assert(io.open(path, 'wb'))
  file:write(bytes)
  file:close()
end
quarto = {json = pandoc.json}
local function page()
  local grade = dofile('grader.lua')({dir = 'ctm-libs', deps = {folder = function(name) return name end}})
  assert(grade('pyodide-interaktiv') == nil and grade('choice-exercise') == nil)
  return {math = grade('math-exercise'), python = grade('py-exercise'), stack = grade('ctm-stack')}
end
local base = page()
local function check(kind, path)
  local current = page()
  for key, old in pairs(base) do
    local changed = kind == key or kind == 'all' or (kind == 'native' and key ~= 'python')
    assert((current[key] ~= old) == changed, path .. ' -> ' .. key)
  end
end
local file = assert(io.open('cases.json'))
for kind, paths in pairs(pandoc.json.decode(file:read('a'))) do
  for _, path in ipairs(paths) do
    write(path, 'edit')
    check(kind, path)
    write(path, 'initial\\n')
  end
end
file:close()
write('ctm-checkers/new.payload', 'new')
check('all', 'new payload')
os.remove('ctm-checkers/new.payload')
local path = 'py-exercise/py-exercise.js'
write(path, 'initial\\r\\n')
check('none', 'text line endings')
write('ctm-checkers/checker.whl', 'initial\\r\\n')
check('all', 'wheel bytes')
write('ctm-checkers/checker.whl', 'initial\\n')
os.remove(path)
check('python', 'removed grader')
write(path, 'presentation change')
write('ctm-assessment/grading.json', pandoc.json.encode({[path] = {
  content = pandoc.utils.sha1('presentation change'), grading = pandoc.utils.sha1('initial\\n')}}))
check('none', 'reviewed UI edit in a mixed file')
write(path, 'actual grader change')
check('python', 'unreviewed change in the same file')
print('grader checks passed')
`, 'ctm-assessment/grading.json': '{}'});
  const r = spawnSync(C.quarto, ['pandoc', '-f', 'markdown', '-t', 'plain', '--lua-filter=probe.lua'],
    {cwd: dir, input: '', encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /grader checks passed/);
});
