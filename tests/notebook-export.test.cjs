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
  async function download(label) {
    const action = Array.from(d.querySelectorAll('#ctm-export-view button')).find(b => b.textContent.includes(label));
    action.click();
    const reader = new w.FileReader();
    return new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsText(blob);
    });
  }
  return {w, download, read: async () => JSON.parse(await download('.ipynb'))};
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

test('copy and text downloads refresh work edited after opening the panel', async t => {
  const {w, download} = lesson(t);
  const preview = w.document.querySelector('#ctm-export-view textarea');
  assert.match(preview.value, /original/);
  let copied;
  w.CTMCopy = {text(value) { copied = value; }};
  w.document.querySelector('#ctm-export-view button').click();
  assert.match(copied, /edited = "π"/);
  assert.equal(preview.value, copied);
  const unit = w.qpyodideCellContainer.cells[0].units[0];
  unit.getCode = () => 'third = 3';
  assert.match(await download('.md'), /third = 3/);
  unit.getCode = () => 'fourth = 4';
  assert.match(await download('.html'), /fourth = 4/);
  assert.match(preview.value, /fourth = 4/);
});

test('setup uses the same include switches as the editor', async t => {
  const {w, read} = lesson(t);
  const cells = w.qpyodideCellContainer.cells;
  for (const [include, visible] of [[false,false],['false',false],['False',false],['0',false],['',true],['TRUE',true],[1,true]]) {
    cells.push({options: {context: 'setup', include}, insertionLocation: w.document.getElementById('start'),
      code: visible ? 'setup_ok()' : 'omitSetup()'});
  }
  const sources = (await read()).cells.map(c => c.source);
  assert.equal(sources.filter(s => s === 'setup_ok()').length, 3);
  assert.doesNotMatch(sources.join('\n'), /omit/);
});

test('collapsible tips keep learner edits without including solutions or untouched starters', async t => {
  const {w, read} = lesson(t), d = w.document;
  const tip = d.createElement('section');
  tip.className = 'callout-collapse collapse show';
  tip.innerHTML = '<p>omitTip</p><div id="notebook"></div><div id="setup"></div>' +
    '<div class="py-exercise-cell" id="attempt"></div><div class="py-exercise-cell" id="untouched"></div>' +
    '<div class="solution"><div id="answer"></div></div>';
  d.querySelector('main').prepend(tip);
  w.qpyodideCellContainer.cells.push(
    {options: {context: 'interactive'}, insertionLocation: d.getElementById('notebook'), units: [
      {code: 'omitStarter()', getCode: () => 'changed()'},
      {code: 'omitCode()', getCode: () => 'omitCode()'},
      {code: 'example()', isReadOnly: true, getCode: () => 'omitReadOnly()'}]},
    {options: {context: 'setup'}, insertionLocation: d.getElementById('setup'), code: 'omitSetup()'},
    {options: {context: 'interactive'}, insertionLocation: d.getElementById('answer'),
      units: [{code: 'x', getCode: () => 'omitSolution()'}]});
  w.CTMStore.exportItems = () => ['attempt', 'untouched'].map(id => ({
    element: d.getElementById(id), editedCode: id === 'attempt',
    parts: [{kind: 'code', text: id === 'attempt' ? 'attempt()' : 'omitExercise()'}]
  }));
  for (const open of [true,false]) {
    tip.classList.toggle('show', open);
    const text = (await read()).cells.map(c => c.source).join('\n');
    assert.doesNotMatch(text, /omit/);
    assert.match(text, /changed\(\)[\s\S]*attempt\(\)[\s\S]*Activity/);
  }
});

test('exam mode has no notebook action', t => {
  const {w} = lesson(t);
  w.qpyodideExamOutput = true;
  w.CTMExport.open();
  assert.doesNotMatch(w.document.querySelector('#ctm-export-view').textContent, /ipynb/);
});

