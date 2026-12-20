// Exercise the real loader, including the browser's integrity check, without a provider or an external request.
import {strict as assert} from 'node:assert';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

const root = new URL('../../_extensions/ctm-libs/', import.meta.url);
const assets = JSON.parse(readFileSync(new URL('assets.json', root))).assets;
const base = assets.katex.cdn.replace('{version}', assets.katex.version);
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
try {
  for (const [mode, reuse] of [['local',false], ['cdn',false], ['cdn',true]]) {
    const page = await browser.newPage();
    const prefix = mode === 'local' ? 'https://course.test/_ctm-assets/' + assets.katex.local.replace('{version}', assets.katex.version) : base;
    const unexpected = [];
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url === 'https://course.test/') return route.fulfill({contentType:'text/html', body:'<!doctype html><main class="mathjax_ignore"></main>'});
      if ((reuse && url.endsWith('.mjs')) || !url.startsWith(prefix)) {
        unexpected.push(url);
        return route.abort();
      }
      const path = new URL('../../node_modules/katex/' + url.slice(prefix.length), import.meta.url);
      return route.fulfill({path: path.pathname, headers: {'Access-Control-Allow-Origin':'*'},
        contentType: url.endsWith('.mjs') ? 'text/javascript' : url.endsWith('.css') ? 'text/css' : 'font/woff2'});
    });
    await page.goto('https://course.test/');
    await page.evaluate(({mode,prefix}) => {
      window.CTM_ASSETS = {v:1, mode, bases:{katex:prefix}};
      window.AIFeedback = {};
    }, {mode,prefix});
    if (reuse) {
      await page.addScriptTag({content: readFileSync(new URL('../../node_modules/katex/dist/katex.min.js', import.meta.url), 'utf8')});
      await page.evaluate(() => { window.ctmPageKatex = window.katex; });
    }
    for (const file of ['assets.js', 'feedback/feedback-dom.js']) {
      await page.addScriptTag({content: readFileSync(new URL(file,root), 'utf8')});
    }
    await page.evaluate(async () => {
      const body = document.querySelector('main');
      body.innerHTML = AIFeedback.renderMarkdown('Half $\\frac{1}{2}$ and $\\href{javascript:alert(1)}{x}$ <img src=x>');
      await AIFeedback.typesetFeedback(body);
    });
    assert.equal(await page.locator('.katex .mfrac').count(), 1, mode);
    assert.equal(await page.locator('main a, main img').count(), 0, mode);
    assert.deepEqual(unexpected, []);
    await page.close();
    console.log(mode, 'feedback fraction displayed');
  }
} finally { await browser.close(); }
