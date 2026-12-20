// The shared drag-and-drop input in real browsers: a pointer drag (Sortable's own drag), the keyboard, touch (Chromium: real touch
// events through the DevTools protocol), the visible focus ring, the live announcements, and no request outside the page's server.
// On phones (Playwright's Pixel 7 and iPhone 13 at 320, 360 and 400 px) the narrow layout without sideways scroll, the tap flows and
// the hidden keyboard help; at 1280 px the wide layout, the layout button and the pointer drag; and the plain page after an AMD
// loader such as Monaco's.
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
const phoneContext = (name, browser, device, width, extra = {}) => {
  const descriptor = {...playwright.devices[device]}; delete descriptor.defaultBrowserType;
  if (name === 'firefox') delete descriptor.isMobile; // not supported there
  return browser.newContext({...descriptor, viewport: {width, height: extra.height || 800}, ...(extra.colorScheme ? {colorScheme: extra.colorScheme} : {})});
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
  const fit = await page.locator('#proof .ctm-parsons').evaluate(w => { const box = w.getBoundingClientRect(), list = Array.from(w.querySelectorAll('.ctm-parsons-tool'));
    return {outside: list.filter(n => { const r = n.getBoundingClientRect(); return r.left < box.left - 1 || r.right > box.right + 1; }).length,
      rows: new Set(list.map(n => Math.round(n.getBoundingClientRect().top))).size}; });
  assert.deepEqual(fit, {outside: 0, rows: 1}, label + ': the buttons fit, in one row');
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
  assert.deepEqual(await page.locator('#group .ctm-parsons-place').evaluateAll(l => l.map(n => n.disabled)), [false, false], label + ': and can be used');
  const place = i => page.locator('#group .ctm-parsons-place').nth(i);
  const placeBox = await place(1).boundingBox(); assert.ok(placeBox.height >= 43.5 && placeBox.width > 200, label + ': a big place button');
  await place(1).tap();
  assert.deepEqual((await snap(page, 'group')).used, [[[]], [['c']]]);
  await page.tap(sel('group', 'a')); await place(0).tap();
  await page.tap(sel('group', 'c', '.ctm-parsons-used')); await place(0).tap();
  assert.deepEqual((await snap(page, 'group')).used, [[['a', 'c']], [[]]], label + ': grouping by taps');
  assert.deepEqual(await page.locator('#group .ctm-parsons-place').evaluateAll(l => l.map(n => n.disabled)), [true, true], label + ': the places stay, disabled, when nothing is selected');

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

// ------------------------------------------------------------------------------------------------ regressions
// A real touch, as the DevTools protocol makes it: down, up, from the coordinates measured before (as a finger does).
const cdpTap = async (context, page, point, hold = 40) => {
  const client = await context.newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x: point.x, y: point.y, id: 1}]}); await page.waitForTimeout(hold);
  await client.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []}); await page.waitForTimeout(250);
};
// a laptop with a touch screen: the primary pointer is a fine one
const FINE = () => { const m = window.matchMedia.bind(window); window.matchMedia = q => /pointer:\s*coarse/.test(q) ? Object.assign(m('(min-width: 999999px)'), {}) : m(q); };
const luminance = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };

