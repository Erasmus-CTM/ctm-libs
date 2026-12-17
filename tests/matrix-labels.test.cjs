// S-18: accessible labels use the authored display label, not an internal key.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');
const source = fs.readFileSync(path.join(C.library, 'ui/ctm-matrix-input.js'), 'utf8');
const axis = {auto: true, initial: 1, min: 1, max: 3};

function page(spec, labels = {}) {
  const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'});
  dom.window.eval(source);
  const renderer = dom.window.MatrixInput.create({labels});
  dom.window.document.body.innerHTML = renderer.renderHTML(spec).html;
  const wrap = dom.window.document.body.firstElementChild;
  return {dom, wrap, renderer, editor: renderer.mount(wrap)};
}

test('authored display label survives resize and controls use the caller language', () => {
  const {dom, wrap, editor} = page({name: 'ans1', label: 'Koeffisientmatrisen', rows: axis, cols: axis},
    {matrixCell: '{name}, rad {row}, kolonne {column}', matrixAddRow: 'Legg til rad', matrixSizeControls: 'Matrisestørrelse'});
  try {
    assert.equal(wrap.querySelector('input').getAttribute('aria-label'), 'Koeffisientmatrisen, rad 1, kolonne 1');
    assert.equal(wrap.querySelector('[data-dynamic-action="add-row"]').getAttribute('aria-label'), 'Legg til rad Koeffisientmatrisen');
    assert.equal(wrap.querySelector('.math-dynamic-matrix-controls').getAttribute('aria-label'), 'Matrisestørrelse');
    editor.resize(2, 2);
    assert.equal(wrap.querySelector('[data-matrix-row="2"][data-matrix-column="2"]').getAttribute('aria-label'), 'Koeffisientmatrisen, rad 2, kolonne 2');
    assert.equal(wrap.querySelector('[data-dynamic-action="add-row"]').getAttribute('aria-label'), 'Legg til rad Koeffisientmatrisen');
    assert.equal(wrap.querySelector('input').dataset.dynamicMatrixName, 'ans1');
  } finally { dom.window.close(); }
});

test('legacy specifications keep name-based labels and display text cannot inject markup', () => {
  const old = page({name: 'A', rows: axis, cols: axis});
  try {
    assert.equal(old.wrap.querySelector('input').getAttribute('aria-label'), 'A, row 1, column 1');
    assert.equal(old.wrap.querySelector('[data-dynamic-action="add-row"]').getAttribute('aria-label'), 'Add row A');
  } finally { old.dom.window.close(); }
  const labelled = page({name: 'ans1', label: '<img src=x onerror="run()">', rows: axis, cols: axis});
  try {
    assert.equal(labelled.wrap.querySelector('img'), null);
    assert.match(labelled.wrap.querySelector('input').getAttribute('aria-label'), /^<img src=x/);
    assert.throws(() => labelled.renderer.renderHTML({name: 'A', label: {}, rows: axis, cols: axis}), /display label/);
  } finally { labelled.dom.window.close(); }
});

// The cell name is one template, the same key in the catalogues of math-exercise and ctm-stack.
const vm = require('node:vm');
const locales = path.join(C.library, 'locales');
function table(namespace, lang) {
  const context = vm.createContext({console: {warn() {}}});
  for (const file of ['ctm-locale.js', 'common.js', 'math-exercise.js', 'ctm-stack.js']) vm.runInContext(fs.readFileSync(path.join(locales, file), 'utf8'), context);
  return context.CTMLocales.table(namespace, lang);
}
const cellNames = (labels, spec = {name: 'Z', rows: axis, cols: axis}) => {
  const {dom, wrap, editor} = page(spec, labels);
  try { editor.resize(2, 2); return Array.from(wrap.querySelectorAll('input')).map(input => input.getAttribute('aria-label')); }
  finally { dom.window.close(); }
};
const expectedNames = {
  en: ['Z, row 1, column 1', 'Z, row 1, column 2', 'Z, row 2, column 1', 'Z, row 2, column 2'],
  nb: ['Z, rad 1, kolonne 1', 'Z, rad 1, kolonne 2', 'Z, rad 2, kolonne 1', 'Z, rad 2, kolonne 2'],
  nn: ['Z, rad 1, kolonne 1', 'Z, rad 1, kolonne 2', 'Z, rad 2, kolonne 1', 'Z, rad 2, kolonne 2'],
  de: ['Z, Zeile 1, Spalte 1', 'Z, Zeile 1, Spalte 2', 'Z, Zeile 2, Spalte 1', 'Z, Zeile 2, Spalte 2'],
  sv: ['Z, rad 1, kolumn 1', 'Z, rad 1, kolumn 2', 'Z, rad 2, kolumn 1', 'Z, rad 2, kolumn 2'],
  da: ['Z, række 1, kolonne 1', 'Z, række 1, kolonne 2', 'Z, række 2, kolonne 1', 'Z, række 2, kolonne 2'],
};

