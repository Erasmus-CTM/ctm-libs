// The shared drag-and-drop input in real browsers: a pointer drag (Sortable's own drag), the keyboard, touch (Chromium: real touch
// events through the DevTools protocol), the visible focus ring, the live announcements, and no request outside the page's server.
// On phones (Playwright's Pixel 7 and iPhone 13 at 320, 360 and 400 px) the narrow layout without sideways scroll, the tap flows and
// the hidden keyboard help; at 1280 px the wide layout, the layout button and the pointer drag.
//
//   node tests/browser/parsons.mjs [chromium] [firefox] [webkit]   (default: chromium)
//
// Needs Playwright (.github/workflows/browser.yml); CHROMIUM_PATH selects a local Chromium. KaTeX (node_modules, `npm ci`) gives the
// phone page its formulas; without it those items are plain text.
import assert from 'node:assert/strict';
import playwright from 'playwright';
import {serve, hasKatex} from './parsons-fixture.mjs';

const browsers = process.argv.slice(2).length ? process.argv.slice(2) : ['chromium'];

const center = async locator => { const box = await locator.boundingBox(); assert.ok(box, 'visible'); return {x: box.x + box.width / 2, y: box.y + box.height / 2}; };
async function drag(page, from, to) {
  const a = await center(from), b = await center(to);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  await page.mouse.move(a.x + 6, a.y + 6, {steps: 3});
  await page.mouse.move(b.x, b.y, {steps: 12}); await page.mouse.up();
}
const used = (page, id) => page.evaluate(i => JSON.parse(JSON.stringify(window.editors[i].read().used)), id);

// ------------------------------------------------------------------------------------------------ phones and a wide screen
const PHONES = {chromium: ['Pixel 7', 'iPhone 13'], webkit: ['iPhone 13'], firefox: ['Pixel 7']};
const WIDTHS = [320, 360, 400];
const phoneContext = (name, browser, device, width) => {
  const descriptor = {...playwright.devices[device]}; delete descriptor.defaultBrowserType;
  if (name === 'firefox') delete descriptor.isMobile; // not supported there
  return browser.newContext({...descriptor, viewport: {width, height: 800}});
};
function watch(page, origin) {
  const seen = {problems: [], outside: []};
  page.on('console', message => { if (message.type() === 'error') seen.problems.push(message.text()); });
  page.on('pageerror', error => seen.problems.push(String(error)));
  page.on('request', request => { if (!request.url().startsWith(origin) && !request.url().startsWith('data:')) seen.outside.push(request.url()); });
  return seen;
}
const snap = (page, id) => page.evaluate(i => { const r = window.editors[i].read(); return JSON.parse(JSON.stringify({used: r.used, available: r.available})); }, id);
const kinds = (page, id) => page.evaluate(i => window.changes[i].map(e => e.kind), id);
const live = (page, id) => page.locator('#' + id + ' .ctm-parsons-live').textContent();
const sel = (id, key, where = '') => `#${id} ${where} [data-key="${key}"]`;

