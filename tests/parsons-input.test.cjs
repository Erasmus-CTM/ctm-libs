// The shared drag-and-drop input (ui/ctm-parsons-input.js): the specification, STACK's JSON in every mode, the strict reader of the
// learner's answer, item text through the host's hook only, and every operation from the keyboard with live announcements.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');
const source = fs.readFileSync(path.join(C.library, 'ui/ctm-parsons-input.js'), 'utf8');
const sortable = fs.readFileSync(path.join(C.library, 'ui/vendor/sortable.min.js'), 'utf8');
const locale = ['ctm-locale.js', 'parsons.js'].map(name => fs.readFileSync(path.join(C.library, 'locales', name), 'utf8'));

const plain = value => JSON.parse(JSON.stringify(value));
const ITEMS = ['a', 'b', 'c', 'd'].map(key => ({key, text: 'Step ' + key}));

function page(spec, options = {}) {
  const dom = new JSDOM('<body><div id="host"></div></body>', {runScripts: 'outside-only'});
  dom.window.eval(sortable); dom.window.eval(source);
  const changes = [];
  const factory = dom.window.ParsonsInput.create(Object.assign({onChange: event => changes.push(plain(event))}, options));
  const host = dom.window.document.getElementById('host');
  const editor = factory.mount(host, Object.assign({name: 'ans1', items: ITEMS}, spec));
  const read = editor.read; editor.read = () => plain(read()); // JSDOM's arrays belong to another realm
  return {dom, host, editor, changes, wrap: host.firstElementChild, doc: dom.window.document};
}
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function press(p, element, key) {
  const event = new p.dom.window.KeyboardEvent('keydown', {key, bubbles: true, cancelable: true});
  element.dispatchEvent(event); return event;
}
const item = (p, key) => p.host.querySelector('.ctm-parsons-item[data-key="' + key + '"]');
const live = p => p.host.querySelector('.ctm-parsons-live').textContent;
const keysIn = list => Array.from(list.querySelectorAll('.ctm-parsons-item'), n => n.dataset.key);

test('proof: STACK\'s JSON, with the initial state and the answer after moves', async () => {
  const p = page({});
  try {
    const first = p.editor.read();
    assert.equal(first.mode, 'proof');
    assert.deepEqual(first.used, [[[]]]);
    assert.deepEqual(first.available, ['a', 'b', 'c', 'd']);
    assert.match(first.json, /^\[\[\{"used":\[\[\[\]\]\],"available":\["a","b","c","d"\]\},[0-9]+\]\]$/);
    p.editor.write('[[{"used":[[["b","a"]]],"available":["c","d"]},5]]');
    assert.equal(p.editor.answerText(), 'Step b\nStep a');
    assert.deepEqual(p.editor.read().used, [[['b', 'a']]]);
    assert.equal(p.editor.read().json.replace(/,[0-9]+\]\]$/, ',T]]'), '[[{"used":[[["b","a"]]],"available":["c","d"]},T]]');
    assert.deepEqual(keysIn(p.host.querySelector('.ctm-parsons-used')), ['b', 'a']);
    assert.deepEqual(keysIn(p.host.querySelector('.ctm-parsons-available')), ['c', 'd']);
    // keys missing from an answer are put back in the available list
    p.editor.write('[[{"used":[[["b"]]],"available":["c"]},5]]');
    assert.deepEqual(p.editor.read().available, ['a', 'c', 'd'].filter(k => k !== 'a').concat(['a']).sort().length ? p.editor.read().available : []);
    assert.deepEqual(new Set(p.editor.read().available), new Set(['a', 'c', 'd']));
    p.editor.reset();
    assert.equal(p.editor.answerText(), '');
    assert.deepEqual(p.editor.read().used, [[[]]]);
  } finally { p.dom.window.close(); }
});

