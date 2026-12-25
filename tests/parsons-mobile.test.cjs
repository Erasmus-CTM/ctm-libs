// The shared drag-and-drop input on a phone (ui/ctm-parsons-input.js and .css): the narrow layout, tap to place (ordering, clone, grouping,
// matching) with the same answer and change events as dragging or the keyboard, the locked answer, the hint of an empty list and the
// keyboard help that is hidden but still read. jsdom has no layout: widths come from a stub, the real layout is in tests/browser/parsons.mjs.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');
const source = fs.readFileSync(path.join(C.library, 'ui/ctm-parsons-input.js'), 'utf8');
const sortable = fs.readFileSync(path.join(C.library, 'ui/vendor/sortable.min.js'), 'utf8');
const css = fs.readFileSync(path.join(C.library, 'ui/ctm-parsons-input.css'), 'utf8');
const locale = ['ctm-locale.js', 'parsons.js'].map(name => fs.readFileSync(path.join(C.library, 'locales', name), 'utf8'));

const plain = value => JSON.parse(JSON.stringify(value));
const ITEMS = ['a', 'b', 'c', 'd'].map(key => ({key, text: 'Step ' + key}));
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const stripTs = json => json.replace(/,[0-9]+\]\]$/, ',T]]');

// opts: {width} the widget's width in pixels (0: not laid out), {coarse} the answer of matchMedia('(pointer: coarse)'), {observer} installs a
// stub ResizeObserver; the rest goes to ParsonsInput.create.
function page(spec, opts = {}) {
  const {width = 800, coarse, observer, ...options} = opts;
  const dom = new JSDOM('<body><style>' + css + '</style><div id="host"></div></body>', {runScripts: 'outside-only'});
  const win = dom.window, state = {width, coarse: !!coarse, observers: [], mediaListeners: []};
  Object.defineProperty(win.HTMLElement.prototype, 'offsetWidth', {configurable: true, get() { return this.classList && this.classList.contains('ctm-parsons') ? state.width : 0; }});
  if (coarse !== undefined) win.matchMedia = query => ({matches: state.coarse && /coarse/.test(query), media: query,
    addEventListener: (type, fn) => state.mediaListeners.push(fn), removeEventListener: () => {} });
  if (observer) win.ResizeObserver = class { constructor(callback) { this.callback = callback; this.disconnected = false; state.observers.push(this); }
    observe() {} disconnect() { this.disconnected = true; } };
  locale.forEach(text => win.eval(text)); win.eval(sortable); win.eval(source);
  const changes = [];
  const labels = win.CTMLocales.table('parsons', options.lang || 'en');
  const factory = win.ParsonsInput.create(Object.assign({labels, animation: 0, onChange: event => changes.push(plain(event))}, options));
  const host = win.document.getElementById('host');
  const editor = factory.mount(host, Object.assign({name: 'ans1', items: ITEMS}, spec));
  const read = editor.read; editor.read = () => plain(read());
  return {dom, win, host, editor, changes, state, wrap: host.firstElementChild, doc: win.document};
}
const item = (p, key) => p.host.querySelector('.ctm-parsons-item[data-key="' + key + '"]');
const pool = (p, key) => p.host.querySelector('.ctm-parsons-available .ctm-parsons-item[data-key="' + key + '"]');
const live = p => p.host.querySelector('.ctm-parsons-live').textContent;
const keysIn = list => Array.from(list.querySelectorAll('.ctm-parsons-item'), n => n.dataset.key);
const click = (p, node) => node.dispatchEvent(new p.win.MouseEvent('click', {bubbles: true, cancelable: true}));
// A tap is its own task: the widget reports a change once for the moves of one task.
const tap = async (p, node) => { click(p, node); await tick(); };
const tool = (p, name) => p.host.querySelector('.ctm-parsons-tool[data-tool="' + name + '"]');
const cell = (p, c, r) => p.host.querySelector('.ctm-parsons-list[data-col="' + c + '"][data-row="' + r + '"]');
const answer = p => { const r = p.editor.read(); return {used: r.used, available: r.available, json: stripTs(r.json)}; };
const press = (p, element, key) => element.dispatchEvent(new p.win.KeyboardEvent('keydown', {key, bubbles: true, cancelable: true}));
// What Sortable does at the end of a drag: the element is in its new list, and the list's handler reports it.
function drop(p, node, list, index) {
  const kids = Array.from(list.querySelectorAll('.ctm-parsons-item')).filter(n => n !== node);
  if (index === undefined || index >= kids.length) list.appendChild(node); else list.insertBefore(node, kids[index]);
  const instance = p.win.Sortable.get(list);
  instance.options.onAdd({}); instance.options.onEnd({});
}
const drag = (p, key, list) => drop(p, p.host.querySelector('[data-key="' + key + '"]'), list);
const dragClone = (p, key, list) => drop(p, pool(p, key).cloneNode(true), list);

// ---------------------------------------------------------------------------------------------------- the narrow layout
test('narrow: the widget\'s own width (not the window\'s) below 32rem sets data-narrow, and the lists are vertical there', async () => {
  const p = page({columns: 2, transpose: true}, {observer: true});
  try {
    assert.equal(p.wrap.dataset.narrow, 'false');
    assert.equal(p.wrap.dataset.orientation, 'row', 'the host asked for the horizontal layout');
    assert.equal(p.state.observers.length, 1, 'one resize observer on the widget');
    const change = async width => { p.state.width = width; p.state.observers[0].callback([]); await tick(); };
    await change(511); assert.equal(p.wrap.dataset.narrow, 'true');
    assert.equal(p.wrap.dataset.orientation, 'col', 'stacked: vertical lists whatever the layout button last said');
    await change(512); assert.equal(p.wrap.dataset.narrow, 'false', '32rem = 512px is not narrow');
    assert.equal(p.wrap.dataset.orientation, 'row', 'the layout button\'s choice returns');
    await change(0); assert.equal(p.wrap.dataset.narrow, 'false', 'a hidden widget (no width) keeps its state');
    await change(300); await change(0); assert.equal(p.wrap.dataset.narrow, 'true');
    p.editor.destroy();
    assert.equal(p.state.observers[0].disconnected, true, 'destroy disconnects the observer');
  } finally { p.dom.window.close(); }
});

test('narrow: measured at mount, from the root font size, with a threshold option and a resize listener where there is no observer', async () => {
  const mounted = page({}, {width: 300});
  try { assert.equal(mounted.wrap.dataset.narrow, 'true', 'known at mount: no flash of the wide layout'); } finally { mounted.dom.window.close(); }
  const custom = page({}, {width: 700, narrowBelow: 48});
  try { assert.equal(custom.wrap.dataset.narrow, 'true', 'narrowBelow is in rem'); } finally { custom.dom.window.close(); }
  const big = page({}, {width: 700});
  try {
    big.win.document.documentElement.style.fontSize = '32px';
    big.state.width = 900; big.win.dispatchEvent(new big.win.Event('resize')); await tick();
    assert.equal(big.wrap.dataset.narrow, 'true', '900px is under 32rem when 1rem is 32px');
    big.state.width = 1100; big.win.dispatchEvent(new big.win.Event('resize')); await tick();
    assert.equal(big.wrap.dataset.narrow, 'false');
  } finally { big.dom.window.close(); }
});

