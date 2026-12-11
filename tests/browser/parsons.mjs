// The shared drag-and-drop input in real browsers: a pointer drag (Sortable's own drag), the keyboard, touch (Chromium: real touch
// events through the DevTools protocol), the visible focus ring, the live announcements, and no request outside the page's server.
//
//   node tests/browser/parsons.mjs [chromium] [firefox] [webkit]   (default: chromium)
//
// Needs Playwright (.github/workflows/browser.yml); CHROMIUM_PATH selects a local Chromium.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import playwright from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LIB = path.join(ROOT, '_extensions', 'ctm-libs');
const browsers = process.argv.slice(2).length ? process.argv.slice(2) : ['chromium'];
const TYPES = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html'};

const PAGE = `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Parsons</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/ui/ctm-parsons-input.css"><style>body{font:16px sans-serif;margin:1rem}</style>
<script src="/locales/ctm-locale.js"></script><script src="/locales/parsons.js"></script></head><body>
<h1>Dra og slipp</h1>
<div id="proof"></div><div id="group"></div><div id="grid"></div><button id="after" type="button">after</button>
<script src="/ui/vendor/sortable.min.js"></script><script src="/ui/ctm-parsons-input.js"></script>
<script>
  var items = ['a', 'b', 'c', 'd'].map(function (key) { return {key: key, text: 'Steg ' + key}; });
  window.changes = {proof: [], group: [], grid: []};
  function make(id, spec) {
    var labels = CTMLocales.table('parsons', 'nb');
    return ParsonsInput.create({labels: labels, animation: 0, onChange: function (event) { window.changes[id].push(event.value.json); }})
      .mount(document.getElementById(id), Object.assign({name: id, items: items}, spec));
  }
  window.editors = {proof: make('proof', {mode: 'proof', columns: 1}), group: make('group', {columns: 2, headers: ['Partall', 'Oddetall']}), grid: make('grid', {columns: 2, rows: 2})};
</script></body></html>`;

function serve() {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/') { response.writeHead(200, {'content-type': 'text/html'}); response.end(PAGE); return; }
    const file = path.normalize(path.join(LIB, url.pathname));
    if (!file.startsWith(LIB + path.sep) || !fs.existsSync(file)) { response.writeHead(404); response.end('no'); return; }
    response.writeHead(200, {'content-type': TYPES[path.extname(file)] || 'application/octet-stream'}); response.end(fs.readFileSync(file));
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({server, origin: 'http://127.0.0.1:' + server.address().port})));
}

const center = async locator => { const box = await locator.boundingBox(); assert.ok(box, 'visible'); return {x: box.x + box.width / 2, y: box.y + box.height / 2}; };
async function drag(page, from, to) {
  const a = await center(from), b = await center(to);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  await page.mouse.move(a.x + 6, a.y + 6, {steps: 3});
  await page.mouse.move(b.x, b.y, {steps: 12}); await page.mouse.up();
}
const used = (page, id) => page.evaluate(i => JSON.parse(JSON.stringify(window.editors[i].read().used)), id);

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
    console.log(name + ': ok');
  } finally { await browser.close(); server.close(); }
}