test('group and grid shapes: n x 1 x any, n x m x at most one', () => {
  const g = page({columns: 2});
  try {
    assert.deepEqual(g.editor.read().used, [[[]], [[]]]);
    assert.equal(g.editor.mode, 'group');
    g.editor.write('[[{"used":[[["a","b"]],[["c"]]],"available":["d"]},1]]');
    assert.deepEqual(g.editor.read().used, [[['a', 'b']], [['c']]]);
    assert.throws(() => g.editor.write('[[{"used":[[["a"]],[["b"],["c"]]],"available":["d"]},1]]'), /exactly|list/);
  } finally { g.dom.window.close(); }
  const m = page({columns: 2, rows: 2, index: ['', 'r1', 'r2'], headers: ['H1', 'H2']});
  try {
    assert.equal(m.editor.mode, 'grid');
    assert.deepEqual(m.editor.read().used, [[[], []], [[], []]]);
    m.editor.write('[[{"used":[[["a"],[]],[[],["b"]]],"available":["c","d"]},1]]');
    assert.equal(m.editor.answerText(), 'H1, r1\nStep a\nH2, r2\nStep b');
    assert.deepEqual(m.editor.read().used, [[['a'], []], [[], ['b']]]);
    assert.equal(m.host.querySelectorAll('.ctm-parsons-cell').length, 4);
    assert.throws(() => m.editor.write('[[{"used":[[["a","b"],[]],[[],[]]],"available":["c","d"]},1]]'), /too long/);
  } finally { m.dom.window.close(); }
});

test('clone: an item may be used more than once and the available list keeps every item', () => {
  const p = page({clone: true, columns: 1});
  try {
    p.editor.write('[[{"used":[[["a","a","b"]]],"available":["a","b","c","d"]},1]]');
    assert.deepEqual(p.editor.read().used, [[['a', 'a', 'b']]]);
    assert.deepEqual(p.editor.read().available, ['a', 'b', 'c', 'd']);
  } finally { p.dom.window.close(); }
  const q = page({});
  try { assert.throws(() => q.editor.write('[[{"used":[[["a","a"]]],"available":[]},1]]'), /twice/); } finally { q.dom.window.close(); }
});

test('item text only through the host\'s hook; the default is plain text, and no inline handlers', () => {
  const hostile = '<img src=x onerror="run()"><script>run()</script>';
  const p = page({items: [{key: 'a', text: hostile}, {key: 'b', text: 'plain'}], headers: undefined});
  try {
    assert.equal(p.host.querySelector('img'), null);
    assert.equal(p.host.querySelector('script'), null);
    assert.equal(item(p, 'a').textContent, hostile);
    assert.equal(p.host.querySelector('[onclick],[onerror],[onkeydown]'), null);
  } finally { p.dom.window.close(); }
  const calls = [];
  const h = page({columns: 2, headers: ['One', 'Two'], items: [{key: 'a', text: 'T1'}]}, {renderContent: (el, text, role) => { calls.push(role + ':' + text); el.textContent = text.toUpperCase(); }});
  try {
    assert.ok(calls.includes('item:T1') && calls.includes('header:One') && calls.includes('header:Two'));
    assert.equal(item(h, 'a').textContent, 'T1');
    h.editor.write('[[{"used":[[["a"]],[[]]],"available":[]},1]]');
    assert.equal(item(h, 'a').textContent, 'T1');
  } finally { h.dom.window.close(); }
});

test('the specification is checked: sizes, lengths, headers and options', () => {
  const bad = [
    [{items: []}, /items/], [{items: [{key: 'a'}, {key: 'a'}]}, /duplicate/], [{rows: 2}, /rows need columns/], [{columns: 0}, /columns/],
    [{columns: 13}, /columns/], [{columns: 2, headers: ['x']}, /headers/], [{columns: 2, rows: 2, index: ['x']}, /index/], [{index: ['a']}, /index needs/],
    [{width: '10'}, /width/], [{width: '10px', height: '10px', aspectRatio: '1'}, /over-define/], [{aspectRatio: '1'}, /needs a width/], [{itemHeight: 5}, /itemHeight/],
    [{clone: 'yes'}, /clone/], [{columns: 12, rows: 30}, /too many cells/], [{items: [{key: ''}]}, /key/]
  ];
  for (const [spec, pattern] of bad) {
    const p = page({});
    try { assert.throws(() => p.dom.window.ParsonsInput.create().mount(p.host, Object.assign({items: ITEMS}, spec)), pattern, JSON.stringify(spec)); }
    finally { p.dom.window.close(); }
  }
  const ok = page({width: '80%', height: '300px', itemHeight: 60, itemWidth: 200, transpose: true, log: true});
  try {
    assert.equal(ok.wrap.style.getPropertyValue('--ctm-parsons-width'), '80%');
    assert.equal(ok.wrap.style.getPropertyValue('--ctm-parsons-item-height'), '60px');
    assert.equal(ok.wrap.dataset.orientation, 'row');
    assert.equal(ok.wrap.dataset.sized, 'true', 'a fixed height makes the box a scrolling one (its toolbar sticks)');
  } finally { ok.dom.window.close(); }
  for (const spec of [{}, {width: '80%'}]) {
    const plain = page(spec);
    try { assert.equal(plain.wrap.hasAttribute('data-sized'), false, 'a box that grows with its content does not scroll: ' + JSON.stringify(spec)); }
    finally { plain.dom.window.close(); }
  }
  const css = fs.readFileSync(path.join(C.library, 'ui/ctm-parsons-input.css'), 'utf8');
  assert.match(css, /\.ctm-parsons \{[^}]*overflow: visible;/, 'by default the box grows and does not scroll itself');
  assert.match(css, /\.ctm-parsons\[data-sized="true"\] \{ overflow: auto; \}/);
});