test('narrow: the stylesheet stacks the regions, hides the layout button and keeps the touch targets (the rules exist)', () => {
  const rule = fragment => { const m = css.split('}').find(block => block.includes(fragment)); assert.ok(m, 'rule for ' + fragment); return m; };
  assert.match(rule('[data-narrow="true"] .ctm-parsons-flip'), /display:\s*none/);
  assert.match(rule('[data-narrow="true"] .ctm-parsons-board {'), /flex-direction:\s*column/);
  assert.match(rule('[data-narrow="true"][data-mode="grid"] .ctm-parsons-board'), /display:\s*grid/, 'a grid is laid out row by row');
  assert.match(rule('[data-narrow="true"][data-mode="grid"] .ctm-parsons-column'), /display:\s*contents/);
  assert.match(rule('[data-narrow="true"] .ctm-parsons-item {'), /min-height:\s*max\(2\.75rem/);
  assert.match(rule('.ctm-parsons-tool {'), /min-height:\s*2\.75rem/);
});

test('the layout button has a visible text and a longer description, in every language', () => {
  for (const lang of ['en', 'de', 'nb', 'nn']) {
    const p = page({}, {lang});
    try {
      const flip = p.host.querySelector('.ctm-parsons-flip');
      const text = flip.querySelector('.ctm-parsons-flip-text').textContent;
      assert.ok(text.length > 3, lang + ': a visible label');
      assert.equal(flip.querySelector('.ctm-parsons-flip-icon').getAttribute('aria-hidden'), 'true');
      assert.ok(flip.getAttribute('title').length > text.length, lang + ': the title says more than the label');
      assert.equal(flip.hasAttribute('aria-label'), false, 'the name is the visible text');
    } finally { p.dom.window.close(); }
  }
});

test('the grid shows each row\'s name once, and each cell under the name of its column (visible in the narrow layout only)', () => {
  const p = page({columns: 2, rows: 2, index: ['', 'r1', 'r2'], headers: ['A', 'B']});
  try {
    assert.deepEqual(Array.from(p.host.querySelectorAll('.ctm-parsons-rowcap'), n => n.textContent), ['r1', 'r2']);
    assert.deepEqual(Array.from(p.host.querySelectorAll('.ctm-parsons-colcap'), n => n.textContent), ['A', 'A', 'B', 'B']);
    assert.ok(Array.from(p.host.querySelectorAll('.ctm-parsons-rowcap, .ctm-parsons-colcap')).every(n => n.getAttribute('aria-hidden') === 'true'), 'only for the eye');
    assert.equal(p.win.getComputedStyle(p.host.querySelector('.ctm-parsons-rowcap')).display, 'none', 'not shown on a wide screen');
    // the cells are still named by the column's and the row's headers
    assert.match(cell(p, 1, 1).getAttribute('aria-labelledby'), /-head-1 .*-index-2$/);
  } finally { p.dom.window.close(); }
  const q = page({columns: 2, rows: 2});
  try { assert.deepEqual(Array.from(q.host.querySelectorAll('.ctm-parsons-rowcap'), n => n.textContent), ['Row 1', 'Row 2']); } finally { q.dom.window.close(); }
});

test('narrow, a grid is placed row by row: the row\'s name, each cell under its column\'s name, the available items last (and wide again after)', async () => {
  const p = page({columns: 2, rows: 2, index: ['', 'r1', 'r2'], headers: ['A', 'B']}, {width: 300, observer: true});
  try {
    assert.equal(p.wrap.dataset.narrow, 'true');
    const parts = Array.from(p.host.querySelectorAll('.ctm-parsons-rowcap, .ctm-parsons-colcap, .ctm-parsons-cell, #' + p.host.querySelector('.ctm-parsons-available').getAttribute('aria-labelledby') + ', .ctm-parsons-available'));
    const order = parts.sort((x, y) => Number(x.style.gridRow) - Number(y.style.gridRow));
    const names = order.map(n => n.classList.contains('ctm-parsons-rowcap') ? 'row:' + n.textContent : n.classList.contains('ctm-parsons-colcap') ? 'col:' + n.textContent
      : n.classList.contains('ctm-parsons-cell') ? 'cell:' + n.dataset.col + n.dataset.row : n.classList.contains('ctm-parsons-available') ? 'pool' : 'poolhead');
    assert.deepEqual(names, ['row:r1', 'col:A', 'cell:00', 'col:B', 'cell:10', 'row:r2', 'col:A', 'cell:01', 'col:B', 'cell:11', 'poolhead', 'pool']);
    assert.ok(order.every(n => n.style.gridColumn === '1'), 'one column');
    p.state.width = 800; p.state.observers[0].callback([]); await tick();
    assert.equal(p.wrap.dataset.narrow, 'false');
    assert.equal(cell(p, 1, 0).style.gridColumn, '3', 'wide: the cells are in their columns again (the index takes the first)');
  } finally { p.dom.window.close(); }
});

// ---------------------------------------------------------------------------------------------------- tap detection
test('a mouse click places a step and changes the instructions to match the input device', async () => {
  const fine = page({}, {coarse: false});
  try {
    assert.equal(fine.wrap.dataset.tap, 'false');
    assert.match(fine.wrap.querySelector('.ctm-parsons-hint').textContent, /Click or drag/);
    await tap(fine, pool(fine, 'a'));
    assert.deepEqual(fine.editor.read().used, [[['a']]], 'a click places the step');
    assert.equal(fine.changes.length, 1);
    const down = type => { const e = new fine.win.MouseEvent('pointerdown', {bubbles: true}); Object.defineProperty(e, 'pointerType', {value: type}); fine.wrap.dispatchEvent(e); };
    down('touch');
    await tap(fine, pool(fine, 'b')); assert.deepEqual(fine.editor.read().used, [[['a','b']]], 'a touch seen at run time also places');
    assert.equal(fine.wrap.dataset.tap, 'true', 'and the widget shows it (once the touch is over)');
    down('mouse'); await tap(fine, pool(fine, 'c')); assert.deepEqual(fine.editor.read().used, [[['a','b','c']]], 'the mouse still places after touch');
    assert.equal(fine.wrap.dataset.tap, 'false');
  } finally { fine.dom.window.close(); }
  const coarse = page({}, {coarse: true});
  try {
    assert.equal(coarse.wrap.dataset.tap, 'true');
    coarse.state.coarse = false; coarse.state.mediaListeners.forEach(fn => fn());
    assert.equal(coarse.wrap.dataset.tap, 'false', 'follows the media query');
  } finally { coarse.dom.window.close(); }
  const forced = page({}, {tap: true, coarse: false}), off = page({}, {tap: false, coarse: true});
  try { assert.equal(forced.wrap.dataset.tap, 'true'); assert.equal(off.wrap.dataset.tap, 'false'); } finally { forced.dom.window.close(); off.dom.window.close(); }
});

// ---------------------------------------------------------------------------------------------------- tap = drag = keyboard
const keyboardPlace = async (p, key) => { const li = pool(p, key); li.focus(); press(p, li, ' '); press(p, li, 'ArrowLeft'); press(p, li, ' '); await tick(); };
const kindless = events => events.map(e => [stripTs(e.value.json), e.value.type, e.value.mode, e.value.columns, e.value.rows, e.value.clone]);

test('ordering: tapping available items appends them; the answer and the change events equal dragging and the keyboard', async () => {
  const t = page({}, {tap: true}), d = page({}, {tap: true}), k = page({}, {tap: true});
  try {
    await tap(t, pool(t, 'c')); await tap(t, pool(t, 'a'));
    for (const key of ['c', 'a']) { drag(d, key, d.host.querySelector('.ctm-parsons-used')); await tick(); await keyboardPlace(k, key); }
    assert.deepEqual(answer(t).used, [[['c', 'a']]]);
    assert.deepEqual(answer(t), answer(d), 'tap = drag');
    assert.deepEqual(answer(t), answer(k), 'tap = keyboard');
    assert.equal(t.changes.length, 2, 'one change event for each tap');
    assert.deepEqual(kindless(t.changes), kindless(d.changes), 'the same events as a drag (apart from their kind)');
    assert.deepEqual(t.changes.map(e => e.kind), ['tap', 'tap']); assert.deepEqual(d.changes.map(e => e.kind), ['drag', 'drag']);
    assert.match(live(t), /^Step a added to .*, position 2 of 2\./, live(t));
    assert.equal(t.wrap.hasAttribute('data-selecting'), false, 'nothing stays selected');
  } finally { t.dom.window.close(); d.dom.window.close(); k.dom.window.close(); }
});

test('ordering: a placed item is selected by a tap, shows up, down and return, and each does what the keyboard does', async () => {
  const t = page({}, {tap: true}), k = page({}, {tap: true});
  try {
    for (const key of ['a', 'b', 'c']) { await tap(t, pool(t, key)); await keyboardPlace(k, key); }
    const b = item(t, 'b'); await tap(t, b);
    assert.equal(b.dataset.selected, 'true'); assert.ok(b.classList.contains('ctm-parsons-selected'));
    assert.equal(t.wrap.dataset.selecting, 'placed');
    assert.match(live(t), /^Selected Step b, position 2 of 3 in /);
    assert.equal(b.querySelectorAll('.ctm-parsons-tool').length, 3);
    assert.equal(tool(t, 'up').disabled, false); assert.equal(tool(t, 'down').disabled, false);
    // the buttons sit in the item, but its words for a screen reader, its description and its position are untouched
    assert.equal(b.getAttribute('data-text'), 'Step b'); assert.equal(b.getAttribute('aria-describedby'), t.host.querySelector('.ctm-parsons-help').id);
    assert.equal(t.changes.length, 3, 'selecting is no change');
    await tap(t, tool(t, 'up'));
    assert.deepEqual(t.editor.read().used, [[['b', 'a', 'c']]]);
    assert.equal(tool(t, 'up').disabled, true, 'first: nothing above'); assert.equal(tool(t, 'down').disabled, false);
    assert.match(live(t), /^Step b, position 1 of 3/);
    await tap(t, tool(t, 'down')); await tap(t, tool(t, 'down'));
    assert.deepEqual(t.editor.read().used, [[['a', 'c', 'b']]]); assert.equal(tool(t, 'down').disabled, true);
    // the keyboard makes the same moves
    const kb = item(k, 'b'); kb.focus(); press(k, kb, ' '); press(k, kb, 'ArrowUp'); press(k, kb, 'ArrowDown'); press(k, kb, 'ArrowDown'); press(k, kb, ' ');
    await tick();
    assert.deepEqual(answer(t), answer(k), 'up and down = the arrow keys');
    // return = Delete
    await tap(t, tool(t, 'back'));
    press(k, kb, 'Delete'); await tick();
    assert.deepEqual(answer(t).used, [[['a', 'c']]]); assert.deepEqual(answer(t), answer(k), 'return = Delete');
    assert.match(live(t), /returned to the available items/);
    assert.equal(t.host.querySelector('.ctm-parsons-tools'), null, 'the buttons go with the selection');
    assert.equal(t.wrap.hasAttribute('data-selecting'), false);
    // tap the selected item again to let go
    const a = item(t, 'a'); await tap(t, a); await tap(t, a);
    assert.equal(a.dataset.selected, undefined); assert.match(live(t), /no longer selected/);
    assert.deepEqual(t.changes.map(e => e.kind), ['tap', 'tap', 'tap', 'tap', 'tap', 'tap', 'tap']);
  } finally { t.dom.window.close(); k.dom.window.close(); }
});

test('clone: a tap on an available item adds a copy, remove takes it out, like dragging the clone and Delete', async () => {
  const t = page({clone: true}, {tap: true}), d = page({clone: true}, {tap: true});
  try {
    for (const key of ['b', 'b', 'a']) { await tap(t, pool(t, key)); dragClone(d, key, d.host.querySelector('.ctm-parsons-used')); await tick(); }
    assert.deepEqual(answer(t).used, [[['b', 'b', 'a']]]);
    assert.deepEqual(answer(t).available, ['a', 'b', 'c', 'd'], 'every item stays available');
    assert.deepEqual(answer(t), answer(d));
    assert.deepEqual(kindless(t.changes), kindless(d.changes));
    assert.match(live(t), /^A copy of Step a was added to /);
    assert.equal(t.changes.length, 3);
    await tap(t, t.host.querySelector('.ctm-parsons-used .ctm-parsons-item'));
    assert.match(tool(t, 'back').textContent, /Remove/, 'in clone mode the third button removes');
    await tap(t, tool(t, 'back'));
    assert.deepEqual(answer(t).used, [[['b', 'a']]]); assert.deepEqual(answer(t).available, ['a', 'b', 'c', 'd']);
    assert.match(live(t), /removed from the answer/);
  } finally { t.dom.window.close(); d.dom.window.close(); }
});

test('grouping: a tap selects an available item, a tap on a column\'s button, list or header places it; the answer equals a drag', async () => {
  const spec = {columns: 2, headers: ['Even', 'Odd']};
  const t = page(spec, {tap: true}), d = page(spec, {tap: true});
  try {
    const lists = p => Array.from(p.host.querySelectorAll('.ctm-parsons-used'));
    await tap(t, pool(t, 'a'));
    assert.equal(pool(t, 'a').dataset.selected, 'true'); assert.equal(t.wrap.dataset.selecting, 'pool');
    assert.match(live(t), /^Selected Step a\. Tap a column to place it\./);
    assert.equal(t.host.querySelector('.ctm-parsons-tools'), null, 'an available item has no buttons');
    assert.deepEqual(t.editor.read().used, [[[]], [[]]], 'selecting changes nothing'); assert.equal(t.changes.length, 0);
    const places = Array.from(t.host.querySelectorAll('.ctm-parsons-place'));
    assert.deepEqual(places.map(n => n.textContent), ['Place in Even', 'Place in Odd']);
    await tap(t, places[1]);                                                                                       // the button
    await tap(t, pool(t, 'b')); await tap(t, t.host.querySelectorAll('.ctm-parsons-head[data-role="header"]')[0]); // the header
    await tap(t, pool(t, 'c')); await tap(t, lists(t)[1]);                                                         // the list itself
    drag(d, 'a', lists(d)[1]); await tick(); drag(d, 'b', lists(d)[0]); await tick(); drag(d, 'c', lists(d)[1]); await tick();
    assert.deepEqual(answer(t).used, [[['b']], [['a', 'c']]]);
    assert.deepEqual(answer(t), answer(d)); assert.equal(t.changes.length, 3); assert.deepEqual(kindless(t.changes), kindless(d.changes));
    // a placed item moves to another column by selecting it and tapping that column
    await tap(t, item(t, 'a'));
    assert.match(live(t), /^Selected Step a, position 1 of 2 in Odd\. Use the buttons, or tap another column or cell, to move it\./);
    await tap(t, places[0]);
    drop(d, item(d, 'a'), lists(d)[0]); await tick();
    assert.deepEqual(answer(t).used, [[['b', 'a']], [['c']]]); assert.deepEqual(answer(t), answer(d));
    assert.match(live(t), /^Step a, position 2 of 2 in Even\./);
    // a tap on the available items with a placed item selected returns it
    await tap(t, item(t, 'c')); await tap(t, t.host.querySelector('.ctm-parsons-available-box .ctm-parsons-head'));
    assert.deepEqual(answer(t).used, [[['b', 'a']], [[]]]); assert.ok(answer(t).available.includes('c'));
  } finally { t.dom.window.close(); d.dom.window.close(); }
});

test('matching: select, then tap an empty cell; an occupied cell refuses; up and down move along the column like the keyboard', async () => {
  const spec = {columns: 2, rows: 2, headers: ['Function', 'Derivative'], items: [{key: 'f1', text: 'x^2'}, {key: 'f2', text: 'sin x'}, {key: 'd1', text: '2x'}, {key: 'd2', text: 'cos x'}]};
  const t = page(spec, {tap: true}), d = page(spec, {tap: true}), k = page(spec, {tap: true});
  try {
    await tap(t, pool(t, 'f1'));
    assert.match(live(t), /^Selected x\^2\. Tap an empty cell to place it\./);
    assert.equal(t.host.querySelectorAll('.ctm-parsons-place').length, 0, 'cells are the targets: no column buttons');
    await tap(t, cell(t, 0, 0)); await tap(t, pool(t, 'd1')); await tap(t, cell(t, 1, 0));
    await tap(t, pool(t, 'f2')); await tap(t, cell(t, 0, 0));                       // occupied: refused
    assert.match(live(t), /^That place is taken\./);
    assert.equal(pool(t, 'f2').dataset.selected, 'true', 'f2 stays selected'); assert.deepEqual(t.editor.read().used[0], [['f1'], []]);
    await tap(t, cell(t, 0, 1));
    drag(d, 'f1', cell(d, 0, 0)); await tick(); drag(d, 'd1', cell(d, 1, 0)); await tick(); drag(d, 'f2', cell(d, 0, 1)); await tick();
    assert.deepEqual(answer(t).used, [[['f1'], ['f2']], [['d1'], []]]); assert.deepEqual(answer(t), answer(d));
    assert.equal(t.changes.length, 3, 'the refused tap changed nothing'); assert.deepEqual(kindless(t.changes), kindless(d.changes));
    // up and down swap along the column, as the arrow keys do
    k.editor.write(t.editor.read().json);
    await tap(t, item(t, 'f2'));
    assert.equal(tool(t, 'down').disabled, true); assert.equal(tool(t, 'up').disabled, false);
    await tap(t, tool(t, 'up'));
    const f2k = item(k, 'f2'); f2k.focus(); press(k, f2k, ' '); press(k, f2k, 'ArrowUp'); press(k, f2k, ' '); await tick();
    assert.deepEqual(answer(t).used[0], [['f2'], ['f1']], 'f2 moved up and swapped with f1');
    assert.deepEqual(answer(t).used[0], answer(k).used[0], 'up = ArrowUp');
    await tap(t, tool(t, 'back'));
    assert.deepEqual(answer(t).used[0], [[], ['f1']]); assert.ok(answer(t).available.includes('f2'));
    // a placed item moves to another empty cell by tapping it
    await tap(t, item(t, 'f1')); await tap(t, cell(t, 0, 0));
    assert.deepEqual(answer(t).used[0], [['f1'], []]);
    assert.ok(Array.from(t.host.querySelectorAll('.ctm-parsons-cell')).every(c => keysIn(c).length <= 1));
  } finally { t.dom.window.close(); d.dom.window.close(); k.dom.window.close(); }
});

test('a drag that ends, or a pointer that moved, is not a tap; a drag does not disturb a selection until it ends', async () => {
  const p = page({}, {tap: true});
  try {
    await tap(p, pool(p, 'a'));
    assert.deepEqual(p.editor.read().used, [[['a']]]);
    // the click that follows a drag's end is ignored
    p.win.Sortable.get(p.host.querySelector('.ctm-parsons-available')).options.onEnd({});
    await tap(p, pool(p, 'b'));
    assert.deepEqual(p.editor.read().used, [[['a']]], 'no tap right after a drag ended');
    await new Promise(resolve => setTimeout(resolve, 450));
    // a click far from where the pointer went down is a drag, not a tap
    pool(p, 'c').dispatchEvent(new p.win.MouseEvent('pointerdown', {bubbles: true, clientX: 10, clientY: 10, detail: 1}));
    pool(p, 'c').dispatchEvent(new p.win.MouseEvent('click', {bubbles: true, clientX: 90, clientY: 10, detail: 1})); await tick();
    assert.deepEqual(p.editor.read().used, [[['a']]]);
    pool(p, 'c').dispatchEvent(new p.win.MouseEvent('pointerdown', {bubbles: true, clientX: 10, clientY: 10, detail: 1}));
    pool(p, 'c').dispatchEvent(new p.win.MouseEvent('click', {bubbles: true, clientX: 12, clientY: 11, detail: 1})); await tick();
    assert.deepEqual(p.editor.read().used, [[['a', 'c']]], 'a click that stayed where it went down is a tap');
    // a selected item stays (with its buttons: nothing moves under the finger) while a drag is under way, and is let go when the drag ends
    await tap(p, item(p, 'a')); assert.ok(p.host.querySelector('.ctm-parsons-tools'));
    const used = p.win.Sortable.get(p.host.querySelector('.ctm-parsons-used'));
    used.options.onStart({});
    assert.ok(p.host.querySelector('.ctm-parsons-tools'), 'still selected during the drag'); assert.equal(p.wrap.dataset.selecting, 'placed');
    used.options.onEnd({});
    assert.equal(p.host.querySelector('.ctm-parsons-tools'), null); assert.equal(p.wrap.hasAttribute('data-selecting'), false);
  } finally { p.dom.window.close(); }
});

test('the buttons of a selected item keep their keys: Space on a button does not pick the item up', async () => {
  const p = page({}, {tap: true});
  try {
    await tap(p, pool(p, 'a')); await tap(p, item(p, 'a'));
    const event = new p.win.KeyboardEvent('keydown', {key: ' ', bubbles: true, cancelable: true});
    tool(p, 'up').dispatchEvent(event);
    assert.equal(p.wrap.querySelector('[data-grabbed]'), null);
    assert.equal(event.defaultPrevented, false, 'the key was not cancelled: the button\'s own click follows');
  } finally { p.dom.window.close(); }
});

// ---------------------------------------------------------------------------------------------------- read-only
test('a locked answer refuses taps, selection and buttons, and says so', async () => {
  const p = page({readonly: true}, {tap: true});
  try {
    await tap(p, pool(p, 'a'));
    assert.deepEqual(p.editor.read().used, [[[]]]); assert.equal(p.changes.length, 0);
    assert.equal(p.host.querySelector('[data-selected]'), null); assert.match(live(p), /locked/);
  } finally { p.dom.window.close(); }
  const g = page({columns: 2, readonly: true}, {tap: true});
  try {
    await tap(g, pool(g, 'a')); assert.equal(g.host.querySelector('[data-selected]'), null); assert.equal(g.changes.length, 0);
    assert.ok(Array.from(g.host.querySelectorAll('.ctm-parsons-place')).every(b => b.disabled), 'the column buttons of a locked answer are disabled (a tap on one does nothing)');
  } finally { g.dom.window.close(); }
  // locked after something was selected: the selection and its buttons go, and a late tap still does nothing
  const q = page({}, {tap: true});
  try {
    await tap(q, pool(q, 'a')); await tap(q, item(q, 'a')); const down = tool(q, 'down'); assert.ok(down);
    q.editor.setReadonly(true);
    assert.equal(q.host.querySelector('.ctm-parsons-tools'), null); assert.equal(q.host.querySelector('[data-selected]'), null);
    await tap(q, pool(q, 'b')); await tap(q, down);
    assert.deepEqual(q.editor.read().used, [[['a']]]); assert.equal(q.changes.length, 1);
    q.editor.setReadonly(false); await tap(q, pool(q, 'b')); assert.deepEqual(q.editor.read().used, [[['a', 'b']]], 'open again: taps work');
  } finally { q.dom.window.close(); }
});

// ---------------------------------------------------------------------------------------------------- the hint of an empty list
test('an empty answer list shows a localised hint that is no item and goes when the list has one', async () => {
  const p = page({}, {tap: true, lang: 'en'});
  try {
    const list = p.host.querySelector('.ctm-parsons-used'), hint = list.querySelector('.ctm-parsons-hint');
    assert.ok(hint); assert.equal(hint.textContent, 'Tap or drag steps here');
    assert.equal(hint.getAttribute('aria-hidden'), 'true'); assert.equal(hint.tagName, 'LI');
    assert.equal(hint.classList.contains('ctm-parsons-item'), false);
    assert.equal(p.host.querySelectorAll('.ctm-parsons-available .ctm-parsons-hint').length, 0, 'only the answer lists have one');
    assert.notEqual(p.win.getComputedStyle(hint).display, 'none', 'shown while the list is empty');
    assert.deepEqual(keysIn(list), []); assert.deepEqual(p.editor.read().used, [[[]]]);
    await tap(p, pool(p, 'a'));
    assert.equal(p.win.getComputedStyle(hint).display, 'none', 'gone when the list has an item');
    assert.equal(list.getAttribute('aria-setsize'), null); assert.equal(item(p, 'a').getAttribute('aria-setsize'), '1', 'the hint is not counted');
    await tap(p, item(p, 'a')); await tap(p, tool(p, 'back'));
    assert.notEqual(p.win.getComputedStyle(hint).display, 'none', 'back when the list is empty again');
    // a screen reader's list has no entry for it
    assert.equal(Array.from(list.children).filter(n => n.getAttribute('aria-hidden') !== 'true').length, 0);
  } finally { p.dom.window.close(); }
  const texts = {};
  for (const lang of ['en', 'de', 'nb', 'nn']) {
    const g = page({columns: 2, rows: 2}, {lang, tap: true}), h = page({columns: 2}, {lang, tap: true}), o = page({}, {lang, tap: true});
    try {
      texts[lang] = [o, h, g].map(q => q.host.querySelector('.ctm-parsons-hint').textContent);
      assert.equal(new Set(texts[lang]).size, 3, lang + ': one hint for the answer, the column and the cell');
      assert.equal(g.host.querySelectorAll('.ctm-parsons-cell .ctm-parsons-hint').length, 4, 'one in each cell');
    } finally { g.dom.window.close(); h.dom.window.close(); o.dom.window.close(); }
  }
  assert.deepEqual(texts.nb, ['Trykk eller dra steg hit', 'Trykk eller dra elementer hit', 'Trykk eller dra hit']);
});

// ---------------------------------------------------------------------------------------------------- the keyboard help
test('on a touch screen the keyboard instructions are visually hidden but still the description of every item', () => {
  const touch = page({}, {coarse: true}), mouse = page({}, {coarse: false});
  try {
    const help = touch.host.querySelector('.ctm-parsons-help');
    assert.ok(help.classList.contains('ctm-parsons-help-hidden'), 'hidden visually');
    assert.ok(help.textContent.length > 60 && /Escape/.test(help.textContent), 'its text is complete');
    assert.equal(help.getAttribute('hidden'), null, 'not the hidden attribute: that would remove it from the accessibility tree');
    const ids = Array.from(touch.host.querySelectorAll('.ctm-parsons-item'), n => n.getAttribute('aria-describedby'));
    assert.ok(ids.length === 4 && ids.every(id => id === help.id), 'every item is described by it');
    assert.ok(touch.doc.getElementById(help.id) === help);
    assert.match(css.split('}').find(b => b.includes('.ctm-parsons-help-hidden')), /position:\s*absolute;[^}]*clip/);
    assert.equal(mouse.host.querySelector('.ctm-parsons-help').classList.contains('ctm-parsons-help-hidden'), false, 'with a mouse: shown as before');
    // the keyboard brings them up; a touch hides them again (when it is over: see the test of the held view)
    touch.host.querySelector('.ctm-parsons-item').dispatchEvent(new touch.win.KeyboardEvent('keydown', {key: 'Tab', bubbles: true}));
    assert.equal(help.classList.contains('ctm-parsons-help-hidden'), false);
    const down = new touch.win.MouseEvent('pointerdown', {bubbles: true}); Object.defineProperty(down, 'pointerType', {value: 'touch'});
    touch.host.querySelector('.ctm-parsons-item').dispatchEvent(down);
    click(touch, touch.host.querySelector('.ctm-parsons-item'));
    assert.ok(help.classList.contains('ctm-parsons-help-hidden'));
  } finally { touch.dom.window.close(); mouse.dom.window.close(); }
});

