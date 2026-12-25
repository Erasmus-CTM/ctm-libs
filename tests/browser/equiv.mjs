// The shared equivalence reasoning input in real browsers: typing and the keyboard, a new line from a copy, pasted lines, the check of each
// line, nothing that jumps while the learner types, and no request outside the page's server.
// On phones (Playwright's Pixel 7 and iPhone 13 at 320, 360 and 400 px): text of 16px or more, targets of 44px, no sideways scroll, the
// stacked buttons, the visible focus ring; at 1280 px the wide layout.
//
//   node tests/browser/equiv.mjs [chromium] [firefox] [webkit]   (default: chromium)
//
// Needs Playwright (.github/workflows/browser.yml); CHROMIUM_PATH selects a local Chromium. KaTeX (node_modules, `npm ci`) typesets the
// formulas; without it they are plain text.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import playwright from 'playwright';
import {serve, hasKatex} from './equiv-fixture.mjs';

const browsers = process.argv.slice(2).length ? process.argv.slice(2) : ['chromium'];
const PHONES = {chromium: ['Pixel 7', 'iPhone 13'], webkit: ['iPhone 13'], firefox: ['Pixel 7']};
const WIDTHS = [320, 360, 390, 400];

function watch(page, origin) {
  const seen = {problems: [], outside: []};
  page.on('console', message => { if (message.type() === 'error') seen.problems.push(message.text()); });
  page.on('pageerror', error => seen.problems.push(String(error)));
  page.on('request', request => { if (!request.url().startsWith(origin) && !request.url().startsWith('data:')) seen.outside.push(request.url()); });
  return seen;
}
const rows = page => page.locator('.ctm-equiv-input');
const values = page => rows(page).evaluateAll(list => list.map(i => i.value));
const settle = page => page.waitForFunction(() => !document.querySelector('.ctm-equiv').hasAttribute('aria-busy'));
const top = (page, selector) => page.locator(selector).evaluate(n => Math.round(n.getBoundingClientRect().top + window.scrollY));
async function context(name, browser, device, width, extra = {}) {
  const descriptor = {...playwright.devices[device]}; delete descriptor.defaultBrowserType;
  if (name === 'firefox') delete descriptor.isMobile;
  return browser.newContext({...descriptor, viewport: {width, height: extra.height || 800}, ...(extra.colorScheme ? {colorScheme: extra.colorScheme} : {})});
}

// What every size must hold: no sideways scroll, text of 16px or more, targets of 44px.
async function sizeChecks(page, label) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), label + ': no horizontal page scroll');
  const small = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('.ctm-equiv-input, .ctm-equiv-button').forEach(n => {
      const style = getComputedStyle(n), box = n.getBoundingClientRect();
      if (parseFloat(style.fontSize) < 16) bad.push(n.className + ' font ' + style.fontSize);
      if (box.height < 43.5 || box.width < 43.5) bad.push(n.className + ' size ' + Math.round(box.width) + 'x' + Math.round(box.height));
    });
    const wide = [];
    const wrap = document.querySelector('.ctm-equiv').getBoundingClientRect();
    document.querySelectorAll('.ctm-equiv *').forEach(n => {
      if (n.closest('.ctm-equiv-sr, .katex-mathml')) return;
      const r = n.getBoundingClientRect();
      if (r.width && (r.right > wrap.right + 1 || r.left < wrap.left - 1)) wide.push(n.className + ' ' + Math.round(r.right - wrap.right));
    });
    return {bad, wide};
  });
  assert.deepEqual(small.bad, [], label + ': sizes');
  // narrow: Copy and Remove are compact icon buttons on the row of the box (the words are their accessible names), not under it
  const row = await page.evaluate(() => {
    const line = document.querySelector('.ctm-equiv-line'), middle = n => { const r = n.getBoundingClientRect(); return r.top + r.height / 2; };
    const input = line.querySelector('.ctm-equiv-input'), copy = line.querySelector('.ctm-equiv-copy'), remove = line.querySelector('.ctm-equiv-remove');
    const text = copy.querySelector('.ctm-equiv-button-text').getBoundingClientRect();
    return {narrow: document.querySelector('.ctm-equiv').getBoundingClientRect().width <= 480, copy: Math.abs(middle(input) - middle(copy)), remove: Math.abs(middle(input) - middle(remove)),
      width: copy.getBoundingClientRect().width, textWidth: text.width, name: remove.getAttribute('aria-label'), box: input.getBoundingClientRect().width};
  });
  if (row.narrow) {
    assert.ok(row.copy < 3 && row.remove < 3, label + ': Copy and Remove are on the row of the box ' + JSON.stringify(row));
    assert.ok(row.width >= 43.5 && row.width < 60, label + ': a compact button of 44px, ' + row.width);
    assert.ok(row.textWidth <= 1.5, label + ': the word is not drawn');
    assert.ok(row.name && row.name.length > 3, label + ': the word is the accessible name');
    assert.ok(row.box >= 120, label + ': the box keeps its room, ' + row.box);
  }
  assert.deepEqual(small.wide, [], label + ': nothing wider than the widget');
}

