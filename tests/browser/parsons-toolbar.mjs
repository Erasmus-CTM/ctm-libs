// The layout button and the keyboard help at the top of the drag-and-drop input stay fully visible (tests/browser/parsons-fixture.mjs, MOBILE page
// at 1280 px, items typeset by KaTeX when it is installed): a box that scrolled itself (overflow:auto) showed only a sliver of the button once the
// items were typeset and taller and an item was moved. The box now grows with its content; only an author's fixed height makes it scroll, and then
// the toolbar sticks to its top.
//
//   node tests/browser/parsons-toolbar.mjs      (CHROMIUM_PATH selects a local Chromium)
import assert from 'node:assert/strict';
import playwright from 'playwright';
import {serve, hasKatex} from './parsons-fixture.mjs';

const {server, origin} = await serve();
const browser = await playwright.chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {});
try {
  const page = await (await browser.newContext({viewport: {width: 1280, height: 900}})).newPage();
  await page.goto(origin + '/phone');
  if (hasKatex) assert.ok(await page.locator('#proof .katex').count() >= 2, 'formulas are typeset');
  // Fully visible: inside the widget's box, not covered, label showing, the box not scrolled.
  const probe = (id) => page.locator('#' + id + ' .ctm-parsons').evaluate(wrap => {
    const button = wrap.querySelector('.ctm-parsons-flip'), label = button.querySelector('.ctm-parsons-flip-text');
    button.scrollIntoView({block: 'center'});
    const box = button.getBoundingClientRect(), outer = wrap.getBoundingClientRect(), text = label.getBoundingClientRect();
    const hit = (x, y) => button.contains(document.elementFromPoint(x, y));
    return {overflowY: getComputedStyle(wrap).overflowY, scrollTop: wrap.scrollTop, inside: box.top >= outer.top && box.bottom <= outer.bottom && box.left >= outer.left,
      labelShown: text.width > 0 && label.textContent.trim() !== '' && text.top >= outer.top, uncovered: hit(box.left + 6, box.top + 6) && hit(box.right - 6, box.bottom - 6)};
  });
  const moves = {proof: ['a', 'b', 'c', 'd', 'e'], group: ['a', 'b', 'c', 'd'], grid: ['f1', 'f2', 'd1', 'd2'], clone: ['b', 'a', 'n']};
  for (const id of Object.keys(moves)) {
    const check = async step => {
      const result = await probe(id);
      assert.equal(result.overflowY, 'visible', id + ' ' + step + ': the box does not scroll itself');
      assert.deepEqual([result.scrollTop, result.inside, result.labelShown, result.uncovered], [0, true, true, true], id + ' ' + step + ': ' + JSON.stringify(result));
    };
    await check('at the start');
    for (const key of moves[id]) {
      const item = page.locator(`#${id} .ctm-parsons-item[data-key="${key}"]`).first();
      await item.focus(); await page.keyboard.press('Space'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Space');
      await check('after placing ' + key);
    }
    // the first placed item is moved to the bottom of its list with the keyboard
    const placed = page.locator(`#${id} .ctm-parsons-used .ctm-parsons-item, #${id} .ctm-parsons-column .ctm-parsons-item`).first();
    if (await placed.count()) { await placed.focus(); await page.keyboard.press('Space'); for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Space'); await check('after moving to the bottom'); }
  }
  // An author's fixed height: the box scrolls, the toolbar stays at its top.
  await page.evaluate(() => {
    const host = document.createElement('div'); host.id = 'sized'; document.body.prepend(host);
    window.editors.sized = ParsonsInput.create({labels: CTMLocales.table('parsons', 'en'), animation: 0}).mount(host, {name: 'sized', mode: 'proof', height: '160px',
      items: ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'].map(k => ({key: k, text: k}))});
  });
  for (const key of ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']) {
    const item = page.locator(`#sized .ctm-parsons-item[data-key="${key}"]`).first();
    await item.focus(); await page.keyboard.press('Space'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Space');
  }
  await page.locator('#sized .ctm-parsons').evaluate(wrap => { wrap.scrollTop = wrap.scrollHeight; });
  const sized = await page.locator('#sized .ctm-parsons').evaluate(wrap => {
    const button = wrap.querySelector('.ctm-parsons-flip').getBoundingClientRect(), outer = wrap.getBoundingClientRect();
    return {overflowY: getComputedStyle(wrap).overflowY, scrolled: wrap.scrollTop > 0, top: button.top - outer.top, bottom: outer.bottom - button.bottom};
  });
  assert.equal(sized.overflowY, 'auto'); assert.ok(sized.scrolled, 'the fixed box scrolls');
  assert.ok(sized.top >= 0 && sized.top < 12 && sized.bottom > 0, 'the toolbar stays at the top of the scrolled box: ' + JSON.stringify(sized));
  console.log('parsons toolbar: ok' + (hasKatex ? '' : ' (without KaTeX)'));
} finally { await browser.close(); server.close(); }