test('the keyboard works as before on a touch screen (pick up, move, drop) and the instructions are the same text', async () => {
  const p = page({}, {tap: true});
  try {
    const a = pool(p, 'a'); a.focus(); press(p, a, ' '); press(p, a, 'ArrowLeft'); press(p, a, ' ');
    await tick();
    assert.deepEqual(p.editor.read().used, [[['a']]]); assert.deepEqual(p.changes.map(e => e.kind), ['key']);
    assert.equal(p.host.querySelector('.ctm-parsons-help').textContent, p.win.CTMLocales.table('parsons', 'en').instructions);
  } finally { p.dom.window.close(); }
});

// ---------------------------------------------------------------------------------------------------- texts
test('the new texts are in every language of the catalogue and the widget\'s defaults agree', () => {
  const keys = ['flipLabel', 'emptyAnswer', 'emptyColumn', 'emptyCell', 'emptyAnswerDrag', 'emptyColumnDrag', 'emptyCellDrag', 'availableHeaderTap', 'selectedPool', 'selectedPoolCell', 'selectedPlaced', 'selectedPlacedElsewhere', 'deselected',
    'placed', 'moveUp', 'moveDown', 'moveBack', 'moveRemove', 'toolsLabel', 'placeIn'];
  const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'});
  locale.forEach(text => dom.window.eval(text));
  const en = dom.window.CTMLocales.table('parsons', 'en');
  for (const lang of ['en', 'de', 'nb', 'nn']) {
    const table = dom.window.CTMLocales.table('parsons', lang);
    for (const key of keys) assert.ok(table[key] !== undefined && table[key] !== '', lang + ': ' + key);
    if (lang !== 'en') assert.notEqual(table.moveUp, en.moveUp, lang + ' is translated');
  }
  assert.equal(en.selectedPlaced('X', 'L', 2, 5), 'Selected X, position 2 of 5 in L. Use the buttons to move it.');
  // the English text of the widget without a catalogue is the catalogue's English
  const plainWidget = new JSDOM('<body><div id="h"></div></body>', {runScripts: 'outside-only'});
  plainWidget.window.eval(sortable); plainWidget.window.eval(source);
  try {
    const editor = plainWidget.window.ParsonsInput.create({animation: 0, tap: true}).mount(plainWidget.window.document.getElementById('h'), {name: 'x', items: ITEMS});
    assert.equal(plainWidget.window.document.querySelector('.ctm-parsons-hint').textContent, en.emptyAnswer);
    assert.equal(plainWidget.window.document.querySelector('.ctm-parsons-flip-text').textContent, en.flipLabel);
    editor.destroy();
  } finally { plainWidget.window.close(); }
  dom.window.close();
});

