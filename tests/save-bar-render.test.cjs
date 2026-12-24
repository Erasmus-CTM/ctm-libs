// AGPL-3.0-or-later. The bar for saved answers and the lecture/reading switch are no content of the author's: no slide of their
// own in a deck, no place in the grid of a dashboard, and no text of the page in the site search and in listings.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');
const skip = C.hasQuarto ? false : 'Quarto required';
const step = '::: {.reading-step title="Why"}\nBecause.\n:::\n';

// Every page that names component.lua has one saved exercise.
function render(files, check, project = 'type: default') {
  const dir = C.tempdir('ctm-save-bar-');
  try {
    C.installPackage(dir);
    C.install(dir);
    C.write(dir, {
      '_quarto.yml': 'project:\n  ' + project + '\nfilters: [ctm-libs, component.lua, _extensions/ctm-libs/ctm-libs-end.lua]\n',
      'component.lua': `local ctm = rawget(_G, '__ctmLibs')
return {{Pandoc = function(doc)
  if doc.meta['no-exercise'] then return nil end
  ctm.ui.exercise({component = 'math-exercise', id = 'saved', source = '0123456789abcdef'})
end}}`,
      ...files
    });
    const result = C.render(dir);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    check(name => new JSDOM(fs.readFileSync(path.join(dir, name), 'utf8')).window.document, dir);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}
const deck = (title, body) => '---\ntitle: ' + title + '\nformat: revealjs\n---\n\n' + body;
const slides = doc => [...doc.querySelectorAll('.reveal .slides section')].filter(slide => !slide.querySelector('section'));

test('a deck has the slides of its author and no slide for the bar or the switch', {skip}, () => render({
  'plain.qmd': deck('Plain', '## One\n\nFirst.\n\n## Two\n\nSecond.\n'),
  'steps.qmd': deck('Steps', '## One\n\nFirst.\n\n## Two\n\n' + step),
  'parts.qmd': deck('Parts', '# Part\n\n## One\n\n' + step + '\n# End\n'),
  'bare.qmd': deck('Bare', 'No heading.\n\n' + step),
  'hidden.qmd': deck('Hidden', '## Notes {visibility="hidden"}\n\nx\n\n## One\n\n' + step + '\n## Backup {visibility="hidden"}\n\nx\n'),
  'marker.qmd': deck('Marker', '## One\n\nFirst.\n\n## Two\n\n::: {.modes}\n:::\n\n' + step),
}, read => {
  const switchOn = {};
  for (const [name, expected] of Object.entries({plain: ['one', 'two'], steps: ['one', 'two'], parts: ['part', 'one', 'end'], bare: [''], hidden: ['one'], marker: ['one', 'two']})) {
    const doc = read(name + '.html');
    assert.deepEqual(slides(doc).map(slide => slide.id), ['title-slide', ...expected], name);
    assert.equal(doc.querySelectorAll('.ctm-save-bar').length, 0, name + ': the bar is no part of a slide');
    assert.equal(doc.querySelectorAll('template.ctm-save-holder').length, 1, name);
    assert.equal(doc.querySelectorAll('#ctm-store-manifest').length, 1, name);
    switchOn[name] = [...doc.querySelectorAll('.ctm-modes')].map(node => node.closest('section').id);
  }
  assert.deepEqual(switchOn, {plain: [], steps: ['one'], parts: ['part'], bare: [''], hidden: ['one'], marker: ['two']});
  const first = read('steps.html').querySelector('#one');
  assert.deepEqual([...first.children].slice(0, 3).map(node => node.className || node.localName), ['h2', 'ctm-modes', 'p'], 'below the heading');
}));

test('the bar comes last on a page, in front of the data that starts the script', {skip}, () => render({
  'page.qmd': '---\ntitle: Page\n---\n\nThe first words.\n\n' + step
}, read => {
  const doc = read('page.html'), holder = doc.querySelector('template.ctm-save-holder');
  assert.equal(holder.nextElementSibling.id, 'ctm-store-manifest');
  assert.equal(holder.content.querySelectorAll('.ctm-save-bar[hidden] button').length, 4);
  assert.ok(doc.querySelector('.ctm-modes').compareDocumentPosition(doc.querySelector('main p')) & 4, 'the switch stays at the top of a page');
}));

test('the bar takes no place in the grid of a dashboard', {skip}, () => render({
  'board.qmd': '---\ntitle: Board\nformat: dashboard\n---\n\n::: {.card title="A"}\nText A.\n:::\n\n::: {.card title="B"}\nText B.\n:::\n'
}, read => {
  const doc = read('board.html');
  assert.deepEqual([...doc.querySelectorAll('template.ctm-save-holder, #ctm-store-manifest')].map(node => node.parentElement.localName), ['body', 'body']);
}));

test('the site search and a listing show the words of the page, not those of the bar', {skip}, () => render({
  'index.qmd': '---\ntitle: Weeks\nno-exercise: true\nlisting:\n  contents: "week*.qmd"\n---\n',
  'week1.qmd': '---\ntitle: Week 1\n---\n\nDeterminants tell more than one thing.\n',
  'week2.qmd': '---\ntitle: Week 2\n---\n\nEigenvalues.\n\n## More\n\nThe last words.\n',
}, (read, dir) => {
  const index = JSON.parse(fs.readFileSync(path.join(dir, '_site/search.json'), 'utf8'));
  assert.ok(index.some(entry => entry.href === 'week1.html' && entry.text === 'Determinants tell more than one thing.'), JSON.stringify(index));
  for (const entry of index) assert.doesNotMatch(entry.text, /saved only in this browser|Export my answers/, entry.href);
  assert.deepEqual([...read('_site/index.html').querySelectorAll('.listing-description')].map(node => node.textContent.trim()).sort(),
    ['Determinants tell more than one thing.', 'Eigenvalues.']);
}, 'type: website\nwebsite:\n  title: Course\n  navbar:\n    left: [index.qmd]'));