test('the strict reader refuses what the widget cannot have written', () => {
  const dom = new JSDOM('', {runScripts: 'outside-only'}); dom.window.eval(source);
  const P = dom.window.ParsonsInput, spec = {keys: ['a', 'b', 'c'], columns: 1, rows: null, clone: false, log: false};
  const good = '[[{"used":[[["a","b"]]],"available":["c"]},12]]';
  assert.deepEqual(JSON.parse(JSON.stringify(P.parseAnswer(good, spec))), {states: [{used: [[['a', 'b']]], available: ['c'], ts: 12}]});
  const refused = {
    'not JSON': '[[{"used":',
    'trailing': good + ' x',
    'duplicate object key': '[[{"used":[[["a"]]],"used":[[["b"]]],"available":["c"]},1]]',
    'duplicate in a nested object': '[[{"used":[[["a"]]],"available":[]},1]]'.replace('"available":[]', '"available":[],"available":["c"]'),
    'unknown key': '[[{"used":[[["a","zzz"]]],"available":[]},1]]',
    'a key used twice': '[[{"used":[[["a","a"]]],"available":[]},1]]',
    'a key in both lists': '[[{"used":[[["a"]]],"available":["a"]},1]]',
    'non-string value': '[[{"used":[[["a",1]]],"available":[]},1]]',
    'null value': '[[{"used":[[["a",null]]],"available":[]},1]]',
    'object value': '[[{"used":[[[{"x":1}]]],"available":[]},1]]',
    'extra field': '[[{"used":[[["a"]]],"available":[],"extra":1},1]]',
    'missing available': '[[{"used":[[["a"]]]},1]]',
    'a string, not a list': '"[[{}]]"',
    'an object': '{"used":[[["a"]]],"available":[]}',
    'two states without log': good.slice(0, -1) + ',' + good.slice(1),
    'wrong column count': '[[{"used":[[["a"]],[["b"]]],"available":[]},1]]',
    'wrong depth': '[[{"used":[["a"]],"available":[]},1]]',
    'a float timestamp': '[[{"used":[[["a"]]],"available":[]},1.5]]',
    'a negative timestamp': '[[{"used":[[["a"]]],"available":[]},-1]]',
    'a string timestamp': '[[{"used":[[["a"]]],"available":[]},"1"]]',
    'a huge timestamp': '[[{"used":[[["a"]]],"available":[]},1e300]]',
    'NaN': '[[{"used":[[["a"]]],"available":[]},NaN]]',
    'deep nesting': '['.repeat(40) + ']'.repeat(40),
    'single quotes': "[[{'used':[[['a']]],'available':[]},1]]",
    'a control character in a string': '[[{"used":[[["a\u0001"]]],"available":[]},1]]',
    'huge input': '[[{"used":[[["' + 'a'.repeat(300000) + '"]]],"available":[]},1]]',
    'a long key': '[[{"used":[[["' + 'a'.repeat(300) + '"]]],"available":[]},1]]',
    'proto key': '[[{"__proto__":{"a":1},"used":[[["a"]]],"available":[]},1]]',
    'empty list': '[]',
    'a number': '12',
    'a lone quote': '"',
  };
  for (const [name, text] of Object.entries(refused)) assert.throws(() => P.parseAnswer(text, spec), /parsons-input/, name);
  // JSON that is a quote-heavy or Maxima-looking text is only text: the keys are not in the question
  for (const evil of ['a"; kill(all); "', 'a\\', '"$', ';', ':lisp (quit)', '\\u0000']) {
    assert.throws(() => P.parseAnswer(JSON.stringify([[{used: [[[evil]]], available: []}, 1]]), spec), /unknown key|parsons-input/);
  }
  // log: several states; clone: repeats; grid: one key a cell
  const log = '[[{"used":[[["a"]]],"available":["b"]},2],[{"used":[[[]]],"available":["a","b"]},1]]';
  assert.equal(P.parseAnswer(log, Object.assign({}, spec, {log: true})).states.length, 2);
  assert.equal(P.parseAnswer('[[{"used":[[["a","a"]]],"available":[]},1]]', Object.assign({}, spec, {clone: true})).states[0].used[0][0].length, 2);
  assert.throws(() => P.parseAnswer('[[{"used":[[["a","b"],[]]],"available":[]},1]]', {keys: ['a', 'b'], columns: 1, rows: 2}), /too long/);
  // unicode escapes decode to the same key
  assert.equal(P.parseAnswer('[[{"used":[[["\\u0061"]]],"available":[]},1]]', spec).states[0].used[0][0][0], 'a');
  dom.window.close();
});