// What the widgets look like at one phone width: nothing wider than the widget, the stacked layout, the help hidden, big targets.
async function layoutChecks(page, label) {
  const ids = ['proof', 'group', 'grid', 'clone', 'locked'];
  for (const id of ids) {
    const wrap = page.locator('#' + id + ' .ctm-parsons');
    assert.equal(await wrap.getAttribute('data-narrow'), 'true', label + ' ' + id + ': narrow');
    assert.equal(await wrap.getAttribute('data-tap'), 'true', label + ' ' + id + ': touch');
    const extent = await wrap.evaluate(w => {
      const box = w.getBoundingClientRect(), wide = [];
      w.querySelectorAll('*').forEach(n => {
        if (n.closest('.ctm-parsons-help-hidden, .ctm-parsons-live, .katex-mathml, mjx-assistive-mml')) return; // clipped text for screen readers
        const r = n.getBoundingClientRect();
        if (r.width && (r.right > box.right + 1 || r.left < box.left - 1)) wide.push(n.className + ' ' + Math.round(r.right - box.right));
      });
      return {scroll: w.scrollWidth, client: w.clientWidth, wide};
    });
    assert.ok(extent.scroll <= extent.client, label + ' ' + id + ': no sideways scroll in the widget ' + JSON.stringify(extent));
    assert.deepEqual(extent.wide, [], label + ' ' + id + ': nothing outside the widget');
    assert.equal(await wrap.locator('.ctm-parsons-flip').evaluate(n => getComputedStyle(n).display), 'none', label + ' ' + id + ': the layout button is hidden when stacked');
    // the keyboard help is in the page and described, but takes no room
    const help = await wrap.locator('.ctm-parsons-help').evaluate(n => { const r = n.getBoundingClientRect(); return {w: r.width, h: r.height, text: n.textContent.length, id: n.id}; });
    assert.ok(help.w <= 1 && help.h <= 1 && help.text > 60, label + ' ' + id + ': the help is visually hidden but present ' + JSON.stringify(help));
    assert.equal(await wrap.locator('.ctm-parsons-item').first().getAttribute('aria-describedby'), help.id);
    // touch targets of at least 44 px
    const heights = await wrap.locator('.ctm-parsons-item').evaluateAll(list => list.map(n => n.getBoundingClientRect().height));
    assert.ok(heights.every(h => h >= 43.5), label + ' ' + id + ': items at least 44px tall ' + heights);
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), label + ': the page does not scroll sideways');
  // the hints of the empty answers, one per list, and nothing where there are items
  for (const [id, count] of [['proof', 1], ['group', 2], ['grid', 4], ['clone', 1]]) {
    const hints = page.locator('#' + id + ' .ctm-parsons-hint');
    assert.equal(await hints.count(), count, label + ' ' + id + ': hints');
    for (let i = 0; i < count; i++) {
      assert.ok(await hints.nth(i).isVisible(), label + ' ' + id + ': the hint shows');
      assert.equal(await hints.nth(i).evaluate(n => n.closest('ul').querySelectorAll('.ctm-parsons-item').length), 0);
    }
  }
  assert.match(await page.locator('#proof .ctm-parsons-hint').textContent(), /^Tap or drag steps here$/);
  // long words and formulas wrap inside their item
  const wrapped = await page.locator('#proof .ctm-parsons-available .ctm-parsons-item').evaluateAll(list => list.map(n => [n.dataset.key, n.scrollWidth - n.clientWidth]));
  assert.ok(wrapped.every(([, extra]) => extra <= 1), label + ': items wrap their content ' + JSON.stringify(wrapped));
  if (hasKatex) assert.ok(await page.locator('#proof .katex').count() >= 2, label + ': formulas are typeset');
  // the answer list's width is the widget's, the available items' too (stacked, not side by side)
  const boxes = await page.evaluate(() => { const u = document.querySelector('#proof .ctm-parsons-used').getBoundingClientRect(), a = document.querySelector('#proof .ctm-parsons-available').getBoundingClientRect();
    return {uw: u.width, aw: a.width, ub: u.bottom, at: a.top}; });
  assert.ok(Math.abs(boxes.uw - boxes.aw) <= 1 && boxes.at >= boxes.ub, label + ': answer on top, available items below, full width ' + JSON.stringify(boxes));
}

