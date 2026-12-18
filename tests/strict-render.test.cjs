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