// ---------------------------------------------------------------------------------------------------- review: the page must not move under the finger
const pointer = (p, node, type, pointerType, extra = {}) => { const e = new p.win.MouseEvent(type, Object.assign({bubbles: true, cancelable: true}, extra)); Object.defineProperty(e, 'pointerType', {value: pointerType}); node.dispatchEvent(e); };
const helpHidden = p => p.host.querySelector('.ctm-parsons-help').classList.contains('ctm-parsons-help-hidden');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('nothing on the screen changes between a pointer going down and the click that ends the touch (the help, the hints, the buttons)', async () => {
  // a phone, after the keyboard was used: the help is shown; a tap must not take it away before the click is aimed
  const a = page({columns: 2}, {coarse: true});
  try {
    a.host.querySelector('.ctm-parsons-item').dispatchEvent(new a.win.KeyboardEvent('keydown', {key: 'Tab', bubbles: true}));
    assert.equal(helpHidden(a), false);
    pointer(a, pool(a, 'b'), 'pointerdown', 'touch');
    assert.equal(helpHidden(a), false, 'still shown while the finger is down');
    pointer(a, pool(a, 'b'), 'pointerup', 'touch');
    assert.equal(helpHidden(a), false, 'and when it comes up, until the click is handled');
    await tap(a, pool(a, 'b'));
    assert.equal(helpHidden(a), true, 'hidden after the click');
    assert.equal(a.wrap.dataset.selecting, 'pool', 'and the click took the item that was touched');
    assert.equal(a.host.querySelector('.ctm-parsons-selected').dataset.key, 'b');
  } finally { a.dom.window.close(); }
  // a laptop with a touch screen (the primary pointer is fine): the first touch turns tap on, and the view follows the click
  const b = page({}, {coarse: false});
  try {
    assert.equal(b.wrap.dataset.tap, 'false'); assert.equal(helpHidden(b), false);
    assert.equal(b.host.querySelector('.ctm-parsons-hint').textContent, 'Click or drag steps here');
    assert.equal(b.host.querySelector('.ctm-parsons-available-box .ctm-parsons-head').textContent, 'Click or drag from here:');
    pointer(b, pool(b, 'b'), 'pointerdown', 'touch');
    assert.equal(b.wrap.dataset.tap, 'false', 'not yet: the finger is down'); assert.equal(helpHidden(b), false);
    assert.equal(b.host.querySelector('.ctm-parsons-hint').textContent, 'Click or drag steps here');
    await tap(b, pool(b, 'b'));
    assert.deepEqual(b.editor.read().used, [[['b']]], 'the tap itself counted');
    assert.equal(b.wrap.dataset.tap, 'true'); assert.equal(helpHidden(b), true);
    assert.equal(b.host.querySelector('.ctm-parsons-available-box .ctm-parsons-head').textContent, 'Tap or drag from here:');
  } finally { b.dom.window.close(); }
  // A mouse click on a touch laptop places the item before the mouse instructions appear.
  const c = page({}, {coarse: false});
  try {
    pointer(c, pool(c, 'a'), 'pointerdown', 'touch'); await tap(c, pool(c, 'a'));
    assert.equal(c.wrap.dataset.tap, 'true'); assert.equal(helpHidden(c), true);
    pointer(c, pool(c, 'b'), 'pointerdown', 'mouse');
    assert.equal(c.wrap.dataset.tap, 'true', 'unchanged while the button is down'); assert.equal(helpHidden(c), true);
    await tap(c, pool(c, 'b'));
    assert.deepEqual(c.editor.read().used, [[['a','b']]], 'a mouse click places the step');
    assert.equal(c.wrap.dataset.tap, 'false'); assert.equal(helpHidden(c), false);
  } finally { c.dom.window.close(); }
  // a touch that ends without a click (a swipe): the view changes a moment after the finger comes up
  const d = page({}, {coarse: false});
  try {
    pointer(d, pool(d, 'b'), 'pointerdown', 'touch'); pointer(d, pool(d, 'b'), 'pointerup', 'touch');
    assert.equal(d.wrap.dataset.tap, 'false');
    await wait(400);
    assert.equal(d.wrap.dataset.tap, 'false', 'a click may still come (a browser may delay it): not yet');
    await wait(250);
    assert.equal(d.wrap.dataset.tap, 'true'); assert.equal(helpHidden(d), true);
    assert.deepEqual(d.editor.read().used, [[[]]], 'nothing was placed');
  } finally { d.dom.window.close(); }
});