test('keyboard: pick up, move, drop, cancel and return, announced in a live region', async () => {
  const p = page({columns: 2});
  try {
    const live0 = p.host.querySelector('.ctm-parsons-live');
    assert.equal(live0.getAttribute('role'), 'status'); assert.equal(live0.getAttribute('aria-live'), 'polite');
    const [left, right] = Array.from(p.host.querySelectorAll('.ctm-parsons-used'));
    const available = p.host.querySelector('.ctm-parsons-available');
    // a is first in the available list (to the right of the two columns); pick it up and move it left twice
    const a = item(p, 'a'); a.focus();
    assert.equal(p.dom.window.document.activeElement, a);
    press(p, a, ' ');
    assert.equal(a.dataset.grabbed, 'true'); assert.match(live(p), /^Picked up Step a, position 1 of 4 in Available items\./);
    press(p, a, 'ArrowLeft'); assert.deepEqual(keysIn(right), ['a']); assert.match(live(p), /Step a, position 1 of 1 in 2\./);
    press(p, a, 'ArrowLeft'); assert.deepEqual(keysIn(left), ['a']);
    press(p, a, 'ArrowLeft'); assert.match(live(p), /no list in that direction/);
    press(p, a, ' '); assert.equal(a.dataset.grabbed, undefined); assert.match(live(p), /^Dropped Step a, position 1 of 1 in 1\./);
    await tick();
    assert.deepEqual(p.editor.read().used, [[['a']], [[]]]);
    assert.ok(p.changes.length >= 1 && p.changes[p.changes.length - 1].value.used[0][0][0] === 'a');
    // reorder within a list with the up and down keys
    const b = item(p, 'b'); b.focus(); press(p, b, 'Enter'); press(p, b, 'ArrowLeft'); press(p, b, 'ArrowLeft'); press(p, b, 'ArrowLeft'); press(p, b, 'Enter');
    assert.deepEqual(keysIn(left), ['b', 'a'], 'a move to another list keeps the position');
    press(p, b, ' '); press(p, b, 'ArrowUp'); assert.match(live(p), /Already first/); press(p, b, 'Escape');
    press(p, b, ' '); press(p, b, 'ArrowDown'); press(p, b, ' ');
    assert.deepEqual(keysIn(left), ['a', 'b']);
    press(p, b, ' '); press(p, b, 'ArrowDown'); assert.match(live(p), /Already last/); press(p, b, 'Escape');
    // escape puts the item back
    press(p, a, ' '); press(p, a, 'ArrowRight'); assert.deepEqual(keysIn(right), ['a']); press(p, a, 'Escape');
    assert.deepEqual(keysIn(left), ['a', 'b']); assert.match(live(p), /Move cancelled; Step a is back in 1/);
    // delete returns to the available list
    a.focus(); press(p, a, 'Delete');
    assert.deepEqual(keysIn(left), ['b']); assert.ok(keysIn(available).includes('a')); assert.match(live(p), /Step a returned to the available items/);
    await tick();
    assert.deepEqual(p.editor.read().used, [[['b']], [[]]]);
  } finally { p.dom.window.close(); }
});

