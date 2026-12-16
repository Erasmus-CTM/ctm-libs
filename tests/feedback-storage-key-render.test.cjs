// The author's `ctm-assessment: storage-key` reaches the page's AI-feedback configuration, so the
// AI settings are kept under the same course name as the saved answers.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs');
const C = require('./helpers/ctm-libs.cjs');

function build(settings) {
  const dir = C.tempdir('ctm-feedback-storage-key-');
  try {
    C.installPackage(dir); C.install(dir);
    C.write(dir, {'_quarto.yml': 'project:\n  type: default\n  render: [page.qmd]\nfilters: [ctm-libs]\n' + settings,
      'page.qmd': '---\ntitle: test\n---\n\n::: {.ai-feedback}\nA task\n:::\n'});
    const r = C.render(dir); assert.equal(r.status, 0, r.stderr);
    return JSON.parse(C.html(dir, 'page.qmd').match(/window\.__aiFeedbackConfig = (.*?);<\/script>/s)[1]);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}

test('the storage-key reaches the AI-feedback configuration', {skip: !C.hasQuarto}, () => {
  assert.equal(build('ctm-assessment:\n  storage-key: linear-algebra-2027\n').storageKey, 'linear-algebra-2027');
});

test('without a storage-key the configuration has none, so the site root decides', {skip: !C.hasQuarto}, () => {
  assert.equal(build('').storageKey, undefined);
});
