// A matrix shows each column's or row's status with a symbol and text, not by colour alone.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');
const source = fs.readFileSync(path.join(C.library, 'ui/ctm-matrix-input.js'), 'utf8');
const axis = (n) => ({auto: true, initial: n, min: 1, max: 5});

function page(rows, cols, labels = {}) {
  const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'});
  dom.window.eval(source);
  const renderer = dom.window.MatrixInput.create({labels});
  dom.window.document.body.innerHTML = renderer.renderHTML({name: 'B', rows: axis(rows), cols: axis(cols)}).html;
  const wrap = dom.window.document.body.firstElementChild;
  return {dom, wrap, editor: renderer.mount(wrap)};
}
const text = (wrap, id) => wrap.ownerDocument.getElementById(id).textContent;
const cell = (wrap, r, c) => wrap.querySelector('[data-matrix-row="' + r + '"][data-matrix-column="' + c + '"]');

test('column statuses get a symbol, a title and a text description', () => {
  const {dom, wrap, editor} = page(3, 4);
  try {
    editor.setState({columns: ['correct', 'dependent', 'correct', 'dependent']});
    const markers = [...wrap.querySelectorAll('.math-mat-marker')];
    assert.deepEqual(markers.map(m => m.textContent), ['\u2713', '\u2248', '\u2713', '\u2248']);
    assert.ok(markers.every(m => m.getAttribute('aria-hidden') === 'true'));
    assert.equal(markers[1].getAttribute('title'), 'Column 2: depends on the others');
    const ids = cell(wrap, 3, 2).getAttribute('aria-describedby');
    assert.equal(text(wrap, ids), 'Column 2: depends on the others');
    assert.equal(text(wrap, cell(wrap, 1, 3).getAttribute('aria-describedby')), 'Column 3: correct');
    // The colour classes stay as an extra signal.
    assert.ok(cell(wrap, 1, 2).classList.contains('math-input-dependent'));
    assert.ok(cell(wrap, 1, 1).classList.contains('math-input-ok'));
  } finally { dom.window.close(); }
});

test('row statuses get markers in an extra column', () => {
  const {dom, wrap, editor} = page(2, 2);
  try {
    editor.setState({rows: ['incorrect', 'correct']});
    assert.ok(wrap.querySelector('.math-mat').classList.contains('math-mat-row-status'));
    const markers = [...wrap.querySelectorAll('.math-mat-marker')];
    assert.deepEqual(markers.map(m => m.textContent), ['\u2717', '\u2713']);
    // A row's marker follows that row's last cell.
    assert.equal(cell(wrap, 1, 2).nextElementSibling, markers[0]);
    assert.equal(text(wrap, cell(wrap, 1, 1).getAttribute('aria-describedby')), 'Row 1: not correct');
    assert.equal(text(wrap, cell(wrap, 2, 2).getAttribute('aria-describedby')), 'Row 2: correct');
  } finally { dom.window.close(); }
});

test('a whole-matrix status alone has hidden text but no visible marker', () => {
  const {dom, wrap, editor} = page(2, 2);
  try {
    editor.setState({status: 'partial'});
    assert.equal(wrap.querySelectorAll('.math-mat-marker').length, 0);
    assert.equal(wrap.querySelectorAll('.math-mat-legend').length, 0);
    assert.equal(text(wrap, cell(wrap, 2, 1).getAttribute('aria-describedby')), 'partly correct');
    editor.setState({status: 'incorrect', columns: ['correct', 'incorrect']});
    const overall = wrap.querySelectorAll('.math-mat-marker-overall');
    assert.equal(overall.length, 1);
    assert.equal(overall[0].textContent, '\u2717');
  } finally { dom.window.close(); }
});

test('a legend names the symbols in use and goes away with them', () => {
  const {dom, wrap, editor} = page(1, 3);
  try {
    editor.setState({columns: ['correct', 'dependent', 'dependent']});
    const legend = wrap.querySelector('.math-mat-legend');
    assert.equal(legend.textContent, '\u2713 correct \u00B7 \u2248 depends on the others');
    assert.equal(legend.getAttribute('aria-hidden'), 'true');
    editor.setState({});
    assert.equal(wrap.querySelectorAll('.math-mat-legend').length, 0);
  } finally { dom.window.close(); }
});

test('a silent resize after row statuses leaves no marker, class, legend or hidden text', () => {
  const {dom, wrap, editor} = page(2, 2);
  try {
    editor.setState({rows: ['correct', 'dependent']});
    editor.resize(2, 3, true);
    assert.equal(wrap.querySelectorAll('.math-mat-marker').length, 0);
    assert.equal(wrap.querySelectorAll('.math-mat-legend').length, 0);
    assert.ok(!wrap.querySelector('.math-mat').classList.contains('math-mat-row-status'));
    assert.equal(wrap.querySelector('.math-mat-status-text').children.length, 0);
    assert.ok([...wrap.querySelectorAll('input')].every(i => !i.hasAttribute('aria-describedby')));
  } finally { dom.window.close(); }
});