async function reviewSuite(name, browser, origin, device) {
  if (name === 'chromium') {
    // A tap places the item that was tapped, whatever the screen did between the finger going down and the click:
    // (a) a phone after the keyboard was used (the help is shown), (b) a touch laptop's first touch, at a wide and at a phone-wide window
    const cases = [
      ['phone after Tab', () => phoneContext(name, browser, device, 360), async page => { await page.keyboard.press('Tab'); await page.waitForTimeout(80); }, true],
      ['touch laptop 1280, fine pointer', () => browser.newContext({viewport: {width: 1280, height: 800}, hasTouch: true}), async () => {}, false],
      ['touch laptop 360 window, fine pointer', () => browser.newContext({viewport: {width: 360, height: 800}, hasTouch: true}), async () => {}, false]];
    for (const [label, makeContext, before, coarse] of cases) {
      const context = await makeContext(), page = await context.newPage();
      if (!coarse) await page.addInitScript(FINE);
      await page.goto(origin + '/phone'); await page.waitForSelector('#proof .ctm-parsons-item');
      await before(page);
      const help = await page.locator('#proof .ctm-parsons-help').evaluate(n => n.getBoundingClientRect().height);
      if (label !== 'phone after Tab') assert.ok(help > 5, name + ' ' + label + ': the help shows before the first touch ' + help); else assert.ok(help > 5, 'the keyboard brought the help up ' + help);
      const target = page.locator(sel('proof', 'b', '.ctm-parsons-available'));
      await target.scrollIntoViewIfNeeded(); const box = await target.boundingBox(), point = {x: box.x + box.width / 2, y: box.y + box.height - 5}; // a finger anywhere on the item: its lower part is the first to be lost to a shift
      await cdpTap(context, page, point);
      assert.deepEqual((await snap(page, 'proof')).used, [[['b']]], name + ' ' + label + ': the tapped item is the one placed');
      assert.equal(await page.locator('#proof .ctm-parsons').getAttribute('data-tap'), 'true', label + ': tap is on after the touch');
      await context.close();
    }
    // a mouse on a touch laptop, after a touch: the page does not move between the button going down and up, and a click places nothing
    {
      const context = await browser.newContext({viewport: {width: 1280, height: 800}, hasTouch: true}), page = await context.newPage();
      await page.addInitScript(FINE); await page.goto(origin + '/phone'); await page.waitForSelector('#proof .ctm-parsons-item');
      await cdpTap(context, page, await center(page.locator(sel('proof', 'a', '.ctm-parsons-available'))));
      assert.deepEqual((await snap(page, 'proof')).used, [[['a']]]);
      const target = page.locator(sel('proof', 'c', '.ctm-parsons-available')), before = await target.boundingBox(), p = await center(target);
      await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.waitForTimeout(150);
      const during = await target.boundingBox();
      assert.deepEqual(during, before, name + ': nothing moved while the mouse button was down');
      await page.mouse.up(); await page.waitForTimeout(100);
      assert.deepEqual((await snap(page, 'proof')).used, [[['a']]], 'a mouse click places nothing');
      assert.equal(await page.locator('#proof .ctm-parsons').getAttribute('data-tap'), 'false', 'the view is the mouse\'s again');
      assert.ok(await page.locator('#proof .ctm-parsons-help').evaluate(n => n.getBoundingClientRect().height) > 5);
      await context.close();
    }
    // M1: selecting moves nothing (the column buttons are there already); a drag begun while an item is selected lands where it is dropped
    {
      const context = await phoneContext(name, browser, device, 360, {height: 1100}), page = await context.newPage();
      await page.goto(origin + '/phone'); await page.waitForSelector('#group .ctm-parsons-item');
      const itemTop = async key => (await page.locator(sel('group', key)).boundingBox()).y;
      const y0 = await itemTop('b'); await page.tap(sel('group', 'b')); await page.waitForTimeout(80);
      assert.ok(Math.abs((await itemTop('b')) - y0) <= 1, name + ': selecting moved the item by ' + ((await itemTop('b')) - y0) + 'px');
      await page.tap(sel('group', 'b')); // let go
      await page.tap(sel('group', 'a')); await page.waitForTimeout(80);
      await page.evaluate(() => window.scrollTo(0, document.getElementById('group').getBoundingClientRect().top + window.scrollY - 8));
      const client = await context.newCDPSession(page);
      const from = await center(page.locator(sel('group', 'c'))), to = await center(page.locator('#group .ctm-parsons-used >> nth=1'));
      const touch = (type, point) => client.send('Input.dispatchTouchEvent', {type, touchPoints: point ? [{x: point.x, y: point.y, id: 1}] : []});
      await touch('touchStart', from); await page.waitForTimeout(250);
      for (let i = 1; i <= 15; i++) { await touch('touchMove', {x: from.x + (to.x - from.x) * i / 15, y: from.y + (to.y - from.y) * i / 15}); await page.waitForTimeout(25); }
      await page.waitForTimeout(100); await touch('touchEnd'); await page.waitForTimeout(500);
      const s = await snap(page, 'group');
      assert.deepEqual(s.used, [[[]], [['c']]], name + ': a drag with another item selected lands in the column it was dropped on ' + JSON.stringify(s));
      assert.equal(await page.locator('#group [data-selected]').count(), 0, 'and the selection ends with the drag');
      await context.close();
    }
  }

  // L4: a matching, stacked, reads row by row: the row's name, each cell under its column's name, the available items last; and the keys follow
  {
    const context = await phoneContext(name, browser, device, 360), page = await context.newPage();
    await page.goto(origin + '/phone'); await page.waitForSelector('#grid .ctm-parsons-item');
    const order = await page.evaluate(() => {
      const w = document.querySelector('#grid .ctm-parsons'), at = n => { const r = n.getBoundingClientRect(); return {top: Math.round(r.top), left: Math.round(r.left), width: Math.round(r.width), shown: r.width > 0 && getComputedStyle(n).display !== 'none'}; };
      const parts = [];
      w.querySelectorAll('.ctm-parsons-rowcap, .ctm-parsons-colcap, .ctm-parsons-cell, .ctm-parsons-available, .ctm-parsons-head').forEach(n => {
        const kind = n.matches('.ctm-parsons-rowcap') ? 'row ' + n.textContent : n.matches('.ctm-parsons-colcap') ? 'col ' + n.textContent
          : n.matches('.ctm-parsons-cell') ? 'cell ' + n.dataset.col + n.dataset.row : n.matches('.ctm-parsons-available') ? 'pool' : n.dataset.role === 'available' ? 'pool header' : null;
        if (kind) parts.push({kind, ...at(n)});
      });
      return {parts, hidden: Array.from(w.querySelectorAll('.ctm-parsons-head[data-role="header"], .ctm-parsons-head[data-role="index"]')).map(n => at(n).shown)};
    });
    {
      const kinds = order.parts.sort((a, b) => a.top - b.top).map(x => x.kind);
      assert.deepEqual(kinds, ['row Row 1', 'col Function', 'cell 00', 'col Derivative', 'cell 10', 'row Row 2', 'col Function', 'cell 01', 'col Derivative', 'cell 11', 'pool header', 'pool'], name + ': row by row ' + JSON.stringify(kinds));
      assert.ok(order.parts.every(x => x.shown && x.left < 40 && x.width > 250), name + ': each part at full width ' + JSON.stringify(order.parts));
      assert.ok(order.hidden.every(shown => !shown), name + ': the column and corner headers give way to the captions');
    }
    // the cells are still named by their column and row
    const names = await page.locator('#grid .ctm-parsons-cell').evaluateAll(list => list.map(n => n.getAttribute('aria-label')));
    assert.deepEqual(names, ['Function, Row 1', 'Function, Row 2', 'Derivative, Row 1', 'Derivative, Row 2'], name + ': the cells are named by column and row');
    // keys: put f1 in the first cell, pick it up, Down: the next place shown (the next column of the same row)
    await page.tap(sel('grid', 'f1')); await page.locator('#grid .ctm-parsons-cell[data-col="0"][data-row="0"]').tap();
    await page.locator(sel('grid', 'f1')).focus(); await page.keyboard.press('Space'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space');
    assert.deepEqual((await snap(page, 'grid')).used, [[[], []], [['f1'], []]], name + ': Down goes to the place shown below');
    // the buttons do the same, from there
    await page.tap(sel('grid', 'f1', '.ctm-parsons-cell')); await page.tap('#grid .ctm-parsons-tool[data-tool="down"]');
    assert.deepEqual((await snap(page, 'grid')).used, [[[], ['f1']], [[], []]], name + ': the button goes to the next place shown');
    await context.close();
  }

  // M2: the new controls read (4.5:1) on a light and on a dark page, in a light and in a dark system
  for (const scheme of ['light', 'dark']) for (const page_ of ['light', 'dark']) {
    const context = await phoneContext(name, browser, device, 360, {colorScheme: scheme}), page = await context.newPage();
    await page.goto(origin + '/phone' + (page_ === 'dark' ? '?page=dark' : '')); await page.waitForSelector('#group .ctm-parsons-item');
    await page.tap(sel('group', 'a')); await page.tap(sel('proof', 'a', '.ctm-parsons-available')); await page.tap(sel('proof', 'a', '.ctm-parsons-used'));
    await page.tap(sel('grid', 'f1')); // places, tools, selected mark, hints, captions are all on the page now
    const ratios = await page.evaluate(luminanceSource => {
      const lum = eval('(' + luminanceSource + ')');
      const parse = c => { const m = /rgba?\(([^)]+)\)/.exec(c); const [r, g, b, a = 1] = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return {r, g, b, a}; };
      const over = (top, under) => ({r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1});
      const canvas = () => { const html = parse(getComputedStyle(document.documentElement).backgroundColor), body = parse(getComputedStyle(document.body).backgroundColor);
        return over(body, over(html, {r: 255, g: 255, b: 255, a: 1})); };
      const background = node => { const chain = []; for (let n = node; n && n.nodeType === 1; n = n.parentElement) chain.push(n); let color = canvas();
        for (let i = chain.length - 1; i >= 0; i--) color = over(parse(getComputedStyle(chain[i]).backgroundColor), color); return color; };
      const opacity = node => { let o = 1; for (let n = node; n && n.nodeType === 1; n = n.parentElement) o *= Number(getComputedStyle(n).opacity); return o; };
      const ratio = (node, pseudo) => { const style = getComputedStyle(node, pseudo), bg = background(node), fg0 = parse(style.color);
        const fg = over({...fg0, a: fg0.a * opacity(node)}, bg); const a = lum([fg.r, fg.g, fg.b]), b = lum([bg.r, bg.g, bg.b]); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
      const out = {};
      const pick = (label, selector, pseudo) => document.querySelectorAll(selector).forEach((n, i) => { if (!n.disabled && n.getBoundingClientRect().width) out[label + i] = Math.round(ratio(n, pseudo) * 10) / 10; });
      pick('place', '.ctm-parsons-place'); pick('tool', '.ctm-parsons-tool'); pick('mark', '.ctm-parsons-selected', '::after'); pick('hint', '.ctm-parsons-hint');
      pick('rowcap', '.ctm-parsons-rowcap'); pick('colcap', '.ctm-parsons-colcap'); pick('item', '.ctm-parsons-item');
      return out;
    }, luminance.toString());
    const low = Object.entries(ratios).filter(([, r]) => r < 4.5);
    assert.ok(Object.keys(ratios).length >= 10, name + ' ' + scheme + ' system, ' + page_ + ' page: the controls were measured ' + JSON.stringify(ratios));
    assert.deepEqual(low, [], name + ' ' + scheme + ' system, ' + page_ + ' page: contrast below 4.5:1 ' + JSON.stringify(low));
    await context.close();
  }

  // N1: selecting a placed item adds one row of buttons, in every language and width (also in a 222px widget), and takes it away exactly
  for (const lang of ['en', 'de', 'nb', 'nn']) for (const width of [320, 360, 400, 222]) {
    const context = await phoneContext(name, browser, device, width === 222 ? 360 : width, {height: 900}), page = await context.newPage();
    await page.goto(origin + '/phone?lang=' + lang); await page.waitForSelector('#proof .ctm-parsons-item');
    if (width === 222) { await page.evaluate(() => { document.getElementById('proof').style.width = '222px'; }); await page.waitForFunction(() => document.querySelector('#proof .ctm-parsons').offsetWidth <= 222); await page.waitForTimeout(200); }
    const label = `${name} ${device} ${lang} ${width}px`;
    await page.tap(sel('proof', 'a', '.ctm-parsons-available')); await page.tap(sel('proof', 'c', '.ctm-parsons-available'));
    const top = key => page.locator(sel('proof', key, '.ctm-parsons-available')).evaluate(n => n.getBoundingClientRect().top);
    const li = page.locator(sel('proof', 'a', '.ctm-parsons-used')), height = async () => (await li.boundingBox()).height;
    const t0 = await top('b'), h0 = await height();
    await li.tap({position: {x: 12, y: 10}}); await page.waitForTimeout(100);
    const t1 = await top('b'), h1 = await height();
    const tools = await page.locator('#proof .ctm-parsons-tool').evaluateAll(l => l.map(n => { const r = n.getBoundingClientRect(), i = n.closest('.ctm-parsons-item').getBoundingClientRect();
      return {top: Math.round(r.top), h: r.height, inside: r.left >= i.left - 1 && r.right <= i.right + 1, name: (n.querySelector('.ctm-parsons-tool-text').textContent || '').trim()}; }));
    assert.equal(new Set(tools.map(t => t.top)).size, 1, label + ': the three buttons are in one row ' + JSON.stringify(tools));
    assert.ok(tools.every(t => t.h >= 43.5 && t.inside && t.name.length > 1), label + ': touch targets, inside the item, with a name ' + JSON.stringify(tools));
    assert.ok(h1 - h0 <= 56, label + ': the item grew by one row of buttons, not more: ' + h0 + ' to ' + h1);
    assert.ok(Math.abs((t1 - t0) - (h1 - h0)) <= 1, label + ': what is below moved by that and no more: ' + (t1 - t0) + ' vs ' + (h1 - h0));
    await li.tap({position: {x: 12, y: 10}}); await page.waitForTimeout(100);
    assert.ok(Math.abs((await top('b')) - t0) <= 1 && Math.abs((await height()) - h0) <= 1, label + ': and everything is back when it is let go');
    await context.close();
  }

  // L6 and the NIT: the clone's bin is a touch target; the selected item is named by its own text
  {
    const context = await phoneContext(name, browser, device, 360), page = await context.newPage();
    await page.goto(origin + '/phone'); await page.waitForSelector('#clone .ctm-parsons-item');
    const bin = await page.locator('#clone .ctm-parsons-bin').boundingBox();
    assert.ok(bin.height >= 43.5 && bin.width >= 43.5, name + ': the bin is at least 44px ' + JSON.stringify(bin));
    await page.tap(sel('proof', 'a', '.ctm-parsons-available')); await page.tap(sel('proof', 'a', '.ctm-parsons-used'));
    const li = page.locator('#proof .ctm-parsons-used .ctm-parsons-item');
    assert.equal(await li.getAttribute('aria-current'), 'true');
    if (name !== 'webkit') assert.match(await li.ariaSnapshot(), /^- listitem "Assume n is even\.":/, name + ': the item\'s name is its text, not its buttons');
    await context.close();
  }
}

// A page with an AMD loader before Sortable.js (Monaco's vs/loader.js, on every page with a Python editor): Sortable still sets
// window.Sortable instead of registering with the loader, the widget mounts and a pointer drag works.
async function amdSuite(name, browser, origin) {
  const context = await browser.newContext({viewport: {width: 900, height: 1100}});
  const page = await context.newPage(), seen = watch(page, origin);
  await page.goto(origin + '/amd'); // waits for the load event: every classic script has run
  const loaded = await page.evaluate(() => ({loader: typeof define === 'function' && !!define.amd, calls: window.amdCalls, sortable: typeof window.Sortable}));
  assert.deepEqual(loaded, {loader: true, calls: 0, sortable: 'function'}, name + ': Sortable.js next to an AMD loader ' + JSON.stringify(loaded));
  await page.waitForSelector('#proof .ctm-parsons-item');
  await drag(page, page.locator('#proof [data-key="a"]'), page.locator('#proof .ctm-parsons-used'));
  assert.deepEqual((await used(page, 'proof'))[0][0], ['a'], name + ': a pointer drag next to an AMD loader');
  assert.deepEqual(seen.outside, []); assert.deepEqual(seen.problems, [], name + ': no console error next to an AMD loader');
  await context.close();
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
    await page.waitForTimeout(200);   // the widget changes to the narrow layout one frame after the resize (the box no longer scrolls sideways meanwhile)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), name + ': no horizontal page scroll');
    assert.deepEqual(outside, [], name + ': no request outside the page server');
    assert.deepEqual(problems, [], name + ': no console error');
    for (const device of PHONES[name] || []) { await phoneSuite(name, browser, origin, device); await reviewSuite(name, browser, origin, device); }
    await wideSuite(name, browser, origin);
    await amdSuite(name, browser, origin);
    console.log(name + ': ok');
  } finally { await browser.close(); server.close(); }
}