async function suite(name, browser, origin, device, width) {
  const label = name + ' ' + device + ' ' + width;
  const ctx = await context(name, browser, device, width);
  const page = await ctx.newPage(), seen = watch(page, origin);
  await page.goto(origin + '/?delay=60');
  await page.waitForSelector('.ctm-equiv-input');
  await sizeChecks(page, label + ' start');
  assert.equal(await rows(page).first().getAttribute('autocapitalize'), 'off');
  // typing: the soft keyboard types into the box; Enter adds a line; the check follows
  await rows(page).first().click();
  await page.keyboard.press('End');
  await page.keyboard.type('+1', {delay: 5});
  await page.keyboard.press('Enter');
  await page.keyboard.type('x=2 or x=-2', {delay: 5});
  await settle(page);
  assert.deepEqual(await values(page), ['x^2=4+1', 'x=2 or x=-2'], label);
  assert.deepEqual(await page.locator('.ctm-equiv-row').evaluateAll(l => l.map(r => r.dataset.state)), ['valid', 'valid']);
  await sizeChecks(page, label + ' two lines');
  // a copy: the button, then edit the copy
  await page.locator('.ctm-equiv-copy').nth(1).click();
  assert.deepEqual(await values(page), ['x^2=4+1', 'x=2 or x=-2', 'x=2 or x=-2'], label);
  assert.equal(await page.evaluate(() => document.activeElement === document.querySelectorAll('.ctm-equiv-input')[2]), true, label + ': the copy has the focus');
  await page.keyboard.type(' bad', {delay: 5});
  await settle(page);
  assert.deepEqual(await page.locator('.ctm-equiv-row').evaluateAll(l => l.map(r => r.dataset.state)), ['valid', 'valid', 'invalid']);
  assert.match(await page.locator('.ctm-equiv-row').nth(2).locator('.ctm-equiv-message').textContent(), /Line 3 does not follow from/);
  await sizeChecks(page, label + ' invalid line');
  // the polite region says it once
  await page.waitForFunction(() => /Line 3 is not valid/.test(document.querySelector('.ctm-equiv-live').textContent));
  // pasted lines
  await rows(page).nth(2).fill('');
  await page.evaluate(() => {
    const box = document.querySelectorAll('.ctm-equiv-input')[2]; box.focus();
    const data = new DataTransfer(); data.setData('text', 'x=2\nx=-2\nx=2 or x=-2');
    box.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true}));
  });
  assert.deepEqual(await values(page), ['x^2=4+1', 'x=2 or x=-2', 'x=2', 'x=-2', 'x=2 or x=-2'], label);
  // removing
  await page.locator('.ctm-equiv-remove').nth(4).click();
  assert.equal((await values(page)).length, 4);
  await settle(page);
  // the focus ring
  await rows(page).first().focus(); await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => { const n = document.activeElement, s = getComputedStyle(n);
    return {visible: n.matches(':focus-visible'), style: s.outlineStyle, width: parseFloat(s.outlineWidth)}; });
  assert.ok(ring.style !== 'none' && ring.width >= 2, label + ': a visible focus ring ' + JSON.stringify(ring));
  assert.deepEqual(seen.outside, [], label + ': no request outside the page server');
  assert.deepEqual(seen.problems, [], label + ': no console error');
  await ctx.close();
}

// Nothing jumps while the learner types: the page below the answer stays where it is while the check of a line is re-made, also when the new
// check is shorter than the one before.
async function stability(name, browser, origin, device, width) {
  const label = name + ' stability ' + device + ' ' + width;
  const ctx = await context(name, browser, device, width);
  const page = await ctx.newPage();
  await page.goto(origin + '/?delay=250');
  await rows(page).first().click(); await page.keyboard.press('End'); await page.keyboard.type(' tall', {delay: 5});
  await page.waitForFunction(() => document.querySelector('.ctm-equiv-row').dataset.state === 'valid' && !document.querySelector('.ctm-equiv').hasAttribute('aria-busy'));
  const tall = await top(page, '#after');
  // shorten the line: while the host checks it (250 ms) and after, the button below stays at the height the tall check made
  await rows(page).first().fill('x^2=4');
  const during = await top(page, '#after');
  assert.equal(during, tall, label + ': the page below does not move while the line is checked again');
  await settle(page);
  assert.equal(await top(page, '#after'), tall, label + ': a shorter check keeps the room of the taller one');
  // typing quickly: the position never changes (sample while typing)
  const positions = new Set();
  await rows(page).first().click();
  for (const ch of ' +1+1+1') { await page.keyboard.type(ch); positions.add(await top(page, '#after')); }
  await settle(page);
  positions.add(await top(page, '#after'));
  assert.equal(positions.size, 1, label + ': ' + [...positions]);
  await ctx.close();
}

