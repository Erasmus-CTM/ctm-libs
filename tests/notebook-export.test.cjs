const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const source = fs.readFileSync(path.join(__dirname, '../_extensions/ctm-libs/ui/ctm-export.js'), 'utf8');

function lesson(t, url = 'https://school.example/course/day.html?omitQuery=1#omitHash') {
  const dom = new JSDOM(`<main><h1 class="title">Lesson</h1>
    <h2>Activity</h2><p>Find <span class="math inline">x</span> <em>first</em>.</p>
    <details class="solution" open><p>omitAnswer</p><div id="hidden"></div></details>
    <p hidden>omitHidden</p><div style="display: none"><p>omitInvisible</p></div>
    <div id="start"></div><ol><li><p>Calculate.</p><div id="source"><div class="qpyodide-interactive-area"></div></div></li><li>Finish.</li></ol>
    <div class="py-exercise-cell" id="two"><script>omitTests</script></div>
    <div class="math-exercise-cell" id="three"><p>omitGrade</p></div>
    <section class="ctm-stack" data-ctm-runtime-id="ctm-block-4"><p>omitKey</p></section>
    </main>`, {url, runScripts: 'outside-only'});
  t.after(() => dom.window.close());
  const w = dom.window, d = w.document;
  let draft = 'original', blob;
  w.MathJax = {startup: {document: {getMathItemsWithin: () => [{math: 'x^2'}]}}};
  w.qpyodideCellContainer = {cells: [
    {options: {context: 'interactive'}, insertionLocation: d.querySelector('#source'),
      units: [{getCode: () => draft}, {getCode: () => 'extra()'}]},
    {options: {context: 'setup'}, insertionLocation: d.querySelector('#start'), code: 'seed = 4'},
    {options: {context: 'setup'}, insertionLocation: d.querySelector('#hidden'), code: 'omitHiddenSetup'}
  ]};
  w.CTMStore = {exportItems: () => [{element: d.querySelector('#two'), parts: [
    {kind: 'code', text: 'answer = 3'}, {kind: 'output', text: 'omitOutput'}]}]};
  w.URL.createObjectURL = value => { blob = value; return 'blob:test'; };
  w.HTMLAnchorElement.prototype.click = () => {};
  w.eval(source);
  w.CTMExport.open();
  draft = 'edited = "π"';
  return {w, async read() {
    const action = Array.from(d.querySelectorAll('#ctm-export-view button')).find(b => b.textContent.includes('.ipynb'));
    action.click();
    const reader = new w.FileReader();
    return new Promise((resolve, reject) => {
      reader.onload = () => resolve(JSON.parse(reader.result));
      reader.onerror = reject;
      reader.readAsText(blob);
    });
  }};
}

test('Jupyter download reads current code, front-loads setup and links to activities without carrying results', async t => {
  const {read} = lesson(t);
  const book = await read();
  assert.equal(book.nbformat, 4);
  assert.equal(new Set(book.cells.map(c => c.id)).size, book.cells.length);
  const code = book.cells.filter(c => c.cell_type === 'code');
  assert.deepEqual(code.map(c => c.source), ['seed = 4', 'edited = "π"', 'extra()', 'answer = 3']);
  assert.ok(code.every(c => c.execution_count === null && !c.outputs.length));
  const text = book.cells.map(c => c.source).join('\n');
  assert.doesNotMatch(text, /omit/);
  assert.match(text, /1\. Calculate\.[\s\S]*edited[\s\S]*2\. Finish\./);
  assert.match(text, /Find \$x\^2\$ \*first\*/);
  for (const id of ['two','three','ctm-block-4']) assert.ok(text.includes('day.html#' + id));
});

test('local downloads keep local paths out of shared files', async t => {
  const {read} = lesson(t, 'file:///tmp/class/day.html');
  assert.doesNotMatch(JSON.stringify(await read()), /file:|\/tmp\//);
});

test('exam mode has no notebook action', t => {
  const {w} = lesson(t);
  w.qpyodideExamOutput = true;
  w.CTMExport.open();
  assert.doesNotMatch(w.document.querySelector('#ctm-export-view').textContent, /ipynb/);
});