test('cell feedback names the result once and leaves coordinates in the accessible name', () => {
  const {dom, wrap, editor} = page(1, 2, {matrixCell: '{name}, Zeile {row}, Spalte {column}', statusCorrect: 'richtig'});
  try {
    editor.setState({cells: [['correct', '']]});
    assert.equal(text(wrap, cell(wrap, 1, 1).getAttribute('aria-describedby')), 'richtig');
    assert.equal(cell(wrap, 1, 1).getAttribute('aria-label'), 'B, Zeile 1, Spalte 1');
  } finally { dom.window.close(); }
});

test('invalid status keeps aria-invalid and also has text', () => {
  const {dom, wrap, editor} = page(1, 2);
  try {
    editor.setState({columns: ['invalid', 'correct']});
    assert.equal(cell(wrap, 1, 1).getAttribute('aria-invalid'), 'true');
    assert.equal(cell(wrap, 1, 2).getAttribute('aria-invalid'), null);
    assert.equal(text(wrap, cell(wrap, 1, 1).getAttribute('aria-describedby')), 'Column 1: not a valid entry');
  } finally { dom.window.close(); }
});

test('clearing the state, editing or resizing removes markers and descriptions', () => {
  const {dom, wrap, editor} = page(2, 2);
  try {
    editor.setState({columns: ['dependent', 'correct']});
    editor.setState({});
    assert.equal(wrap.querySelectorAll('.math-mat-marker').length, 0);
    assert.equal(wrap.querySelector('.math-mat-status-text').children.length, 0);
    assert.ok(!cell(wrap, 1, 1).hasAttribute('aria-describedby'));
    editor.setState({columns: ['dependent', 'correct']});
    editor.resize(2, 3);
    assert.equal(wrap.querySelectorAll('.math-mat-marker').length, 0);
    assert.ok([...wrap.querySelectorAll('input')].every(i => !i.hasAttribute('aria-describedby')));
    editor.setState({columns: ['dependent', 'correct']});
    wrap.querySelector('input').dispatchEvent(new dom.window.Event('input', {bubbles: true}));
    assert.equal(wrap.querySelectorAll('.math-mat-marker').length, 0);
  } finally { dom.window.close(); }
});

test('empty statuses leave a blank slot, so the markers stay under their columns', () => {
  const {dom, wrap, editor} = page(1, 3);
  try {
    editor.setState({columns: ['', 'dependent', 'empty']});
    const markers = [...wrap.querySelectorAll('.math-mat-marker')];
    assert.equal(markers.length, 3);
    assert.deepEqual(markers.map(m => m.textContent), ['', '\u2248', '']);
    assert.ok(!cell(wrap, 1, 1).hasAttribute('aria-describedby'));
  } finally { dom.window.close(); }
});

test('the texts can be translated through labels, and an unknown status is still rejected', () => {
  const {dom, wrap, editor} = page(1, 2, {matrixColumn: 'Kolonne', statusDependent: 'avhenger av de andre'});
  try {
    editor.setState({columns: ['dependent', 'correct']});
    assert.equal(text(wrap, cell(wrap, 1, 1).getAttribute('aria-describedby')), 'Kolonne 1: avhenger av de andre');
    assert.throws(() => editor.setState({columns: ['purple']}), /invalid presentation status/);
  } finally { dom.window.close(); }
});

test('the status is shown when mount() is given an element around the editor, as the STACK card does', () => {
  const dom = new JSDOM('<body><span class="host"></span></body>', {runScripts: 'outside-only'});
  try {
    dom.window.eval(source);
    const renderer = dom.window.MatrixInput.create({});
    const host = dom.window.document.querySelector('.host');
    host.innerHTML = renderer.renderHTML({name: 'B', rows: axis(3), cols: axis(3)}).html;
    const editor = renderer.mount(host);
    editor.setState({columns: ['correct', 'dependent', 'correct'], status: 'incorrect'});
    assert.deepEqual([...host.querySelectorAll('.math-mat-marker')].map(m => m.textContent).slice(0, 3), ['\u2713', '\u2248', '\u2713']);
    assert.equal(host.querySelectorAll('.math-mat-legend').length, 1);
    assert.ok(host.querySelector('.math-input-dependent'));
    editor.setState({status: 'empty'});
    assert.equal(host.querySelectorAll('.math-mat-legend, .math-mat-marker').length, 0);
  } finally { dom.window.close(); }
});

test('a label given as undefined keeps the English text', () => {
  const {dom, wrap, editor} = page(2, 2, {statusCorrect: undefined, matrixColumn: undefined, statusDependent: 'abhängig'});
  try {
    editor.setState({columns: ['correct', 'dependent']});
    const ids = cell(wrap, 1, 1).getAttribute('aria-describedby');
    assert.equal(text(wrap, ids), 'Column 1: correct');
    assert.equal(text(wrap, cell(wrap, 1, 2).getAttribute('aria-describedby')), 'Column 2: abhängig');
  } finally { dom.window.close(); }
});
