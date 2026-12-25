// ctm-assessment: strict: true turns every warning of a CTM filter into an error. The warnings are still
// printed; the render stops after the last filter (ctm-libs-end) and names all of them.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const C = require('./helpers/ctm-libs.cjs');
const skip = C.hasQuarto ? false : 'Quarto required';

const END = '_extensions/ctm-libs/ctm-libs-end.lua';
function withProject(files, run) {
  const dir = C.tempdir('ctm-strict-');
  try {
    C.install(dir);
    C.write(dir, files);
    return run(dir);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}
const project = (settings, filters = `[ctm-libs, ${END}]`) => 'project:\n  type: default\n  render: [page.qmd]\nfilters: ' + filters + '\n' + settings;
const page = front => '---\ntitle: t\n' + front + '---\n\nPlain text.\n';
const UNKNOWN = 'ai-feedback:\n  modle: typo\n';

test('without strict, an unknown option only warns', {skip}, () => withProject({
  '_quarto.yml': project(UNKNOWN),
  'page.qmd': page(''),
}, dir => {
  const r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /ai-feedback: unknown option modle/);
}));

test('strict: true stops the render and names every warning, once', {skip}, () => withProject({
  '_quarto.yml': project(UNKNOWN + 'ctm-assessment:\n  strict: true\n  python-preload: idle\n'),
  'page.qmd': page(''),
}, dir => {
  const r = C.render(dir);
  assert.notEqual(r.status, 0, 'the render must fail');
  assert.match(r.stderr, /strict: true stops the render, because the CTM filters gave 2 warnings/);
  assert.match(r.stderr, /- ai-feedback: unknown option modle/);
  assert.match(r.stderr, /- ctm-assessment: unknown option python-preload/);
  assert.equal(fs.existsSync(dir + '/page.html'), false, 'no page is written');
}));

test('strict: true on the page alone makes that page fail; the key is known, so it adds no warning of its own', {skip}, () => withProject({
  '_quarto.yml': project(''),
  'page.qmd': page('ctm-assessment:\n  strict: true\nai-feedback:\n  modle: typo\n'),
}, dir => {
  const r = C.render(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /gave 1 warning:/);
  assert.doesNotMatch(r.stderr, /unknown option strict/);
}));

test('printed files report misspelt settings and apply project strict mode', {skip}, () => withProject({
  '_quarto.yml': project(UNKNOWN + 'ctm-assessment:\n  strict: true\n'),
  'page.qmd': page('ctm-assessment:\n  lang: de\n'),
}, dir => {
  for (const format of ['gfm', 'docx', 'latex']) {
    const r = C.render(dir, ['--to', format]);
    assert.notEqual(r.status, 0, format);
    assert.match(r.stderr, /strict: true stops the render/);
    assert.match(r.stderr, /ai-feedback: unknown option modle/);
  }
}));

test('strict: true with no warning builds normally', {skip}, () => withProject({
  '_quarto.yml': project('ctm-assessment:\n  strict: true\n'),
  'page.qmd': page(''),
}, dir => {
  const r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(fs.existsSync(dir + '/page.html'), true);
}));

test('strict must be true or false', {skip}, () => withProject({
  '_quarto.yml': project('ctm-assessment:\n  strict: maybe\n'),
  'page.qmd': page(''),
}, dir => {
  const r = C.render(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /ctm-assessment: strict must be/);
}));

test('strict without the last filter stops with a clear message instead of missing warnings', {skip}, () => withProject({
  '_quarto.yml': project(UNKNOWN + 'ctm-assessment:\n  strict: true\n', '[ctm-libs]'),
  'page.qmd': page(''),
}, dir => {
  const r = C.render(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /strict: true needs the ctm-assessment filter/);
}));