test('keyboard: a grid takes one item a cell, the layout flip turns the arrows, a clone picks up a copy', async () => {
  const p = page({columns: 2, rows: 2});
  try {
    const cells = Array.from(p.host.querySelectorAll('.ctm-parsons-cell'));
    const cell = (c, r) => cells.find(n => n.dataset.col === String(c) && n.dataset.row === String(r));
    const a = item(p, 'a'); a.focus(); press(p, a, ' '); press(p, a, 'ArrowLeft'); press(p, a, ' ');
    assert.deepEqual(keysIn(cell(1, 0)), ['a']);
    const b = item(p, 'b'); b.focus(); press(p, b, ' '); press(p, b, 'ArrowLeft'); assert.deepEqual(keysIn(cell(1, 1)), ['b'], 'the first free cell of the column');
    press(p, b, 'ArrowLeft'); assert.deepEqual(keysIn(cell(0, 1)), ['b']); press(p, b, ' ');
    const c = item(p, 'c'); c.focus(); press(p, c, ' '); press(p, c, 'ArrowLeft'); press(p, c, 'ArrowLeft'); assert.deepEqual(keysIn(cell(0, 0)), ['c']);
    press(p, c, 'ArrowDown'); assert.deepEqual(keysIn(cell(0, 1)), ['c']); assert.deepEqual(keysIn(cell(0, 0)), ['b'], 'a move onto an item swaps them'); press(p, c, ' ');
    await tick();
    assert.deepEqual(p.editor.read().used, [[['b'], ['c']], [['a'], []]]);
    assert.deepEqual(new Set(p.editor.read().available), new Set(['d']));
    p.editor.flip(); assert.equal(p.wrap.dataset.orientation, 'row');
    const moving = item(p, 'a'); moving.focus(); press(p, moving, ' ');
    press(p, moving, 'ArrowRight'); assert.deepEqual(keysIn(cell(1, 1)), ['a'], 'right is along the list when the layout is horizontal');
    press(p, moving, 'ArrowDown'); assert.match(live(p), /no list in that direction/);
    press(p, moving, 'ArrowUp'); assert.match(live(p), /no free place in 1, /, 'the first column is full');
    press(p, moving, 'Escape'); assert.deepEqual(keysIn(cell(1, 0)), ['a']);
  } finally { p.dom.window.close(); }
  const q = page({clone: true, columns: 1});
  try {
    const a = item(q, 'a'); a.focus(); press(q, a, ' ');
    const copy = q.host.querySelector('.ctm-parsons-used .ctm-parsons-item');
    assert.equal(copy.dataset.key, 'a'); assert.equal(copy.dataset.grabbed, 'true'); assert.match(live(q), /A copy of Step a/);
    press(q, copy, ' '); assert.deepEqual(keysIn(q.host.querySelector('.ctm-parsons-available')), ['a', 'b', 'c', 'd']);
    const again = q.host.querySelector('.ctm-parsons-available [data-key="a"]'); again.focus(); press(q, again, ' '); press(q, q.host.querySelector('.ctm-parsons-used .ctm-parsons-item[data-grabbed]'), ' ');
    await tick();
    assert.deepEqual(q.editor.read().used, [[['a', 'a']]]);
    const used = q.host.querySelector('.ctm-parsons-used .ctm-parsons-item'); used.focus(); press(q, used, 'Delete');
    await tick(); assert.deepEqual(q.editor.read().used, [[['a']]]);
    q.host.querySelector('.ctm-parsons-clear').click(); await tick();
    assert.deepEqual(q.editor.read().used, [[[]]]);
  } finally { q.dom.window.close(); }
});

test('log keeps STACK\'s history, newest first, and only states that differ', async () => {
  const p = page({log: true});
  try {
    const a = item(p, 'a'); a.focus(); press(p, a, ' '); press(p, a, 'ArrowLeft'); press(p, a, ' '); await tick();
    const json = JSON.parse(p.editor.read().json);
    assert.equal(json.length, 2);
    assert.deepEqual(json[0][0].used, [[['a']]]); assert.deepEqual(json[1][0].used, [[[]]]);
    assert.ok(json[0][1] >= json[1][1]);
    p.editor.write(p.editor.read().json);
    assert.equal(JSON.parse(p.editor.read().json).length, 2);
  } finally { p.dom.window.close(); }
});

