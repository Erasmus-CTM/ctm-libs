// The shared equivalence reasoning input (ui/ctm-equiv-input.js): the lines, the keyboard, a new line from a copy, pasted lines, the check
// of each line (text through textContent, TeX through the host's hook, STACK's markers in the page's language), the live region and the
// attributes that phones need. The real-browser checks are tests/browser/equiv.mjs.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');
const source = fs.readFileSync(path.join(C.library, 'ui/ctm-equiv-input.js'), 'utf8');
const css = fs.readFileSync(path.join(C.library, 'ui/ctm-equiv-input.css'), 'utf8');
const locale = ['ctm-locale.js', 'equiv.js'].map(name => fs.readFileSync(path.join(C.library, 'locales', name), 'utf8'));

const plain = value => JSON.parse(JSON.stringify(value));
const tick = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms));

function page(spec = {}, options = {}) {
  const dom = new JSDOM('<body><div id="host"></div></body>', {runScripts: 'outside-only'});
  dom.window.eval(source);
  const changes = [], tex = [];
  const factory = dom.window.EquivInput.create(Object.assign({
    onChange: event => changes.push(plain(event)),
    renderTeX: (element, text) => { tex.push(text); element.textContent = '[' + text + ']'; element.setAttribute('data-tex', 'true'); },
  }, options));
  const host = dom.window.document.getElementById('host');
  const editor = factory.mount(host, Object.assign({name: 'ans1'}, spec));
  const read = editor.read; editor.read = () => plain(read());
  return {dom, host, editor, changes, tex, doc: dom.window.document, wrap: host.firstElementChild};
}
const inputs = p => Array.from(p.host.querySelectorAll('.ctm-equiv-input'));
const values = p => inputs(p).map(i => i.value);
function type(p, input, text) {
  input.value = text;
  input.dispatchEvent(new p.dom.window.Event('input', {bubbles: true}));
}
function press(p, element, key, init = {}) {
  const event = new p.dom.window.KeyboardEvent('keydown', Object.assign({key, bubbles: true, cancelable: true}, init));
  element.dispatchEvent(event); return event;
}
const live = p => p.host.querySelector('.ctm-equiv-live').textContent;

test('restoring rows leaves the editor quiet and discards old checks', async () => {
  const p = page({lines: ['x=1']});
  try {
    p.editor.setValidation({state: 'invalid', messages: ['Old message']});
    type(p, inputs(p)[0], 'x=2');
    const seq = p.editor.seq;
    p.editor.write(['x=3', '', '  x = 4  '], {silent: true});
    assert.deepEqual(values(p), ['x=3', '', '  x = 4  ']);
    assert.equal(p.editor.setValidation({seq, state: 'valid'}), false);
    assert.equal(p.changes.length, 1);
    assert.equal(p.wrap.hasAttribute('aria-busy'), false);
    assert.equal(p.wrap.getAttribute('data-state'), 'none');
    assert.equal(p.host.querySelector('.ctm-equiv-general').textContent, '');
    await tick();
    assert.equal(live(p), '');
  } finally { p.dom.window.close(); }
});

test('a saved draft can exceed the grading limit and keep trailing blank rows', () => {
  const p = page(), rows = Array(17).fill('x'.repeat(2000));
  try {
    assert.throws(() => p.editor.write(rows), /too long/);
    p.editor.write(rows, {silent: true});
    assert.deepEqual(values(p), rows);
    assert.throws(() => p.editor.write(Array(33).fill(rows[0]), {silent: true}), /too long/);
    assert.throws(() => p.editor.write(['x'.repeat(2001)], {silent: true}), /a line is too long/);
    assert.throws(() => p.editor.write(Array(201).fill(''), {silent: true}), /too many lines/);
    assert.deepEqual(values(p), rows);
    p.editor.write('x=1\n\n', {silent: true});
    assert.deepEqual(values(p), ['x=1', '', '']);
  } finally { p.dom.window.close(); }
});

