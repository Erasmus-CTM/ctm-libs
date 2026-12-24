// AGPL-3.0-or-later. Slides load the same formula renderer as pages, and not the one of reveal.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');
const table = JSON.parse(fs.readFileSync(path.join(C.library, 'assets.json'), 'utf8'));
const pinned = 'https://cdn.jsdelivr.net/npm/mathjax@' + table.assets.mathjax3.version + '/es5/tex-chtml-full.js';

const runtime = fs.readFileSync(path.join(C.library, 'runtime/pyodide-runtime.js'), 'utf8');
const versions = {...Object.fromEntries(Object.entries(table.assets).map(([name, asset]) => [name, asset.version])),
  pyodide: runtime.match(/var indexURL = '[^']+\/v([^/]+)\/full\/';/)[1]};

function render(format, method = '', local = false, options = '', project = '') {
  const dir = C.tempdir('ctm-slides-math-');
  try {
    C.install(dir);
    C.write(dir, {
      '_quarto.yml': 'project:\n  type: default\n  resources: ["_ctm-assets/**"]\nfilters: [ctm-libs]\nai-feedback:\n  enabled: false\n'
        + (local ? 'format:\n  html:\n    theme: [default, offline.scss]\n' + project + 'ctm-assessment:\n  assets: local\n' : ''),
      ...(local ? {'offline.scss': '/*-- scss:defaults --*/\n$web-font-path: false;\n', '_ctm-assets/manifest.json': JSON.stringify({v: 1, versions, files: {}})} : {}),
      'deck.qmd': '---\ntitle: Formulas\nformat:\n  ' + format + ':\n    theme: default\n' + options + method
        + '---\n\n## One\n\nInline $x^2+1$.\n\n$$\\int_0^1 x\\,dx$$\n'
    });
    const result = C.render(dir, ['deck.qmd'], {CTM_COMPONENT_DEV: '1'});
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const html = C.html(dir, 'deck.qmd'), doc = new JSDOM(html).window.document;
    const sources = [...doc.querySelectorAll('script[src]')].map(script => script.getAttribute('src'));
    return {html, log: result.stdout + result.stderr, formulas: doc.querySelectorAll('span.math').length, mathjax: sources.filter(source => /mathjax[@/]/i.test(source)), katex: sources.filter(source => /katex/i.test(source))};
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}
const address = url => '    html-math-method:\n      method: mathjax\n      url: "' + url + '"\n';
const own = 'https://example.org/mathjax@3.1.0/es5/tex-chtml.js?a=1&b=2';

for (const [name, method, expected] of [
  ['by default', '', pinned],
  ['with html-math-method: mathjax', '    html-math-method: mathjax\n', pinned],
  ['with a MathJax 2 address without a configuration, which only the plugin of reveal.js can start', address('https://cdn.jsdelivr.net/npm/mathjax@2.7.5/MathJax.js'), pinned],
  ['with such an address on the course\'s own server', address('https://example.org/libs/MathJax.js'), pinned],
  ['with a MathJax 2 that starts by itself', address('https://example.org/mathjax/2.7.9/MathJax.js?config=TeX-AMS'), 'https://example.org/mathjax/2.7.9/MathJax.js?config=TeX-AMS'],
  ['with the course\'s own address', address(own), own],
]) {
  test('a deck loads one MathJax ' + name, {skip: !C.hasQuarto}, () => {
    const deck = render('revealjs', method);
    assert.equal(deck.formulas, 2);
    assert.deepEqual(deck.mathjax, [expected]);
    assert.doesNotMatch(deck.html, /RevealMath/);
    assert.match(deck.html, /Reveal\?\.layout\?\.\(\)/);
  });
}
test('a deck with local files loads the local MathJax, also when the course names an address', {skip: !C.hasQuarto}, () => {
  const deck = render('revealjs', address(own), true);
  assert.equal(deck.mathjax.length, 1);
  assert.match(deck.mathjax[0], /^(?!https?:).*_ctm-assets\/.*\/es5\/tex-chtml-full\.js$/);
  assert.doesNotMatch(deck.log, /need the network/);
});
for (const format of ['revealjs', 'html']) {
  test('an embedded file with local assets says that its formulas need the network: ' + format, {skip: !C.hasQuarto}, () => {
    const embedded = '    embed-resources: true\n', warning = /formulas in this file need the network/, web = /https:\/\/[^"' ]*mathjax@\d/;
    const file = render(format, '', true, embedded);
    assert.match(file.log, warning);
    assert.match(file.html, web, 'when Quarto carries MathJax in the file, the warning can go');
    const whole = render(format, '', true, embedded + '    self-contained-math: true\n');
    assert.doesNotMatch(whole.log, warning);
    assert.doesNotMatch(render(format, '', false, embedded).log, warning, 'without assets: local nobody expects otherwise');
    const other = (format === 'html' ? '  revealjs:\n' : '') + embedded;
    assert.doesNotMatch(render(format, '', true, '', other).log, warning, 'the setting of another format does not count');
  });
}
test('a deck with KaTeX loads KaTeX and no MathJax', {skip: !C.hasQuarto}, () => {
  const deck = render('revealjs', '    html-math-method: katex\n');
  assert.equal(deck.katex.length, 1);
  assert.deepEqual(deck.mathjax, []);
  assert.doesNotMatch(deck.html, /RevealMath|Reveal\?\.layout/);
});
test('a page keeps its MathJax and gets nothing for slides', {skip: !C.hasQuarto}, () => {
  const page = render('html');
  assert.deepEqual(page.mathjax, [pinned]);
  assert.doesNotMatch(page.html, /Reveal\?\.layout/);
});