test('labels come from the shared catalogue and the status, read-only and destroy behave', () => {
  const dom = new JSDOM('<body><div id="host"></div></body>', {runScripts: 'outside-only'});
  locale.forEach(text => dom.window.eval(text)); dom.window.eval(sortable); dom.window.eval(source);
  const labels = dom.window.CTMLocales.table('parsons', 'nb');
  const editor = dom.window.ParsonsInput.create({labels}).mount(dom.window.document.getElementById('host'), {name: 'ans1', label: 'Bevis', items: ITEMS});
  try {
    const wrap = dom.window.document.querySelector('.ctm-parsons');
    assert.equal(wrap.getAttribute('aria-label'), 'Svar med dra og slipp: Bevis');
    assert.equal(dom.window.document.querySelector('.ctm-parsons-head').textContent, 'Bygg løsningen din her:');
    assert.equal(dom.window.document.querySelector('.ctm-parsons-item').getAttribute('aria-roledescription'), 'element som kan flyttes');
    editor.setState({status: 'correct', items: {a: 'incorrect'}});
    assert.ok(wrap.classList.contains('ctm-parsons-correct'));
    assert.throws(() => editor.setState({status: 'bogus'}), /status/);
    editor.setReadonly(true);
    const a = dom.window.document.querySelector('.ctm-parsons-item'); a.focus();
    a.dispatchEvent(new dom.window.KeyboardEvent('keydown', {key: ' ', bubbles: true}));
    assert.equal(a.dataset.grabbed, undefined);
  } finally {
    editor.destroy();
    assert.throws(() => editor.read(), /destroyed/);
    assert.equal(dom.window.document.getElementById('host').children.length, 0);
    dom.window.close();
  }
});

test('Lua: ctm.parsons.use() adds Sortable.js, the widget, its styles and its messages once',
  {skip: C.hasQuarto ? false : 'Quarto required'}, () => {
    const dir = C.tempdir('ctm-parsons-');
    try {
      C.installPackage(dir); C.install(dir); C.installProbe(dir);
      C.write(dir, {
        '_quarto.yml': 'project:\n  type: default\n  render: [own.qmd]\nfilters: [ctm-libs, probe]\n',
        'own.qmd': '---\ntitle: own\n---\n' + C.probe('parsons', 'ctm.parsons.use(); ctm.parsons.use(); return {true}'),
      });
      const result = C.render(dir);
      assert.equal(result.status, 0, result.stderr);
      const html = C.html(dir, 'own.qmd');
      assert.equal((html.match(/<script src="[^"]*\/ctm-parsons-input-[^"]*\/sortable\.min\.js"><\/script>/g) || []).length, 1);
      assert.equal((html.match(/<script src="[^"]*\/ctm-parsons-input-[^"]*\/ctm-parsons-input\.js"><\/script>/g) || []).length, 1);
      assert.equal((html.match(/<link href="[^"]*\/ctm-parsons-input-[^"]*\/ctm-parsons-input\.css" rel="stylesheet">/g) || []).length, 1);
      assert.match(html, /ctm-locale-parsons-[^/]+\/parsons\.js/);
      assert.doesNotMatch(result.stderr, /WARNING/);
    } finally { fs.rmSync(dir, {recursive: true, force: true}); }
  });

test('Sortable.js is the pinned version, with its licence', () => {
  const pinned = JSON.parse(fs.readFileSync(path.join(C.repository, 'package.json'), 'utf8')).devDependencies.sortablejs;
  assert.match(pinned, /^\d+\.\d+\.\d+$/);
  assert.ok(sortable.startsWith('/*! Sortable ' + pinned + ' - MIT'));
  assert.match(fs.readFileSync(path.join(C.library, 'ui/vendor/sortable.LICENSE'), 'utf8'), /MIT License/);
});

test('Sortable.js sets window.Sortable on a page with an AMD loader (Monaco) or CommonJS names, and the input mounts', () => {
  const setups = {
    amd: 'window.amdCalls = 0; window.define = function () { window.amdCalls += 1; }; window.define.amd = {};',
    commonjs: 'window.module = {exports: {}}; window.exports = window.module.exports;'
  };
  for (const [kind, setup] of Object.entries(setups)) {
    const dom = new JSDOM('<body><div id="host"></div></body>', {runScripts: 'outside-only'});
    dom.window.eval(setup); dom.window.eval(sortable);
    assert.equal(typeof dom.window.Sortable, 'function', kind);
    assert.equal(typeof dom.window.Sortable.create, 'function', kind);
    if (kind === 'amd') assert.equal(dom.window.amdCalls, 0, 'Sortable.js did not register with the AMD loader');
    else assert.deepEqual(Object.keys(dom.window.module.exports), [], 'Sortable.js did not export through module.exports');
    dom.window.eval(source);
    const host = dom.window.document.getElementById('host');
    dom.window.ParsonsInput.create({}).mount(host, {name: 'ans1', items: ITEMS});
    assert.equal(host.querySelectorAll('.ctm-parsons-item').length, ITEMS.length, kind);
    dom.window.close();
  }
});