test('the specification: lines as text or a list, limits and a readable error', () => {
  const p = page({lines: 'x^2=1\n(x-1)(x+1)=0'});
  try {
    assert.deepEqual(values(p), ['x^2=1', '(x-1)(x+1)=0']);
    assert.deepEqual(p.editor.read().lines, ['x^2=1', '(x-1)(x+1)=0']);
    assert.equal(p.editor.read().text, 'x^2=1\n(x-1)(x+1)=0');
    assert.deepEqual(values(page({}) && page({})), ['']);
    const E = p.dom.window.EquivInput;
    assert.throws(() => E.normalizeSpec(null), /missing specification/);
    assert.throws(() => E.normalizeSpec({lines: [1]}), /not text/);
    assert.throws(() => E.normalizeSpec({lines: ['x'.repeat(2001)]}), /too long/);
    assert.throws(() => E.normalizeSpec({lines: new Array(201).fill('x')}), /too many/);
    assert.throws(() => E.normalizeSpec({maxLines: 0}), /maxLines/);
    assert.throws(() => E.normalizeSpec({lines: new Array(20).fill('x'.repeat(2000))}), /too long/);
  } finally { p.dom.window.close(); }
});

test('the boxes are what a phone needs: no capitals, no correction, no spell checking, an accessible name and description', () => {
  const p = page({name: 'ans7', description: 'Solve the equation step by step.'});
  try {
    const input = inputs(p)[0];
    assert.equal(input.getAttribute('autocapitalize'), 'off');
    assert.equal(input.getAttribute('autocorrect'), 'off');
    assert.equal(input.getAttribute('spellcheck'), 'false');
    assert.equal(input.getAttribute('autocomplete'), 'off');
    assert.equal(input.getAttribute('type'), 'text');
    assert.equal(input.getAttribute('aria-label'), 'Line 1 of 1');
    assert.ok(input.getAttribute('aria-describedby'), 'each box points at the check of its line');
    assert.ok(p.host.querySelector('#' + input.getAttribute('aria-describedby')));
    assert.equal(p.wrap.getAttribute('role'), 'group');
    const name = p.host.querySelector('#' + p.wrap.getAttribute('aria-labelledby')).textContent;
    assert.equal(name, 'Equivalence reasoning answer: ans7');
    const description = p.wrap.getAttribute('aria-describedby').split(' ').map(id => p.host.querySelector('#' + id).textContent).join(' ');
    assert.match(description, /Enter starts a new line, Shift\+Enter starts a new line with a copy/);
    assert.match(description, /Solve the equation step by step\./);
    const live = p.host.querySelector('.ctm-equiv-live');
    assert.equal(live.getAttribute('role'), 'status'); assert.equal(live.getAttribute('aria-live'), 'polite');
    // sizes: 16px or more for the text, 44px for every target (the style sheet)
    assert.match(css, /\.ctm-equiv-input \{[^}]*font-size: max\(16px, 1rem\)/);
    assert.match(css, /\.ctm-equiv-input \{[^}]*min-height: 44px/);
    assert.match(css, /\.ctm-equiv-button \{[^}]*min-width: 44px; min-height: 44px/);
  } finally { p.dom.window.close(); }
});