test('maths settings accept shared keys and catch spelling mistakes on the page', {skip}, () => withProject({
  '_quarto.yml': project('ctm-assessment:\n  strict: true\nmath-exercise:\n  lang: en\n  save: answers\n  stop-after: 10\n  feedback: false\n'),
  'page.qmd': page('math-exercise:\n  feedbak: false\n'),
}, dir => {
  const r = C.render(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /math-exercise: unknown option feedbak/);
  assert.doesNotMatch(r.stderr, /unknown option (lang|save|stop-after|feedback)\b/);
}));

// py-exercise, choice-exercise, stack and pyodide: the component names the keys it reads (ctm.settings.declare); every other
// key of its section then warns, and stops a strict build. The probe component stands in for it.
function withComponent(files, run) {
  const dir = C.tempdir('ctm-strict-');
  try {
    C.installPackage(dir); C.install(dir); C.installProbe(dir);
    C.write(dir, files);
    return run(dir);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}
const componentProject = settings => project(settings, `[ctm-libs, probe, ${END}]`);
const declare = (section, keys) => C.probe('unknown-' + section, 'return ctm.settings.declare("' + section + '", {'
  + keys.map(key => '"' + key + '"').join(', ') + '})');
const PYODIDE_KEYS = ['feedback', 'packages', 'preload-packages', 'html-autoexec'];
const CHOICE_KEYS = ['feedback', 'shuffle', 'partial-credit', 'reason'];

test('a declared section warns about each misspelt key, naming where it was written', {skip}, () => withComponent({
  '_quarto.yml': componentProject('pyodide:\n  preload-packges: auto\n  feedback: true\n'),
  'page.qmd': page('pyodide:\n  feedbak: true\n  lang: nb\n') + declare('pyodide', PYODIDE_KEYS),
}, dir => {
  const r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /pyodide: unknown option feedbak \(page\.qmd\) is ignored\. Known options: stop-after, lang, save, feedback, packages, preload-packages, html-autoexec\./);
  assert.match(r.stderr, /pyodide: unknown option preload-packges \(_quarto\.yml\) is ignored/);
  assert.doesNotMatch(r.stderr, /unknown option (feedback|lang)\b/);
  assert.deepEqual(C.probes(C.html(dir, 'page.qmd'))['unknown-pyodide'], ['feedbak', 'preload-packges']);
}));

test('strict: true stops the render for a misspelt key of a declared section', {skip}, () => withComponent({
  '_quarto.yml': componentProject('ctm-assessment:\n  strict: true\npyodide:\n  feedbak: true\n'),
  'page.qmd': page('') + declare('pyodide', PYODIDE_KEYS),
}, dir => {
  const r = C.render(dir);
  assert.notEqual(r.status, 0, 'the render must fail');
  assert.match(r.stderr, /gave 1 warning:/);
  assert.match(r.stderr, /- pyodide: unknown option feedbak \(_quarto\.yml\) is ignored/);
  assert.equal(fs.existsSync(dir + '/page.html'), false, 'no page is written');
}));

test('choice-exercise: a misspelt key warns with the known keys, and strict: true stops the render', {skip}, () => withComponent({
  '_quarto.yml': componentProject('choice-exercise:\n  shufle: false\n  reason: auto\n'),
  'page.qmd': page('') + declare('choice-exercise', CHOICE_KEYS),
}, dir => {
  let r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /choice-exercise: unknown option shufle \(_quarto\.yml\) is ignored\. Known options: lang, save, feedback, shuffle, partial-credit, reason\./);
  assert.doesNotMatch(r.stderr, /unknown option reason\b/);
  assert.deepEqual(C.probes(C.html(dir, 'page.qmd'))['unknown-choice-exercise'], ['shufle']);
  fs.rmSync(dir + '/page.html');
  fs.appendFileSync(dir + '/_quarto.yml', 'ctm-assessment:\n  strict: true\n');
  r = C.render(dir);
  assert.notEqual(r.status, 0, 'the render must fail');
  assert.match(r.stderr, /gave 1 warning:/);
  assert.match(r.stderr, /- choice-exercise: unknown option shufle \(_quarto\.yml\) is ignored/);
  assert.equal(fs.existsSync(dir + '/page.html'), false, 'no page is written');
}));