test('M1: with tap the column buttons are always there (disabled until an item is selected), so selecting an available item moves nothing', async () => {
  const p = page({columns: 2, headers: ['Even', 'Odd']}, {tap: true});
  try {
    const buttons = () => Array.from(p.host.querySelectorAll('.ctm-parsons-place'));
    assert.equal(buttons().length, 2);
    assert.ok(buttons().every(b => p.win.getComputedStyle(b).display === 'block'), 'shown with nothing selected');
    assert.ok(buttons().every(b => b.disabled), 'but disabled');
    await tap(p, pool(p, 'a'));
    assert.ok(buttons().every(b => !b.disabled), 'a selected available item can go to either column');
    await tap(p, buttons()[1]);
    assert.deepEqual(p.editor.read().used, [[[]], [['a']]]); assert.ok(buttons().every(b => b.disabled), 'disabled again');
    await tap(p, item(p, 'a'));
    assert.deepEqual(buttons().map(b => b.disabled), [false, true], 'a placed item cannot be sent to the column it is in');
    await tap(p, buttons()[0]);
    assert.deepEqual(p.editor.read().used, [[['a']], [[]]]);
    assert.match(buttons()[0].textContent, /^Place in /);
  } finally { p.dom.window.close(); }
  const off = page({columns: 2}, {tap: false});
  try { assert.ok(Array.from(off.host.querySelectorAll('.ctm-parsons-place')).every(b => off.win.getComputedStyle(b).display === 'none'), 'no buttons without tap'); } finally { off.dom.window.close(); }
  // a drag that starts while an item is selected: the selection (and the room of its buttons) stays until the drag ends, and the drop lands
  const q = page({columns: 2}, {tap: true});
  try {
    await tap(q, pool(q, 'a'));
    const second = q.host.querySelector('.ctm-parsons-used[data-col="1"]'), source = q.win.Sortable.get(q.host.querySelector('.ctm-parsons-available'));
    source.options.onStart({});
    assert.ok(q.host.querySelector('.ctm-parsons-selected'), 'still selected while dragging');
    const c = pool(q, 'c'); second.appendChild(c);
    q.win.Sortable.get(second).options.onAdd({}); q.win.Sortable.get(second).options.onEnd({}); await tick();
    assert.deepEqual(q.editor.read().used, [[[]], [['c']]], 'the drop landed where it was dropped');
    assert.equal(q.host.querySelector('.ctm-parsons-selected'), null, 'and the selection went with the drag\'s end');
  } finally { q.dom.window.close(); }
});