// The same moves as a drag does them, by tapping.
async function tapFlows(page, label, dragged) {
  // ordering: tap two available items, then select a placed one and use the buttons
  await page.tap(sel('proof', 'c')); await page.tap(sel('proof', 'a'));
  let s = await snap(page, 'proof');
  assert.deepEqual(s.used, [[['c', 'a']]], label + ': tapping appends');
  assert.deepEqual(s, dragged, label + ': the answer after taps equals the answer after drags');
  assert.equal(await page.locator('#proof .ctm-parsons-hint').isVisible(), false, label + ': the hint is gone');
  assert.match(await live(page, 'proof'), /^Step a|^A? ?.*added to/);
  await page.tap(sel('proof', 'a', '.ctm-parsons-used'));
  assert.equal(await page.locator('#proof [data-selected="true"]').count(), 1, label + ': selected');
  assert.ok(await page.locator('#proof .ctm-parsons-tools').isVisible());
  const marked = await page.locator('#proof [data-selected="true"]').evaluate(n => { const s = getComputedStyle(n), a = getComputedStyle(n, '::after'); return {outline: parseFloat(s.outlineWidth), style: s.outlineStyle, mark: a.content}; });
  assert.ok(marked.outline >= 3 && marked.style !== 'none' && /✓/.test(marked.mark), label + ': the selection is not colour only ' + JSON.stringify(marked));
  const tools = await page.locator('#proof .ctm-parsons-tool').evaluateAll(list => list.map(n => n.getBoundingClientRect().height));
  assert.ok(tools.length === 3 && tools.every(h => h >= 43.5), label + ': buttons at least 44px ' + tools);
  await page.tap('#proof .ctm-parsons-tool[data-tool="up"]');
  assert.deepEqual((await snap(page, 'proof')).used, [[['a', 'c']]], label + ': up');
  await page.tap('#proof .ctm-parsons-tool[data-tool="down"]');
  assert.deepEqual((await snap(page, 'proof')).used, [[['c', 'a']]], label + ': down');
  await page.tap('#proof .ctm-parsons-tool[data-tool="back"]');
  s = await snap(page, 'proof');
  assert.deepEqual(s.used, [[['c']]]); assert.ok(s.available.includes('a'), label + ': return');
  assert.deepEqual(await kinds(page, 'proof'), ['tap', 'tap', 'tap', 'tap', 'tap'], label + ': one change for each tap');

  // grouping: select, then the column's button; a placed item moves by selecting it and tapping the other column
  await page.tap(sel('group', 'a')); await page.tap(sel('group', 'c'));
  assert.equal(await page.locator('#group .ctm-parsons-place').first().isVisible(), true, label + ': the places show while an item is selected');
  const place = i => page.locator('#group .ctm-parsons-place').nth(i);
  const placeBox = await place(1).boundingBox(); assert.ok(placeBox.height >= 43.5 && placeBox.width > 200, label + ': a big place button');
  await place(1).tap();
  assert.deepEqual((await snap(page, 'group')).used, [[[]], [['c']]]);
  await page.tap(sel('group', 'a')); await place(0).tap();
  await page.tap(sel('group', 'c', '.ctm-parsons-used')); await place(0).tap();
  assert.deepEqual((await snap(page, 'group')).used, [[['a', 'c']], [[]]], label + ': grouping by taps');
  assert.equal(await page.locator('#group .ctm-parsons-place').first().isVisible(), false, label + ': the places hide again');

  // matching: select, then an empty cell; the occupied cell refuses
  await page.tap(sel('grid', 'f1')); await page.locator('#grid .ctm-parsons-cell[data-col="0"][data-row="0"]').tap();
  // an occupied cell takes no second item: a tap on its item selects that item (the finger's tap lands on the item even at the cell's edge),
  // a click on the cell itself says that the place is taken
  await page.tap(sel('grid', 'd1')); await page.locator('#grid .ctm-parsons-cell[data-col="0"][data-row="0"]').tap();
  assert.deepEqual((await snap(page, 'grid')).used, [[['f1'], []], [[], []]], label + ': nothing changed');
  assert.equal(await page.locator('#grid [data-selected="true"]').getAttribute('data-key'), 'f1', label + ': the tapped item is selected');
  await page.tap(sel('grid', 'd1'));
  await page.evaluate(() => document.querySelector('#grid .ctm-parsons-cell[data-col="0"][data-row="0"]').click());
  assert.match(await live(page, 'grid'), /^That place is taken\./, label + ': occupied cell refuses');
  await page.locator('#grid .ctm-parsons-cell[data-col="1"][data-row="0"]').tap();
  assert.deepEqual((await snap(page, 'grid')).used, [[['f1'], []], [['d1'], []]], label + ': matching by taps');

  // clone: every tap adds a copy
  const stock = key => sel('clone', key, '.ctm-parsons-available');
  await page.tap(stock('a')); await page.tap(stock('a')); await page.tap(stock('n'));
  s = await snap(page, 'clone');
  assert.deepEqual(s.used, [[['a', 'a', 'n']]]); assert.deepEqual(s.available, ['b', 'a', 'n']);

  // locked: refuses
  await page.tap(sel('locked', 'a'));
  assert.deepEqual((await snap(page, 'locked')).used, [[[]]], label + ': a locked answer refuses taps');
  assert.equal(await page.locator('#locked [data-selected]').count(), 0);
  assert.match(await live(page, 'locked'), /locked/);
  await page.evaluate(() => window.editors.locked.setReadonly(false)); await page.evaluate(() => window.editors.locked.setReadonly(true));
}