test('a cell name is built from one template: text or a catalogue message, and with no template in English', () => {
  assert.deepEqual(cellNames({}), expectedNames.en);
  assert.deepEqual(cellNames({matrixCell: '{name} / {row} / {column}'}).slice(0, 2), ['Z / 1 / 1', 'Z / 1 / 2']);
  assert.deepEqual(cellNames({matrixCell: (name, row, column) => name + ':' + row + ':' + column}).slice(2), ['Z:2:1', 'Z:2:2']);
  // The authored display label replaces the name inside the template.
  assert.equal(cellNames({}, {name: 'Z', label: 'Koeffisienter', rows: axis, cols: axis})[3], 'Koeffisienter, row 2, column 2');
});

test('math-exercise and ctm-stack give the same cell name key in every language they support', () => {
  for (const lang of ['en', 'nb', 'de']) assert.deepEqual(cellNames(table('math-exercise', lang)), expectedNames[lang], 'math-exercise ' + lang);
  for (const lang of ['en', 'nb', 'nn', 'de', 'sv', 'da']) assert.deepEqual(cellNames(table('ctm-stack', lang)), expectedNames[lang], 'ctm-stack ' + lang);
  // The old name of math-exercise's template still gives the same text.
  for (const lang of ['en', 'nb', 'de']) assert.equal(table('math-exercise', lang).dynamicMatCell('Z', 1, 2), expectedNames[lang][1]);
});

test('every language has all status and axis texts, and the passed catalogue is what the editor shows', () => {
  const keys = ['matrixRow', 'matrixColumn', 'matrixCellStatus', 'statusCorrect', 'statusDependent', 'statusPartial', 'statusIncorrect', 'statusInvalid', 'statusError'];
  const english = {matrixRow: 'Row', matrixColumn: 'Column', statusCorrect: 'correct', statusDependent: 'depends on the others',
    statusPartial: 'partly correct', statusIncorrect: 'not correct', statusInvalid: 'not a valid entry', statusError: 'could not be checked'};
  const sets = [['math-exercise', ['en', 'nb', 'de']], ['ctm-stack', ['en', 'nb', 'nn', 'de', 'sv', 'da']]];
  for (const [namespace, languages] of sets) {
    for (const lang of languages) {
      const labels = table(namespace, lang);
      for (const key of keys) assert.ok(labels[key] !== undefined && labels[key] !== '', namespace + ' ' + lang + ' ' + key);
      assert.equal(labels.matrixCellStatus(1, 2), expectedNames[lang][1].replace('Z, ', '').replace(/^./, c => c.toUpperCase()), namespace + ' ' + lang);
      if (lang === 'en') { for (const key of Object.keys(english)) assert.equal(labels[key], english[key], key); continue; }
      // A translation differs from English in every word that is a status.
      for (const key of ['statusCorrect', 'statusDependent', 'statusPartial', 'statusIncorrect', 'statusInvalid', 'statusError', 'matrixRow']) {
        assert.notEqual(labels[key], english[key], namespace + ' ' + lang + ' ' + key + ' is still English');
      }
    }
  }
});