test('lesson tables and static examples keep their position without becoming executable', async t => {
  const {w, read} = lesson(t);
  const main = w.document.querySelector('main');
  main.insertAdjacentHTML('beforeend',
    '<div class="sourceCode"><pre class="sourceCode python"><code class="sourceCode python">' +
    '<span><a aria-hidden="true">omitLine</a>def <span>compare</span>(x):</span>\n' +
    '<span>    return x &lt; 2  # ```</span></code></pre><button>omitCopy</button></div>' +
    '<table><caption>Grid</caption><thead><tr><th>Location</th><th>Formula</th></tr></thead>' +
    '<tbody><tr><td>Top | left</td><td><span class="math inline">x</span></td></tr>' +
    '<tr hidden><td>omitRow</td></tr></tbody></table>' +
    '<ol><li>Look<table><tr><td>First</td><td>Second</td></tr></table><pre><code>done()</code></pre></li></ol>' +
    '<div class="cell-output"><pre><code>omitOutput</code></pre></div>' +
    '<div class="callout-collapse"><table><tr><td>omitAnswer</td></tr></table><pre><code>omitTip</code></pre></div>' +
    '<div class="solution"><div class="sourceCode"><pre><code>omitSolution</code></pre></div></div>');
  const book = await read();
  const text = book.cells.map(c => c.source).join('\n');
  assert.doesNotMatch(text, /omit/);
  assert.ok(text.includes('````python\ndef compare(x):\n    return x < 2  # ```\n````'));
  assert.ok(text.includes('Grid\n\n| Location | Formula |\n| --- | --- |\n| Top \\| left | $x^2$ |'));
  assert.match(text, /compare[\s\S]*Grid[\s\S]*Look[\s\S]*First \| Second[\s\S]*done\(\)/);
  assert.equal(text.split('def compare').length, 2);
  assert.ok(book.cells.filter(c => c.cell_type === 'code').every(c => !/compare|done/.test(c.source)));
});

test('table math distinguishes absolute values, norms and conditional probabilities', async t => {
  const {w, read} = lesson(t);
  w.MathJax = undefined;
  w.document.querySelector('main').insertAdjacentHTML('beforeend',
    '<p><span class="math">|x|</span></p><table><tr>' +
    '<td><span class="math">|x|</span></td><td><span class="math">\\|x\\|</span></td>' +
    '<td><span class="math">P(A|B)</span></td><td><span class="math">\\left|y\\right|</span></td>' +
    '</tr></table>');
  const text = (await read()).cells.map(c => c.source).join('\n');
  assert.ok(text.includes('$|x|$'));
  assert.ok(text.includes('| $\\vert x\\vert$ | $\\Vert x\\Vert$ | $P(A\\vert B)$ | $\\left\\vert y\\right\\vert$ |'));
});

test('merged cells keep data under the right headings in a notebook', async t => {
  const {w, read} = lesson(t);
  w.document.querySelector('main').insertAdjacentHTML('beforeend',
    '<table><thead><tr><th>Material</th><th>Width</th><th>Height</th></tr></thead>' +
    '<tbody><tr><td rowspan="2">Steel</td><td>2</td><td>3</td></tr>' +
    '<tr><td>4</td><td>5</td></tr><tr><td colspan="2">Total</td><td>8</td></tr>' +
    '<tr><td rowspan="0">Wood</td><td>6</td><td>7</td></tr>' +
    '<tr><td>8</td><td>9</td></tr></tbody>' +
    '<tbody><tr><td>Glass</td><td>1</td><td>2</td></tr></tbody></table>');
  const text = (await read()).cells.map(c => c.source).join('\n');
  assert.ok(text.includes('| Steel | 2 | 3 |\n|  | 4 | 5 |\n| Total |  | 8 |'));
  assert.ok(text.includes('| Wood | 6 | 7 |\n|  | 8 | 9 |\n| Glass | 1 | 2 |'));
});

test('a column rule in a mathematical array survives a surrounding Markdown table', async t => {
  const {w, read} = lesson(t);
  const array = '\\begin{array}{c|c}1&2\\\\3&4\\end{array}';
  w.MathJax = undefined;
  const table = w.document.createElement('table');
  table.innerHTML = '<tr><td>Steps</td><td><span class="math"></span></td></tr>';
  table.querySelector('.math').textContent = array;
  w.document.querySelector('main').append(table);
  const text = (await read()).cells.map(c => c.source).join('\n');
  assert.ok(text.includes('| Steps | (1) |\n\n(1) $' + array + '$'));
});