async function phoneSuite(name, browser, origin, device) {
  // the answer the pointer makes with the same moves, for the comparison (a wide screen, a mouse)
  const wide = await browser.newContext({viewport: {width: 1280, height: 1000}});
  const wp = await wide.newPage(); await wp.goto(origin + '/phone'); await wp.waitForSelector('#proof .ctm-parsons-item');
  await drag(wp, wp.locator(sel('proof', 'c')), wp.locator('#proof .ctm-parsons-used'));
  await drag(wp, wp.locator(sel('proof', 'a')), wp.locator('#proof .ctm-parsons-used'));
  const dragged = await snap(wp, 'proof');
  assert.deepEqual(dragged.used, [[['c', 'a']]], name + ': the reference drag');
  await wide.close();

  for (const width of WIDTHS) {
    const label = `${name} ${device} ${width}px`;
    const context = await phoneContext(name, browser, device, width);
    const page = await context.newPage(), seen = watch(page, origin);
    await page.goto(origin + '/phone'); await page.waitForSelector('#proof .ctm-parsons-item');
    await layoutChecks(page, label);
    await tapFlows(page, label, dragged);
    assert.deepEqual(seen.outside, [], label + ': no request outside the page server');
    assert.deepEqual(seen.problems, [], label + ': no console error');
    await context.close();
  }

  // a drag by touch still works, and is no tap (Chromium: real touch events)
  if (name === 'chromium') {
    const context = await phoneContext(name, browser, device, 360);
    const page = await context.newPage(); await page.goto(origin + '/phone'); await page.waitForSelector('#group .ctm-parsons-item');
    await page.evaluate(() => window.scrollTo(0, document.getElementById('group').getBoundingClientRect().top + window.scrollY - 8)); // both ends in view
    const client = await context.newCDPSession(page);
    const from = await center(page.locator(sel('group', 'b'))), to = await center(page.locator('#group .ctm-parsons-used >> nth=1'));
    const touch = (type, point) => client.send('Input.dispatchTouchEvent', {type, touchPoints: point ? [{x: point.x, y: point.y, id: 1}] : []});
    await touch('touchStart', from); await page.waitForTimeout(250);
    for (let i = 1; i <= 12; i++) { await touch('touchMove', {x: from.x + (to.x - from.x) * i / 12, y: from.y + (to.y - from.y) * i / 12}); await page.waitForTimeout(15); }
    await touch('touchEnd'); await page.waitForTimeout(500);
    assert.deepEqual((await snap(page, 'group')).used, [[[]], [['b']]], `${device}: touch drag moves the item`);
    assert.equal(await page.locator('[data-selected]').count(), 0, 'a drag selects nothing');
    assert.deepEqual(await kinds(page, 'group'), ['drag'], 'and is one drag change');
    // a quick tap is no drag; scrolling over an item starts neither
    await page.tap(sel('group', 'a'));
    assert.equal(await page.locator('#group [data-selected="true"]').count(), 1);
    assert.deepEqual(await kinds(page, 'group'), ['drag'], 'a tap changes nothing by itself');
    await context.close();
  }
}