// A choice is checked at once, so there is no check to stop.
test('stop-after is no key of choice-exercise, but the course may set it for the other components', {skip}, () => withComponent({
  '_quarto.yml': componentProject('choice-exercise:\n  stop-after: 5\npy-exercise:\n  stop-after: 5\nctm-assessment:\n  stop-after: 9\n'),
  'page.qmd': page('') + declare('choice-exercise', CHOICE_KEYS) + declare('py-exercise', ['feedback']),
}, dir => {
  let r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /choice-exercise: unknown option stop-after \(_quarto\.yml\) is ignored\. Known options: lang, save, feedback, shuffle, partial-credit, reason\./);
  assert.equal(r.stderr.match(/unknown option/g).length, 1);
  const p = C.probes(C.html(dir, 'page.qmd'));
  assert.deepEqual([p['unknown-choice-exercise'], p['unknown-py-exercise']], [['stop-after'], []]);
  fs.appendFileSync(dir + '/_quarto.yml', '  strict: true\n');
  r = C.render(dir);
  assert.notEqual(r.status, 0, 'the render must fail');
  assert.match(r.stderr, /gave 1 warning:/);
  // Without the key in its own section, the course's value gives no warning.
  C.write(dir, {'_quarto.yml': componentProject('py-exercise:\n  stop-after: 5\nctm-assessment:\n  stop-after: 9\n  strict: true\n')});
  r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
}));

test('a section whose component declares nothing is not checked, also under strict', {skip}, () => withComponent({
  '_quarto.yml': componentProject('ctm-assessment:\n  strict: true\npyodide:\n  feedbak: true\npy-exercise:\n  submision: true\nstack:\n  cass: sympy\nchoice-exercise:\n  shufle: true\n'),
  'page.qmd': page('') + C.probe('nothing', 'return 1'),
}, dir => {
  const r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /unknown option/);
}));

test('shared keys are known in every component section; each section is checked against its own list', {skip}, () => withComponent({
  '_quarto.yml': componentProject('ctm-assessment:\n  strict: true\npy-exercise:\n  lang: en\n  save: none\n  stop-after: 5\n  feedback: true\n'
    + 'choice-exercise:\n  lang: nn\n  save: none\n  shuffle: keep-last\n  partial-credit: true\n'
    + 'stack:\n  cas: sympy\n  validation: button\n'),
  'page.qmd': page('py-exercise:\n  submission-key: course\n')
    + declare('py-exercise', ['feedback', 'forbidden-imports', 'forbidden-keywords', 'show-test-hints', 'submission', 'submission-key'])
    + declare('choice-exercise', CHOICE_KEYS)
    + declare('stack', ['cas', 'validation', 'feedback', 'source-panels', 'runtime-url'])
    + declare('pyodide', PYODIDE_KEYS),
}, dir => {
  const r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /unknown option/);
  const p = C.probes(C.html(dir, 'page.qmd'));
  assert.deepEqual([p['unknown-py-exercise'], p['unknown-choice-exercise'], p['unknown-stack'], p['unknown-pyodide']], [[], [], [], []]);
}));

test('a key declared twice on a page warns once', {skip}, () => withComponent({
  '_quarto.yml': componentProject('stack:\n  cass: sympy\n'),
  'page.qmd': page('') + declare('stack', ['cas']) + C.probe('again', 'return ctm.settings.declare("stack", {"cas"})'),
}, dir => {
  const r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr.match(/stack: unknown option cass/g).length, 1);
  assert.deepEqual(C.probes(C.html(dir, 'page.qmd')).again, ['cass']);
}));

test('ctm.settings.declare takes only the component sections', {skip}, () => withComponent({
  '_quarto.yml': componentProject('math-exercise:\n  feedback: true\n'),
  'page.qmd': page('') + declare('math-exercise', ['feedback']),
}, dir => {
  const r = C.render(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /ctm\.settings\.declare takes the section py-exercise, choice-exercise, stack or pyodide \(found math-exercise\)/);
}));