test('Enter adds a line, Shift+Enter a line with a copy, the buttons do the same, Backspace on an empty line removes it', async () => {
  const p = page({lines: ['x^2=4']});
  try {
    const first = inputs(p)[0];
    first.focus();
    const enter = press(p, first, 'Enter');
    assert.ok(enter.defaultPrevented);
    assert.deepEqual(values(p), ['x^2=4', '']);
    assert.equal(p.doc.activeElement, inputs(p)[1]);
    type(p, inputs(p)[1], 'x=2 or x=-2');
    press(p, inputs(p)[1], 'Enter', {shiftKey: true});
    assert.deepEqual(values(p), ['x^2=4', 'x=2 or x=-2', 'x=2 or x=-2']);
    assert.equal(p.doc.activeElement, inputs(p)[2]);
    await tick(); assert.equal(live(p), 'Line 3 added, a copy of line 2.');
    // the Copy button of line 1 puts a copy under line 1
    p.host.querySelectorAll('.ctm-equiv-copy')[0].click();
    assert.deepEqual(values(p), ['x^2=4', 'x^2=4', 'x=2 or x=-2', 'x=2 or x=-2']);
    assert.equal(p.doc.activeElement, inputs(p)[1]);
    // the Add button appends an empty line
    p.host.querySelector('.ctm-equiv-add').click();
    assert.deepEqual(values(p), ['x^2=4', 'x^2=4', 'x=2 or x=-2', 'x=2 or x=-2', '']);
    // Backspace on the empty last line removes it and the focus stays with the line before
    press(p, inputs(p)[4], 'Backspace');
    assert.deepEqual(values(p), ['x^2=4', 'x^2=4', 'x=2 or x=-2', 'x=2 or x=-2']);
    assert.equal(p.doc.activeElement, inputs(p)[3]);
    // Backspace on a line with text edits it, it does not remove it
    const kept = press(p, inputs(p)[3], 'Backspace');
    assert.equal(kept.defaultPrevented, false); assert.equal(inputs(p).length, 4);
    // Remove button; the last line cannot be removed
    p.host.querySelectorAll('.ctm-equiv-remove')[0].click();
    assert.equal(inputs(p).length, 3);
    p.host.querySelectorAll('.ctm-equiv-remove')[0].click(); p.host.querySelectorAll('.ctm-equiv-remove')[0].click();
    assert.equal(inputs(p).length, 1); assert.ok(p.host.querySelector('.ctm-equiv-remove').disabled);
    // the labels follow the numbers
    p.host.querySelector('.ctm-equiv-add').click();
    assert.deepEqual(inputs(p).map(i => i.getAttribute('aria-label')), ['Line 1 of 2', 'Line 2 of 2']);
    assert.equal(p.host.querySelectorAll('.ctm-equiv-copy')[1].getAttribute('aria-label'), 'New line with a copy of line 2');
  } finally { p.dom.window.close(); }
});

test('the arrow keys move between lines, and a composition (an input method) never adds a line', () => {
  const p = page({lines: ['a', 'b', 'c']});
  try {
    inputs(p)[0].focus();
    press(p, inputs(p)[0], 'ArrowDown'); assert.equal(p.doc.activeElement, inputs(p)[1]);
    press(p, inputs(p)[1], 'ArrowUp'); assert.equal(p.doc.activeElement, inputs(p)[0]);
    const composing = press(p, inputs(p)[0], 'Enter', {isComposing: true});
    assert.equal(composing.defaultPrevented, false); assert.equal(inputs(p).length, 3);
  } finally { p.dom.window.close(); }
});

test('several lines pasted into one box become lines; one line is pasted as usual', async () => {
  const p = page({lines: ['x=1', '']});
  try {
    const box = inputs(p)[1];
    const paste = text => {
      const event = new p.dom.window.Event('paste', {bubbles: true, cancelable: true});
      event.clipboardData = {getData: () => text};
      box.dispatchEvent(event); return event;
    };
    assert.equal(paste('plain text').defaultPrevented, false);
    const event = paste('x^2-1=0\r\n(x-1)(x+1)=0\r\nx=1 or x=-1\r\n\r\n');
    assert.ok(event.defaultPrevented);
    assert.deepEqual(values(p), ['x=1', 'x^2-1=0', '(x-1)(x+1)=0', 'x=1 or x=-1']);
    await tick(); assert.equal(live(p), '3 lines pasted.');
    assert.equal(p.changes.at(-1).kind, 'paste');
    // too many lines are refused with a message and nothing changes
    const small = page({maxLines: 3, lines: ['a']});
    const target = inputs(small)[0];
    const big = new small.dom.window.Event('paste', {bubbles: true, cancelable: true}); big.clipboardData = {getData: () => 'a\nb\nc\nd'};
    target.dispatchEvent(big);
    assert.deepEqual(values(small), ['a']);
    await tick(); assert.equal(live(small), 'No more than 3 lines can be added.');
    small.dom.window.close();
  } finally { p.dom.window.close(); }
});