test('M2: the buttons of the widget take their colours from the item, never from the page (they read on a light page in a dark system and the reverse)', () => {
  const rule = fragment => css.split('}').find(block => block.includes(fragment));
  for (const selector of ['.ctm-parsons[data-tap="true"] .ctm-parsons-place {', '.ctm-parsons-tool {', '.ctm-parsons-button {']) {
    const r = rule(selector); assert.ok(r, selector);
    assert.match(r, /background:\s*var\(--ctm-parsons-item-bg\)/, selector + ': an opaque background of the item');
    assert.match(r, /color:\s*var\(--ctm-parsons-item-fg\)/, selector);
  }
});

test('L1: a tap ends what the keyboard had picked up (on an item, an empty place, a button and a column button)', async () => {
  const grabbed = p => p.host.querySelectorAll('[data-grabbed]').length;
  // a tap on an available item
  const a = page({}, {tap: true});
  try {
    const first = pool(a, 'a'); first.focus(); press(a, first, 'Enter'); assert.equal(grabbed(a), 1);
    await tap(a, pool(a, 'b'));
    assert.equal(grabbed(a), 0); assert.deepEqual(a.editor.read().used, [[['b']]]);
    // a tap on a placed item, then a keyboard pick-up, then a tap on a button
    await tap(a, pool(a, 'c')); await tap(a, item(a, 'b'));
    const c = item(a, 'c'); c.focus(); press(a, c, 'Enter'); assert.equal(grabbed(a), 1);
    await tap(a, tool(a, 'down')); assert.equal(grabbed(a), 0);
    // a tap on the empty board
    c.focus(); press(a, c, 'Enter'); assert.equal(grabbed(a), 1);
    await tap(a, a.host.querySelector('.ctm-parsons-board')); assert.equal(grabbed(a), 0);
    // a clone's copy picked up from the pool: a tap drops it again
  } finally { a.dom.window.close(); }
  const g = page({columns: 2}, {tap: true});
  try {
    const x = pool(g, 'a'); x.focus(); press(g, x, 'Enter'); assert.equal(grabbed(g), 1);
    await tap(g, pool(g, 'b')); assert.equal(grabbed(g), 0, 'selecting another item');
    const y = pool(g, 'c'); y.focus(); press(g, y, 'Enter'); assert.equal(grabbed(g), 1);
    await tap(g, g.host.querySelector('.ctm-parsons-place[data-column="1"]'));
    assert.equal(grabbed(g), 0, 'a column button'); assert.deepEqual(g.editor.read().used, [[[]], [['b']]]);
  } finally { g.dom.window.close(); }
  const k = page({clone: true}, {tap: true});
  try {
    const x = pool(k, 'a'); x.focus(); press(k, x, 'Enter'); assert.equal(grabbed(k), 1); assert.equal(k.host.querySelectorAll('.ctm-parsons-used .ctm-parsons-item').length, 1, 'the copy');
    await tap(k, pool(k, 'b'));
    assert.equal(grabbed(k), 0); assert.deepEqual(k.editor.read().used, [[['b']]], 'the picked-up copy is taken back, and the tap added its own');
  } finally { k.dom.window.close(); }
});