async function wide(name, browser, origin) {
  const ctx = await browser.newContext({viewport: {width: 1280, height: 900}});
  const page = await ctx.newPage(), seen = watch(page, origin);
  await page.goto(origin + '/?delay=40');
  await rows(page).first().click(); await page.keyboard.press('Enter'); await page.keyboard.type('x=2 or x=-2');
  await page.keyboard.press('Shift+Enter');
  assert.deepEqual(await values(page), ['x^2=4', 'x=2 or x=-2', 'x=2 or x=-2']);
  // the buttons sit beside the box on a wide screen
  const same = await page.evaluate(() => { const line = document.querySelector('.ctm-equiv-line'); const box = line.querySelector('.ctm-equiv-input').getBoundingClientRect(), b = line.querySelector('.ctm-equiv-copy').getBoundingClientRect();
    return Math.abs((box.top + box.height / 2) - (b.top + b.height / 2)) < 3; });
  assert.ok(same, 'the buttons are beside the box on a wide screen');
  await settle(page);
  await sizeChecks(page, name + ' wide');
  // a language: German labels
  await page.goto(origin + '/?lang=de');
  assert.equal(await rows(page).first().getAttribute('aria-label'), 'Zeile 1 von 1');
  assert.equal(await page.locator('.ctm-equiv-add').textContent(), 'Zeile hinzufügen');
  assert.deepEqual(seen.outside, []); assert.deepEqual(seen.problems, [], name + ': no console error on the wide screen');
  await ctx.close();
}

async function contrastChecks(browser, origin) {
  const page = await browser.newPage();
  try {
    await page.goto(origin + '/');
    await rows(page).first().waitFor();
    for (const theme of [
      {mode: 'light', system: 'dark', color: 'rgb(55, 58, 60)', background: 'rgb(255, 255, 255)'},
      {mode: 'dark', system: 'light', color: 'rgb(255, 255, 255)', background: 'rgb(34, 34, 34)'},
      {mode: '', system: 'light', color: 'rgb(255, 255, 255)', background: 'rgb(34, 34, 34)'},
    ]) {
      await page.emulateMedia({colorScheme: theme.system});
      await page.evaluate(({mode, color, background}) => {
        document.body.classList.toggle('quarto-dark', mode === 'dark');
        document.body.classList.toggle('quarto-light', mode === 'light');
        document.body.style.setProperty('--bs-body-color', color);
        document.body.style.setProperty('--bs-body-bg', background);
      }, theme);
      assert.deepEqual(await rows(page).first().evaluate(input => {
        const styles = getComputedStyle(input);
        return [styles.color, styles.backgroundColor];
      }), [theme.color, theme.background], 'the editor uses the page colours with either system colour scheme');
    }
    await page.addStyleTag({content: `summary { color: #373a3c; }
      .btn-primary { --bs-btn-bg: #2780e3; --bs-btn-hover-bg: #216dc1;
        --bs-btn-border-color: #2780e3; --bs-btn-hover-border-color: #1f66b6;
        background: var(--bs-btn-bg); color: white; }`});
    await page.addStyleTag({content: readFileSync(new URL('../../_extensions/ctm-libs/ui/ctm-ui.css', import.meta.url), 'utf8')});
    await page.evaluate(() => {
      const demo = document.createElement('div');
      demo.style.color = '#fff';
      demo.innerHTML = '<details class="ctm-reveal hint"><summary>Hint</summary></details>' +
        '<details class="ctm-reveal solution"><summary>Solution</summary></details>' +
        ['math-check-btn', 'choice-exercise-check', 'py-exercise-check'].map(name =>
          `<button class="btn-primary ${name}">Check</button>`).join('');
      document.body.append(demo);
    });
    assert.deepEqual(await page.locator('.ctm-reveal > summary').evaluateAll(headings => headings.map(h => getComputedStyle(h).color)),
      ['rgb(255, 255, 255)', 'rgb(255, 255, 255)']);
    for (const ratio of await page.locator('button.btn-primary').evaluateAll(buttons => {
      const luminance = rgb => rgb.match(/\d+/g).slice(0, 3).map(Number)
        .map(value => (value /= 255) <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4)
        .reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], .05);
      return buttons.map(button => {
        const style = getComputedStyle(button);
        return luminance(style.color) / luminance(style.backgroundColor);
      });
    })) assert.ok(ratio >= 4.5, `Check button contrast in Cosmo: ${ratio.toFixed(2)}`);
  } finally { await page.close(); }
}

for (const name of browsers) {
  const {server, origin} = await serve();
  const options = {};
  if (name === 'chromium' && process.env.CHROMIUM_PATH) options.executablePath = process.env.CHROMIUM_PATH;
  const browser = await playwright[name].launch(options);
  try {
    for (const device of PHONES[name] || []) for (const width of WIDTHS) { await suite(name, browser, origin, device, width); await stability(name, browser, origin, device, width); }
    await wide(name, browser, origin);
    await contrastChecks(browser, origin);
    console.log(name + ': ok' + (hasKatex ? '' : ' (without KaTeX)'));
  } finally { await browser.close(); server.close(); }
}