test('an overlong pasted line leaves the existing text intact on either side of the selection', async () => {
  const p = page({lines: ['abc']});
  try {
    const box = inputs(p)[0];
    box.setSelectionRange(1, 2);
    for (const text of ['x'.repeat(2000) + '\ny', 'x\n' + 'y'.repeat(2000), 'x'.repeat(1999) + '\n']) {
      const event = new p.dom.window.Event('paste', {bubbles: true, cancelable: true});
      event.clipboardData = {getData: () => text};
      box.dispatchEvent(event);
      assert.equal(event.defaultPrevented, true);
      assert.deepEqual(values(p), ['abc']);
      assert.equal(p.changes.length, 0);
      await tick();
      assert.match(live(p), /Nothing was pasted.*2000/);
    }
  } finally { p.dom.window.close(); }
});

test('every edit reports the text and the check that is shown goes stale, then the answer of the host replaces it', async () => {
  const p = page({lines: ['x^2=4', 'x=2 or x=-2']});
  try {
    assert.equal(p.changes.length, 0);
    type(p, inputs(p)[0], 'x^2=4 ');
    const event = p.changes.at(-1);
    assert.equal(event.kind, 'edit'); assert.equal(event.row, 1); assert.deepEqual(event.lines, ['x^2=4', 'x=2 or x=-2']);
    assert.equal(p.wrap.getAttribute('aria-busy'), 'true');
    const seq = event.seq;
    assert.equal(p.editor.setValidation({seq: seq - 1, state: 'valid', lines: []}), false, 'an answer to older text is ignored');
    assert.equal(p.editor.setValidation({seq, state: 'invalid', lines: [
      {state: 'valid', tex: 'x^2=4', symbol: '\\Leftrightarrow', domain: '\\mathbb{R}'},
      {state: 'invalid', tex: 'x=2 !OR! x=-2', message: 'Not equivalent to \\(x^2=4\\).'}], messages: ['You mix \\(a\\) and \\(b\\).']}), true);
    const rows = Array.from(p.host.querySelectorAll('.ctm-equiv-row'));
    assert.deepEqual(rows.map(r => r.getAttribute('data-state')), ['valid', 'invalid']);
    assert.equal(p.wrap.getAttribute('data-state'), 'invalid'); assert.equal(p.wrap.hasAttribute('aria-busy'), false);
    // the TeX of the host's hook, with STACK's markers in the page's words
    assert.deepEqual(p.tex, ['\\Leftrightarrow', 'x^2=4', '\\mathbb{R}', 'x=2 or x=-2', 'x^2=4', 'a', 'b']);
    // the text of a message is text, and \(...\) goes to the TeX hook
    const message = rows[1].querySelector('.ctm-equiv-message');
    assert.equal(message.textContent, 'Not equivalent to [x^2=4].');
    assert.equal(message.querySelectorAll('[data-tex]').length, 1);
    // a mark and a hidden word go with the colour
    assert.equal(rows[0].querySelector('.ctm-equiv-mark').textContent, '✓');
    assert.match(rows[1].querySelector('.ctm-equiv-check .ctm-equiv-sr').textContent, /not valid/);
    assert.equal(p.host.querySelector('.ctm-equiv-general-message').textContent, 'You mix [a] and [b].');
    await tick(); assert.equal(live(p), 'Line 2 is not valid: Not equivalent to x^2=4.');
    // typing again dims what is shown and keeps it
    type(p, inputs(p)[1], 'x=2');
    assert.equal(rows[1].getAttribute('data-stale'), 'true'); assert.equal(rows[1].getAttribute('data-state'), 'invalid');
    assert.ok(rows[1].querySelector('.ctm-equiv-message').textContent.length > 0);
    // all valid
    p.editor.setValidation({state: 'valid', lines: [{state: 'valid', tex: 'x'}, {state: 'valid', tex: 'y'}]});
    await tick(); assert.equal(live(p), 'All 2 lines are valid.');
    assert.equal(rows[1].hasAttribute('data-stale'), false);
    // blank lines carry no check, and the checks follow the NON-EMPTY lines
    p.editor.write(['a', '', 'b']);
    p.editor.setValidation({state: 'valid', lines: [{state: 'valid', tex: 'A'}, {state: 'invalid', tex: 'B', message: 'no'}]});
    const after = Array.from(p.host.querySelectorAll('.ctm-equiv-row')).map(r => r.getAttribute('data-state'));
    assert.deepEqual(after, ['valid', 'none', 'invalid']);
  } finally { p.dom.window.close(); }
});