test('L2: with tap the available items\' header says "Tap or drag from here:" (unless the author wrote one), in every language', () => {
  for (const [lang, tapText, dragText] of [['en', 'Tap or drag from here:', 'Drag from here:'], ['de', 'Von hier antippen oder ziehen:', 'Von hier ziehen:'],
    ['nb', 'Trykk eller dra herfra:', 'Dra herfra:'], ['nn', 'Trykk eller dra herfrå:', 'Dra herfrå:']]) {
    const t = page({}, {tap: true, lang}), d = page({}, {tap: false, lang}), own = page({availableHeader: 'Pick'}, {tap: true, lang});
    try {
      const head = q => q.host.querySelector('.ctm-parsons-available-box .ctm-parsons-head');
      assert.equal(head(t).textContent, tapText); assert.equal(head(d).textContent, dragText); assert.equal(head(own).textContent, 'Pick', 'the author\'s header stays');
      assert.equal(head(t).getAttribute('data-text'), tapText, 'and it is what the list is named by');
      assert.equal(t.host.querySelector('.ctm-parsons-available').getAttribute('aria-labelledby'), head(t).id);
    } finally { t.dom.window.close(); d.dom.window.close(); own.dom.window.close(); }
  }
});

test('L3: the hints say "drag" only when tap is off, and a locked answer has none', () => {
  for (const [lang, drag] of [['en', ['Drag steps here', 'Drag items here', 'Drag here']], ['de', ['Schritte hierher ziehen', 'Elemente hierher ziehen', 'Hierher ziehen']],
    ['nb', ['Dra steg hit', 'Dra elementer hit', 'Dra hit']], ['nn', ['Dra steg hit', 'Dra element hit', 'Dra hit']]]) {
    const texts = (opts) => [page({}, opts), page({columns: 2}, opts), page({columns: 2, rows: 1}, opts)].map(q => { try { return q.host.querySelector('.ctm-parsons-hint').textContent; } finally { q.dom.window.close(); } });
    assert.deepEqual(texts({tap: false, lang}), drag, lang);
    assert.ok(texts({tap: true, lang}).every((t, i) => t !== drag[i]), lang + ': with tap they are other texts');
  }
  const p = page({columns: 2, rows: 1}, {tap: true});
  try {
    const hint = p.host.querySelector('.ctm-parsons-hint');
    assert.notEqual(p.win.getComputedStyle(hint).display, 'none');
    p.editor.setReadonly(true);
    assert.equal(p.win.getComputedStyle(hint).display, 'none', 'locked: nothing to tap or drag');
    p.editor.setReadonly(false); assert.notEqual(p.win.getComputedStyle(hint).display, 'none');
  } finally { p.dom.window.close(); }
  const q = page({readonly: true}, {tap: true});
  try { assert.equal(q.win.getComputedStyle(q.host.querySelector('.ctm-parsons-hint')).display, 'none', 'locked from the start'); } finally { q.dom.window.close(); }
});