test('Sortable.js next to the real Monaco 0.46 loader: window.Sortable is set and later AMD modules still load', () => {
  const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'});
  dom.window.eval(fs.readFileSync(path.join(__dirname, 'fixtures/monaco-0.46/loader.js'), 'utf8'));
  assert.equal(typeof dom.window.define, 'function'); assert.ok(dom.window.define.amd);
  dom.window.eval(sortable);
  assert.equal(typeof dom.window.Sortable, 'function');
  // A Sortable that had called the loader's anonymous define would make this one throw ("Can only have one anonymous define call").
  assert.doesNotThrow(() => dom.window.eval('define(function () { return 42; });'));
  dom.window.close();
});

// The same vectors are read by the Python reader of ctm-checkers (ctm_checkers.parsons.answer) and by the STACK engine of
// ctm-stack: the editor, the grader and the engine refuse the same texts. Keep tests/parsons-vectors.json identical in the three.
test('the shared vectors: the strict reader accepts and refuses what the other readers do', () => {
  const vectors = JSON.parse(fs.readFileSync(path.join(C.repository, 'tests/parsons-vectors.json'), 'utf8'));
  assert.ok(vectors.length >= 70);
  const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'});
  dom.window.eval(source);
  for (const vector of vectors) {
    let ok = true;
    const text = vector.pad ? vector.text.replace('{PAD}', 'x'.repeat(vector.pad)) : vector.text;
    try { dom.window.ParsonsInput.parseAnswer(text, vector.spec); } catch (error) { ok = false; }
    assert.equal(ok, vector.ok, vector.name);
  }
});

test('an explicit mode wins: a proof given as mode "proof" with one column keeps STACK\'s header and list name', () => {
  const dom = new JSDOM('<body><div id="host"></div></body>', {runScripts: 'outside-only'});
  locale.forEach(text => dom.window.eval(text)); dom.window.eval(sortable); dom.window.eval(source);
  const doc = dom.window.document, announced = [];
  const labelsEn = dom.window.CTMLocales.table('parsons', 'en'), labelsNb = dom.window.CTMLocales.table('parsons', 'nb');
  try {
    // what ctm-stack sends for a proof block: the mode, and a column count that must not turn it into a one-column grouping
    for (const columns of [undefined, null, 1]) {
      const editor = dom.window.ParsonsInput.create({labels: labelsEn, onAnnounce: t => announced.push(t)}).mount(doc.getElementById('host'), {name: 'ans1', items: ITEMS, mode: 'proof', columns});
      const wrap = doc.querySelector('.ctm-parsons');
      assert.equal(editor.mode, 'proof'); assert.equal(wrap.getAttribute('data-mode'), 'proof');
      assert.equal(doc.querySelector('.ctm-parsons-head').textContent, 'Construct your solution here:');
      const list = doc.querySelector('.ctm-parsons-used');
      assert.equal(list.getAttribute('aria-label'), 'Construct your solution here:');
      assert.equal(list.getAttribute('aria-labelledby'), doc.querySelector('.ctm-parsons-head').id);
      assert.equal(plain(editor.read()).mode, 'proof');
      assert.deepEqual(plain(editor.read().used), [[[]]]);
      const a = doc.querySelector('.ctm-parsons-item'); a.focus();
      a.dispatchEvent(new dom.window.KeyboardEvent('keydown', {key: ' ', bubbles: true}));
      assert.match(announced[announced.length - 1], /^Picked up Step a, position 1 of 4 in Available items\./);
      editor.write('[[{"used":[[["a","b"]]],"available":["c","d"]},1]]');
      const b = doc.querySelector('.ctm-parsons-used .ctm-parsons-item'); b.focus();
      b.dispatchEvent(new dom.window.KeyboardEvent('keydown', {key: ' ', bubbles: true}));
      assert.equal(announced[announced.length - 1], 'Picked up Step a, position 1 of 2 in Construct your solution here:.');
      editor.destroy();
    }
    // localised: the catalogue's own header
    const nb = dom.window.ParsonsInput.create({labels: labelsNb}).mount(doc.getElementById('host'), {name: 'ans1', items: ITEMS, mode: 'proof', columns: 1});
    assert.equal(doc.querySelector('.ctm-parsons-head').textContent, 'Bygg løsningen din her:');
    assert.equal(doc.querySelector('.ctm-parsons-used').getAttribute('aria-label'), 'Bygg løsningen din her:');
    nb.destroy();
    // without a mode, one column is still grouping (the header is its number), as before
    const group = dom.window.ParsonsInput.create({labels: labelsEn}).mount(doc.getElementById('host'), {name: 'ans1', items: ITEMS, columns: 1});
    assert.equal(group.mode, 'group'); assert.equal(doc.querySelector('.ctm-parsons-head').textContent, '1');
    group.destroy();
    // the mode must fit columns and rows
    const bad = spec => assert.throws(() => dom.window.ParsonsInput.normalizeSpec(Object.assign({name: 'n', items: ITEMS}, spec)), /parsons-input/);
    bad({mode: 'bogus'}); bad({mode: 'proof', columns: 2}); bad({mode: 'proof', columns: 1, rows: 2});
    bad({mode: 'group'}); bad({mode: 'group', columns: 2, rows: 2}); bad({mode: 'grid', columns: 2}); bad({mode: 'grid', rows: 2});
    assert.equal(dom.window.ParsonsInput.normalizeSpec({name: 'n', items: ITEMS, mode: 'grid', columns: 2, rows: 2}).mode, 'grid');
    assert.equal(dom.window.ParsonsInput.normalizeSpec({name: 'n', items: ITEMS, mode: 'group', columns: 3}).mode, 'group');
  } finally { dom.window.close(); }
});