test('nothing from the author, the learner or the CAS becomes markup', () => {
  const evil = '<img src=x onerror="window.pwned=1"><script>window.pwned=2</script>';
  const p = page({name: evil, description: evil, lines: [evil]});
  try {
    p.editor.setValidation({state: 'invalid', lines: [{state: 'invalid', tex: evil, symbol: evil, domain: evil, message: evil + ' \\(' + evil + '\\)'}], messages: [evil]});
    assert.equal(p.host.querySelectorAll('img, script, iframe, a, style').length, 0);
    assert.equal(p.dom.window.pwned, undefined);
    assert.equal(inputs(p)[0].value, evil);
    assert.ok(p.host.textContent.includes(evil));
    // the page's own renderTeX is the only way TeX goes anywhere; without one the TeX is shown as text
    const bare = page({lines: ['x']}, {renderTeX: undefined});
    bare.editor.setValidation({state: 'valid', lines: [{state: 'valid', tex: '<b>x</b>'}]});
    assert.equal(bare.host.querySelectorAll('b').length, 0);
    assert.match(bare.host.querySelector('.ctm-equiv-expression').textContent, /<b>x<\/b>/);
    bare.dom.window.close();
  } finally { p.dom.window.close(); }
});

test('the markers of STACK\'s TeX are replaced by the words of the page\'s language, and only by plain text', () => {
  const E = page({}).dom.window.EquivInput;
  const en = E.labelSet({});
  assert.equal(E.applyTags('a !OR! b !AND! c', en), 'a or b and c');
  assert.equal(E.applyTags('\\text{!LET! } x', en), '\\text{Let } x');
  assert.equal(E.applyTags('!NOPE!', en), '!NOPE!');
  const hostile = E.labelSet({tagOR: '\\input{x}{$%}'});
  assert.equal(E.applyTags('a !OR! b', hostile), 'a inputx b');
  const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'});
  dom.window.eval(locale.join('\n'));
  for (const [lang, or, let_] of [['en', 'or', 'Let'], ['de', 'oder', 'Sei'], ['nb', 'eller', 'La'], ['nn', 'eller', 'La']]) {
    const table = dom.window.CTMLocales.table('equiv', lang);
    const labels = E.labelSet(table);
    assert.match(labels.pasteTooLong(2000), /2000/);
    if (lang !== 'en') assert.notEqual(labels.pasteTooLong(2000), en.pasteTooLong(2000), lang);
    const older = {...table};
    delete older.pasteTooLong;
    assert.equal(E.labelSet(older).pasteTooLong(2000), en.pasteTooLong(2000));
    assert.equal(E.applyTags('!OR!', labels), or, lang); assert.equal(E.applyTags('!LET!', labels), let_, lang);
    assert.ok(labels.lineLabel(2, 5).includes('2') && labels.lineLabel(2, 5).includes('5'), lang);
    assert.ok(labels.copied(3, 2).includes('3') && labels.copied(3, 2).includes('2'), lang);
    assert.ok(labels.allValid(1) !== labels.allValid(4), lang);
    if (lang !== 'en') assert.notEqual(labels.instructions, en.instructions, lang);
  }
  assert.equal(E.splitMath('a \\(x\\) b \\[y\\] c').length, 5);
  assert.deepEqual(plain(E.splitMath('open \\(x')), [{text: 'open \\(x'}]);
});