// A wide screen with a mouse: the wide layout, the layout button with its label, the help, no tap, and the pointer drag.
async function wideSuite(name, browser, origin) {
  const context = await browser.newContext({viewport: {width: 1280, height: 900}});
  const page = await context.newPage(), seen = watch(page, origin);
  await page.goto(origin + '/phone'); await page.waitForSelector('#proof .ctm-parsons-item');
  for (const id of ['proof', 'group', 'grid']) {
    const wrap = page.locator('#' + id + ' .ctm-parsons');
    assert.equal(await wrap.getAttribute('data-narrow'), 'false', name + ' wide ' + id); assert.equal(await wrap.getAttribute('data-tap'), 'false');
    const flip = wrap.locator('.ctm-parsons-flip');
    assert.ok(await flip.isVisible(), 'the layout button shows on a wide screen');
    assert.match(await flip.textContent(), /Switch layout/); assert.match(await flip.getAttribute('title'), /vertical and horizontal/);
    assert.ok(await wrap.locator('.ctm-parsons-help').isVisible(), 'the keyboard help shows with a mouse');
    const x = await wrap.evaluate(w => w.scrollWidth <= w.clientWidth); assert.ok(x, id + ': no sideways scroll');
  }
  // side by side: the answer left of the available items
  const sides = await page.evaluate(() => ({u: document.querySelector('#proof .ctm-parsons-used').getBoundingClientRect(), a: document.querySelector('#proof .ctm-parsons-available').getBoundingClientRect()}));
  assert.ok(sides.a.left >= sides.u.right - 1, name + ': wide layout is side by side');
  // a click does not place with a mouse; a drag does
  await page.click(sel('proof', 'a'));
  assert.deepEqual((await snap(page, 'proof')).used, [[[]]], 'a click places nothing with a mouse');
  assert.equal(await page.locator('[data-selected]').count(), 0);
  await drag(page, page.locator(sel('proof', 'a')), page.locator('#proof .ctm-parsons-used'));
  assert.deepEqual((await snap(page, 'proof')).used, [[['a']]], name + ': drag on a wide screen');
  assert.deepEqual(await kinds(page, 'proof'), ['drag']);
  await drag(page, page.locator(sel('group', 'c')), page.locator('#group .ctm-parsons-used >> nth=0'));
  assert.deepEqual((await snap(page, 'group')).used, [[['c']], [[]]]);
  // the layout button turns the lists (the arrow keys follow it, see above)
  await page.locator('#group .ctm-parsons-flip').click();
  assert.equal(await page.locator('#group .ctm-parsons').getAttribute('data-orientation'), 'row');
  // the widget's own width, not the window's: a narrow column on a wide screen is narrow, and wide again when freed
  await page.evaluate(() => { document.getElementById('proof').style.width = '300px'; });
  await page.waitForFunction(() => document.querySelector('#proof .ctm-parsons').dataset.narrow === 'true');
  assert.equal(await page.locator('#proof .ctm-parsons-flip').evaluate(n => getComputedStyle(n).display), 'none');
  assert.ok(await page.locator('#proof .ctm-parsons').evaluate(w => w.scrollWidth <= w.clientWidth), 'no sideways scroll in a 300px column');
  assert.equal(await page.locator('#group .ctm-parsons').getAttribute('data-narrow'), 'false', 'the other widgets stay wide');
  await page.evaluate(() => { document.getElementById('proof').style.width = ''; });
  await page.waitForFunction(() => document.querySelector('#proof .ctm-parsons').dataset.narrow === 'false');
  assert.deepEqual(seen.outside, []); assert.deepEqual(seen.problems, [], name + ': no console error on the wide screen');
  await context.close();
}