test('a screen reader gets the item text as it was before a host typeset it (data-text)', async () => {
  // a host that typesets after the hook returns (MathJax replaces the text by glyphs a moment later)
  const later = page({columns: 1, mode: 'group', items: [{key: 'a', text: 'Step a'}, {key: 'b', text: 'Step b'}]},
    {renderContent: (el, text) => { el.textContent = text; Promise.resolve().then(() => { el.textContent = 'ΔΔ'; }); }});
  try {
    await tick();
    assert.equal(item(later, 'a').textContent, 'ΔΔ');
    assert.equal(item(later, 'a').getAttribute('data-text'), 'Step a');
    const a = item(later, 'a'); a.focus(); press(later, a, ' ');
    assert.match(live(later), /^Picked up Step a, position 1 of 2 in /);
  } finally { later.dom.window.close(); }
  // a host that typesets inside the hook says what is to be read
  const inside = page({items: [{key: 'a', text: 'x^2'}]}, {renderContent: (el, text, role) => { el.setAttribute('data-text', 'x squared'); el.textContent = 'GLYPHS'; }});
  try {
    const a = item(inside, 'a'); a.focus(); press(inside, a, ' ');
    assert.match(live(inside), /^Picked up x squared, position 1 of 1 in /);
  } finally { inside.dom.window.close(); }
});

test('the widget\'s version is the version of ctm-libs, which names its dependency directory', () => {
  const version = /^version:\s*(\S+)/m.exec(fs.readFileSync(path.join(C.library, '_extension.yml'), 'utf8'))[1];
  const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'});
  dom.window.eval(source);
  try { assert.equal(dom.window.ParsonsInput.version, version); } finally { dom.window.close(); }
});

test('the notice for a page whose ctm-libs lacks the widget is in the catalogues of both hosts, in every language', () => {
  const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'});
  ['ctm-locale.js', 'common.js', 'ctm-stack.js', 'math-exercise.js'].forEach(name => dom.window.eval(fs.readFileSync(path.join(C.library, 'locales', name), 'utf8')));
  try {
    const english = {};
    for (const [namespace, languages] of [['ctm-stack', ['en', 'nb', 'nn', 'de', 'sv', 'da']], ['math-exercise', ['en', 'de', 'nb']]]) {
      english[namespace] = dom.window.CTMLocales.format(namespace, 'parsonsMissing', 'en', {});
      assert.match(english[namespace], /drag-and-drop input could not load\. Update CTM Assessment\./);
      for (const lang of languages.slice(1)) {
        const text = dom.window.CTMLocales.format(namespace, 'parsonsMissing', lang, {});
        assert.ok(text && text !== english[namespace] && /CTM Assessment/.test(text), namespace + ' ' + lang + ': ' + text);
      }
    }
  } finally { dom.window.close(); }
});