test('a locked answer takes no input, and the widget can be rebuilt and destroyed', async () => {
  const p = page({lines: ['x=1'], readonly: true});
  try {
    assert.ok(inputs(p)[0].readOnly); assert.ok(p.host.querySelector('.ctm-equiv-add').disabled);
    press(p, inputs(p)[0], 'Enter'); assert.equal(inputs(p).length, 1);
    p.editor.setReadonly(false);
    assert.equal(inputs(p)[0].readOnly, false);
    press(p, inputs(p)[0], 'Enter'); assert.equal(inputs(p).length, 2);
    const again = p.dom.window.EquivInput.create({}).mount(p.host, {lines: 'q'});
    assert.equal(p.host.querySelectorAll('.ctm-equiv').length, 1); assert.deepEqual(values(p), ['q']);
    again.destroy(); assert.equal(p.host.children.length, 0);
    assert.throws(() => again.read(), /destroyed/);
  } finally { p.dom.window.close(); }
});

test('the maximum number of lines is kept', async () => {
  const p = page({maxLines: 2, lines: ['a', 'b']});
  try {
    assert.ok(p.host.querySelector('.ctm-equiv-add').disabled);
    press(p, inputs(p)[1], 'Enter'); assert.equal(inputs(p).length, 2);
  } finally { p.dom.window.close(); }
});

test('the widget reports the version of ctm-libs, and the catalogue is the one the lua module loads', () => {
  const version = /^version:\s*(\S+)/m.exec(fs.readFileSync(path.join(C.library, '_extension.yml'), 'utf8'))[1];
  const p = page({});
  try {
    assert.equal(p.dom.window.EquivInput.version, version);
    assert.match(fs.readFileSync(path.join(C.library, 'lua/equiv.lua'), 'utf8'), /ctm\.locale\.use\("equiv"\)[\s\S]*ui\/ctm-equiv-input\.js/);
  } finally { p.dom.window.close(); }
});

test('a message that echoes the learner is plain text when the host says so, and never typeset', () => {
  const p = page({lines: ['x=1', 'x=2']});
  const echoed = 'Unexpected trailing text \\(\\href{javascript:alert(1)}{click}\\)';
  p.editor.setValidation({state: 'invalid', lines: [{state: 'invalid', message: echoed, plain: true}, {state: 'invalid', message: 'a \\(b\\) c'}], messages: [echoed], plainMessages: true});
  const [first, second] = Array.from(p.host.querySelectorAll('.ctm-equiv-row')).map(row => row.querySelector('.ctm-equiv-message'));
  assert.equal(first.textContent, echoed);
  assert.equal(first.querySelector('[data-tex]'), null, 'no TeX element for a plain message');
  assert.ok(second.querySelector('[data-tex]'), 'a message of the host without the flag is typeset as before');
  assert.equal(p.host.querySelector('.ctm-equiv-general-message').querySelector('[data-tex]'), null);
  assert.equal(p.host.querySelector('.ctm-equiv-general-message').textContent, echoed);
  assert.deepEqual(p.tex.filter(text => /href/.test(text)), [], 'the echoed text never reaches the TeX hook');
});

test('a step that is marked wrong has no tick, keeps its arrow and says so to a screen reader', () => {
  const p = page({lines: ['x^2=4', 'x=2']});
  p.editor.setValidation({state: 'valid', lines: [{state: 'valid', tex: 'x^2=4'}, {state: 'valid', symbol: '\\color{red}{\\Leftarrow}', tex: 'x=2'}], messages: []});
  const [one, two] = Array.from(p.host.querySelectorAll('.ctm-equiv-row'));
  assert.equal(one.querySelector('.ctm-equiv-mark').textContent, '✓');
  assert.equal(two.querySelector('.ctm-equiv-mark').textContent, '');
  assert.equal(two.getAttribute('data-step'), 'wrong');
  assert.ok(p.tex.some(text => /Leftarrow/.test(text)), 'the arrow is still there');
  assert.match(two.querySelector('.ctm-equiv-sr').textContent, /does not follow/);
  assert.match(css, /data-step="wrong"\] \.ctm-equiv-mark \{ visibility: hidden/);
});