for (const name of browsers) {
  const {server, origin} = await serve();
  const options = {};
  if (name === 'chromium' && process.env.CHROMIUM_PATH) options.executablePath = process.env.CHROMIUM_PATH;
  const browser = await playwright[name].launch(options);
  try {
    const context = await browser.newContext({viewport: {width: 900, height: 1100}, hasTouch: name === 'chromium'});
    const page = await context.newPage();
    const problems = [], outside = [];
    page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
    page.on('pageerror', error => problems.push(String(error)));
    page.on('request', request => { if (!request.url().startsWith(origin)) outside.push(request.url()); });
    await page.goto(origin + '/');
    await page.waitForSelector('#proof .ctm-parsons-item');

    // a proof given with its mode and one column is STACK's one ordered list: its header, and the list is named by it
    assert.equal(await page.locator('#proof .ctm-parsons-head').first().textContent(), 'Bygg løsningen din her:');
    assert.equal(await page.locator('#proof .ctm-parsons-used').getAttribute('aria-label'), 'Bygg løsningen din her:');
    assert.equal(await page.locator('#proof .ctm-parsons').getAttribute('data-mode'), 'proof');

    // pointer: drag two items into the proof list, then reorder them
    const proofList = page.locator('#proof .ctm-parsons-used');
    await drag(page, page.locator('#proof [data-key="a"]'), proofList);
    await drag(page, page.locator('#proof .ctm-parsons-available [data-key="b"]'), page.locator('#proof .ctm-parsons-used [data-key="a"]'));
    let state = await used(page, 'proof');
    assert.equal(state[0][0].length, 2, name + ': two items in the answer after dragging: ' + JSON.stringify(state));
    assert.deepEqual([...state[0][0]].sort(), ['a', 'b']);
    const json = await page.evaluate(() => window.editors.proof.read().json);
    assert.match(json, /^\[\[\{"used":\[\[\[("[ab]"),("[ab]")\]\]\],"available":\["c","d"\]\},[0-9]+\]\]$/, name + ': STACK\'s JSON ' + json);

    // pointer: a grid cell takes one item only
    const cell = (c, r) => page.locator(`#grid .ctm-parsons-cell[data-col="${c}"][data-row="${r}"]`);
    await drag(page, page.locator('#grid .ctm-parsons-available [data-key="a"]'), cell(0, 0));
    await drag(page, page.locator('#grid .ctm-parsons-available [data-key="b"]'), cell(0, 0));
    state = await used(page, 'grid');
    assert.deepEqual(state[0][0], ['a'], name + ': the occupied cell keeps its item: ' + JSON.stringify(state));
    assert.ok(state.every(column => column.every(list => list.length <= 1)), name + ': one item a cell: ' + JSON.stringify(state));
    await drag(page, page.locator('#grid .ctm-parsons-item[data-key="b"]'), cell(1, 1));
    assert.deepEqual((await used(page, 'grid'))[1][1], ['b']);

    // the keyboard, with a visible focus ring and an announcement
    const c = page.locator('#group .ctm-parsons-available [data-key="c"]');
    await page.locator('#group .ctm-parsons-flip').focus(); await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => { const n = document.activeElement; const s = getComputedStyle(n);
      return {item: n.classList.contains('ctm-parsons-item'), visible: n.matches(':focus-visible'), style: s.outlineStyle, width: parseFloat(s.outlineWidth)}; });
    assert.ok(ring.item && ring.visible && ring.style !== 'none' && ring.width >= 2, name + ': the focus ring is visible ' + JSON.stringify(ring));
    await c.focus();
    await page.keyboard.press('Space'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Space');
    state = await used(page, 'group');
    assert.deepEqual(state[0][0], ['c'], name + ': keyboard move to the first column: ' + JSON.stringify(state));
    assert.match(await page.locator('#group .ctm-parsons-live').textContent(), /^Slapp Steg c, plass 1 av 1 i Partall\./);
    await page.keyboard.press('Space'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Escape');
    assert.deepEqual((await used(page, 'group'))[0][0], ['c']);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.key), 'c', 'focus stays on the item');
    await page.keyboard.press('Tab');
    assert.notEqual(await page.evaluate(() => document.activeElement.className.includes('ctm-parsons-item') && document.activeElement.closest('#group') !== null), true, 'Tab leaves the widget');

    // touch (Chromium): a long press and a drag with real touch events
    if (name === 'chromium') {
      const client = await context.newCDPSession(page);
      const from = await center(page.locator('#proof .ctm-parsons-available [data-key="c"]')), to = await center(page.locator('#proof .ctm-parsons-used'));
      const touch = (type, point) => client.send('Input.dispatchTouchEvent', {type, touchPoints: point ? [{x: point.x, y: point.y, id: 1}] : []});
      await touch('touchStart', from); await page.waitForTimeout(250);
      for (let i = 1; i <= 10; i++) { await touch('touchMove', {x: from.x + (to.x - from.x) * i / 10, y: from.y + (to.y - from.y) * i / 10}); await page.waitForTimeout(15); }
      await touch('touchEnd'); await page.waitForTimeout(100);
      assert.ok((await used(page, 'proof'))[0][0].includes('c'), 'touch drag moves the item: ' + JSON.stringify(await used(page, 'proof')));
    }

    // the page does not scroll sideways at phone width
    await page.setViewportSize({width: 360, height: 800});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), name + ': no horizontal page scroll');
    assert.deepEqual(outside, [], name + ': no request outside the page server');
    assert.deepEqual(problems, [], name + ': no console error');
    for (const device of PHONES[name] || []) await phoneSuite(name, browser, origin, device);
    await wideSuite(name, browser, origin);
    console.log(name + ': ok');
  } finally { await browser.close(); server.close(); }
}