test('L4: narrow, the keys Up and Down in a grid go along the places as they are shown (row by row), and the buttons do the same', async () => {
  const spec = {columns: 2, rows: 2, index: ['', 'r1', 'r2'], headers: ['A', 'B']};
  const put = (q, used, available) => q.editor.write(JSON.stringify([[{used, available}, 1]]));
  const start = q => put(q, [[['a'], []], [[], []]], ['b', 'c', 'd']);
  const n = page(spec, {width: 300, tap: true}), k = page(spec, {width: 300, tap: true}), w = page(spec, {width: 800, tap: true});
  try {
    for (const q of [n, k, w]) start(q);
    // keyboard: pick up a, Down
    for (const [q, label] of [[k, 'narrow'], [w, 'wide']]) { const a = item(q, 'a'); a.focus(); press(q, a, ' '); press(q, a, 'ArrowDown'); press(q, a, ' '); await tick(); }
    assert.deepEqual(k.editor.read().used, [[[], []], [['a'], []]], 'narrow: the next place shown is the same row\'s next column (B, r1)');
    assert.deepEqual(w.editor.read().used, [[[], ['a']], [[], []]], 'wide: Down is the next row of the same column');
    // the buttons do what the keys do
    await tap(n, item(n, 'a')); await tap(n, tool(n, 'down'));
    assert.deepEqual(answer(n).used, k.editor.read().used, 'tap = keyboard');
    assert.equal(n.changes.at(-1).kind, 'tap');
    // up from there and the ends
    await tap(n, tool(n, 'up')); assert.deepEqual(n.editor.read().used, [[['a'], []], [[], []]]);
    assert.equal(tool(n, 'up').disabled, true, 'the first place shown');
    for (let i = 0; i < 3; i++) await tap(n, tool(n, 'down'));
    assert.deepEqual(n.editor.read().used, [[[], []], [[], ['a']]]); assert.equal(tool(n, 'down').disabled, true, 'the last place shown');
    // an occupant is swapped back, as in a column
    put(n, [[[], ['b']], [['a'], []]], ['c', 'd']);
    await tap(n, item(n, 'a')); await tap(n, tool(n, 'down'));
    assert.deepEqual(n.editor.read().used, [[[], ['a']], [['b'], []]], 'a moves to the next place shown, b to where a was');
    // without grabbing, focus follows the same order
    const first = item(n, 'b'); first.focus(); press(n, first, 'ArrowDown');
    assert.equal(n.doc.activeElement.dataset.key, 'a', 'focus: the next item shown');
    press(n, n.doc.activeElement, 'ArrowDown'); assert.equal(n.doc.activeElement.dataset.key, 'c', 'then the available items');
    // Left and Right still go from column to column, in the same row
    put(n, [[['a'], []], [[], []]], ['b', 'c', 'd']);
    const a = item(n, 'a'); a.focus(); press(n, a, ' '); press(n, a, 'ArrowRight'); press(n, a, ' '); await tick();
    assert.deepEqual(n.editor.read().used, [[[], []], [['a'], []]]);
  } finally { n.dom.window.close(); k.dom.window.close(); w.dom.window.close(); }
});

test('NIT: the selected item says so (aria-current) and its name is its own text, not the names of its buttons', async () => {
  const p = page({}, {tap: true});
  try {
    await tap(p, pool(p, 'a')); await tap(p, item(p, 'a'));
    const li = item(p, 'a'), body = li.querySelector('.ctm-parsons-content');
    assert.equal(li.getAttribute('aria-current'), 'true');
    assert.ok(body.id); assert.equal(li.getAttribute('aria-labelledby'), body.id, 'named by its text alone');
    assert.ok(li.contains(p.host.querySelector('.ctm-parsons-tools')) && !body.contains(p.host.querySelector('.ctm-parsons-tools')));
    await tap(p, li);
    assert.equal(li.hasAttribute('aria-current'), false); assert.equal(li.hasAttribute('aria-labelledby'), false);
    await tap(p, pool(p, 'b')); await tap(p, item(p, 'b'));
    assert.equal(p.host.querySelectorAll('[aria-current]').length, 1);
  } finally { p.dom.window.close(); }
});

test('N1: the buttons of a selected item are one row, and only their symbols under 22rem (their words stay as their names); the widget is touch-action: manipulation', async () => {
  const rule = fragment => { const m = css.split('}').find(block => block.includes(fragment)); assert.ok(m, fragment); return m; };
  assert.match(rule('.ctm-parsons-tools {'), /flex-wrap:\s*nowrap/);
  assert.match(rule('.ctm-parsons-tool {'), /flex:\s*1 1 0/);
  assert.match(rule('[data-compact="true"] .ctm-parsons-tool-text'), /position:\s*absolute;[^}]*clip/, 'visually hidden, not removed');
  assert.match(rule('.ctm-parsons {\n'), /touch-action:\s*manipulation/, 'the whole widget, not only the items');
  const p = page({}, {tap: true, width: 700, observer: true});
  try {
    assert.equal(p.wrap.dataset.compact, 'false');
    const change = async width => { p.state.width = width; p.state.observers[0].callback([]); await tick(); };
    await change(351); assert.equal(p.wrap.dataset.compact, 'true', 'under 22rem (352px)'); assert.equal(p.wrap.dataset.narrow, 'true');
    await change(352); assert.equal(p.wrap.dataset.compact, 'false'); assert.equal(p.wrap.dataset.narrow, 'true', 'narrow, with words');
    await change(600); assert.equal(p.wrap.dataset.narrow, 'false');
    await change(200); assert.equal(p.wrap.dataset.compact, 'true');
    // the words are still in the buttons: their names
    await tap(p, pool(p, 'a')); await tap(p, item(p, 'a'));
    assert.deepEqual(Array.from(p.host.querySelectorAll('.ctm-parsons-tool'), b => b.querySelector('.ctm-parsons-tool-text').textContent), ['Move up', 'Move down', 'Return']);
    assert.ok(Array.from(p.host.querySelectorAll('.ctm-parsons-tool-icon')).every(n => n.getAttribute('aria-hidden') === 'true'));
  } finally { p.dom.window.close(); }
});