test('the instructions say when the lines are checked, in every language', () => {
  const p = page();
  assert.doesNotMatch(p.host.querySelector('.ctm-equiv-help').textContent, /as you type/);
  for (const lang of ['en', 'de', 'nb', 'nn']) {
    const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'});
    locale.forEach(text => dom.window.eval(text));
    const table = dom.window.CTMLocales.table('equiv', lang);
    assert.doesNotMatch(table.instructions, /as you type|beim Tippen|mens du skriver|medan du skriv/, lang);
    assert.ok(table.stateStepWrong, lang);
  }
});

test('the hosts have a message for a line that is too large to check, an answer that is too short and an argument that could not be graded, in every language', () => {
  for (const lang of ['en', 'de', 'nb', 'nn']) {
    const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'});
    locale.forEach(text => dom.window.eval(text));
    const table = dom.window.CTMLocales.table('equiv', lang);
    assert.match(table.checkTooLarge, /\w{4}/, lang);
    assert.match(table.checkShort, /\w{4}/, lang);
    assert.match(table.checkUngraded, /\w{4}/, lang);
  }
});

test('the messages of a last line that is not in the expected form, a line that only repeats the one before and a start at the result are in every language', () => {
  for (const lang of ['en', 'de', 'nb', 'nn']) {
    const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'});
    locale.forEach(text => dom.window.eval(text));
    const table = dom.window.CTMLocales.table('equiv', lang);
    // the form is named, with the two examples of a difference of form that is not a difference of value
    assert.match(table.checkLast, /0\.5/, lang);
    assert.match(table.checkLast, /sqrt\(2\)/, lang);
    assert.match(table.checkRepeat, /\w{6}/, lang);
    assert.match(table.checkStart, /\w{6}/, lang);
    assert.notEqual(table.checkRepeat, table.checkShort, lang);
  }
  const english = (() => { const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'}); locale.forEach(text => dom.window.eval(text)); return dom.window.CTMLocales.table('equiv', 'en'); })();
  assert.match(english.checkRepeat, /repeats a line before it/);
  assert.doesNotMatch(english.checkRepeat, /the line before it/);
  // The host's check compares a line with every line before it (formProgram in ctm-stack's equiv-engine.js), so the texts say "a line before it".
  const wording = {de: /eine frühere Zeile/, nb: /en tidligere linje/, nn: /ei tidlegare linje/};
  for (const [lang, pattern] of Object.entries(wording)) {
    const dom = new JSDOM('<body></body>', {runScripts: 'outside-only'});
    locale.forEach(text => dom.window.eval(text));
    assert.match(dom.window.CTMLocales.table('equiv', lang).checkRepeat, pattern, lang);
  }
  assert.match(english.checkStart, /starts with the result/);
});

test('on a narrow widget Copy and Remove stay on the row of the box as icon buttons of 44px with the words as names', () => {
  const narrow = css.slice(css.indexOf('@container (max-width: 30rem)'));
  assert.match(narrow, /grid-template-columns: 1\.5rem minmax\(0, 1fr\) 44px 44px/);
  assert.doesNotMatch(narrow, /grid-row: 2/, 'nothing is moved under the box');
  assert.match(narrow, /ctm-equiv-button-text \{ position: absolute; width: 1px/, 'the word is kept for assistive technology, not drawn');
  const p = page({lines: ['x=1', 'x=2']});
  assert.equal(p.host.querySelector('.ctm-equiv-copy').getAttribute('aria-label'), 'New line with a copy of line 1');
  assert.equal(p.host.querySelector('.ctm-equiv-remove').getAttribute('aria-label'), 'Remove line 1');
});
