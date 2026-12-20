// ctm-checkers' STACK engine in a browser, from a server that forbids caching
// (Cache-Control: no-store on every response): the page downloads
// ctm-checkers-stack.js once, runs it from a blob: URL, and a worker started
// like ctm-stack's card worker (a same-origin check, then importScripts)
// loads CTMCheckersStack.blobURL without a second download. A script loaded
// with MathExerciseRuntime.loadScript sees the engine, and
// MathExerciseRuntime.whenCheckers() resolves after it has run. A worker can
// also load CTMCheckersStack.fileURL, the file's own URL. With a Content
// Security Policy that forbids blob: scripts, the engine runs from its own
// URL, as a plain tag would (no blobURL).
//
//   node tests/browser/checkers-blob.mjs [chromium] [firefox] [webkit]
//
// Chromium runs on every pull request (test.yml); the three browsers in the
// manual campaign (browser.yml).
// The engine is ctm-checkers' own file when CTM_CHECKERS_SOURCE (or
// _ctm-checkers-source) holds a ctm-checkers checkout, otherwise a stand-in
// of the same shape. Needs Playwright; CHROMIUM_PATH selects a local Chromium.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import playwright from 'playwright';

const browsers = process.argv.slice(2).length ? process.argv.slice(2) : ['chromium'];

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RUNTIME = path.join(ROOT, '_extensions', 'ctm-libs', 'runtime');
const checkers = path.resolve(ROOT, process.env.CTM_CHECKERS_SOURCE || '_ctm-checkers-source', '_extensions', 'ctm-checkers');
let engine, sha256, real = false;
if (fs.existsSync(path.join(checkers, 'checkers.json'))) {
  const stack = JSON.parse(fs.readFileSync(path.join(checkers, 'checkers.json'), 'utf8')).parts.stack;
  engine = fs.readFileSync(path.join(checkers, stack.script));
  sha256 = stack.sha256;
  real = true;
} else {
  sha256 = 'ab'.repeat(32);
  engine = Buffer.from('(function (root) {\n  var checkers = {name: "ctm-checkers-stack", part: "stack", sha256: "' + sha256 + '",\n'
    + '    scriptURL: (typeof document !== "undefined" && document.currentScript && document.currentScript.src) || null,\n'
    + '    admission: {admitExpression: function (text) { return {ok: text.length > 0}; }}};\n'
    + '  if (!root.CTMCheckersStack) root.CTMCheckersStack = checkers;\n})(typeof globalThis !== "undefined" ? globalThis : this);\n');
}
// ctm-stack's card worker: the checker URL must have the worker's origin.
const WORKER = `onmessage = function (event) {
  try {
    var checker = new URL(event.data, self.location.href);
    if (checker.origin !== self.location.origin) throw new Error('not same-origin: ' + checker.href);
    importScripts(checker.href);
    var stack = self.CTMCheckersStack;
    postMessage({sha256: stack && stack.sha256, admission: !!(stack && stack.admission && typeof stack.admission.admitExpression === 'function')});
  } catch (error) { postMessage({error: String(error)}); }
};`;

// A component that reads the engine as the page starts (math-exercise's equivalence input) waits for it.
const STARTUP = 'document.addEventListener("DOMContentLoaded", function () {'
  + ' globalThis.atStartup = {early: !!globalThis.CTMCheckersStack};'
  + ' MathExerciseRuntime.whenCheckers().then(function () { globalThis.atStartup.ready = !!globalThis.CTMCheckersStack; }); });';

function page(csp) {
  return '<!doctype html><html><head>' + (csp ? '<meta http-equiv="Content-Security-Policy" content="' + csp + '">' : '')
    + '<script src="/pyodide-runtime.js"></script>'
    + '<script src="/lib/ctm-checkers-stack.js" type="application/x-ctm-payload;global=CTMCheckersStack;sha256=' + sha256 + '"></script>'
    + '<script src="/checkers-loader.js"></script>'
    + '<script src="/startup.js"></script>'
    + '</head><body><p>STACK</p></body></html>';
}

const counts = new Map();
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://host');
  counts.set(url.pathname, (counts.get(url.pathname) || 0) + 1);
  const send = (type, body) => { response.writeHead(200, {'content-type': type, 'cache-control': 'no-store'}); response.end(body); };
  if (url.pathname === '/' || url.pathname === '/csp') return send('text/html', page(url.pathname === '/csp' ? "script-src 'self'" : ''));
  if (url.pathname === '/pyodide-runtime.js') return send('text/javascript', fs.readFileSync(path.join(RUNTIME, 'pyodide-runtime.js')));
  if (url.pathname === '/checkers-loader.js') return send('text/javascript', fs.readFileSync(path.join(RUNTIME, 'checkers-loader.js')));
  if (url.pathname === '/lib/ctm-checkers-stack.js') return send('text/javascript', engine);
  if (url.pathname === '/worker.js') return send('text/javascript', WORKER);
  if (url.pathname === '/adapter.js') return send('text/javascript', 'globalThis.adapterSaw = !!globalThis.CTMCheckersStack;');
  if (url.pathname === '/startup.js') return send('text/javascript', STARTUP);
  response.writeHead(404, {'cache-control': 'no-store'}); response.end();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
try {
  for (const name of browsers) {
    const options = {};
    if (name === 'chromium' && process.env.CHROMIUM_PATH) options.executablePath = process.env.CHROMIUM_PATH;
    const browser = await playwright[name].launch(options);
    try {
      for (const csp of [false, true]) {
        counts.clear();
        const context = await browser.newContext();
        const tab = await context.newPage();
        const problems = [];
        tab.on('pageerror', error => problems.push(String(error)));
        await tab.goto(origin + (csp ? '/csp' : '/'));
        const ask = url => tab.evaluate(url => new Promise((resolve) => {
          const worker = new Worker('/worker.js');
          worker.onmessage = event => { resolve(event.data); worker.terminate(); };
          worker.onerror = event => { resolve({error: event.message}); worker.terminate(); };
          worker.postMessage(url);
        }), url);
        const result = await tab.evaluate(async () => {
          await MathExerciseRuntime.loadScript('/adapter.js');
          const stack = globalThis.CTMCheckersStack;
          return {adapterSaw: globalThis.adapterSaw, atStartup: globalThis.atStartup,
            blobURL: stack && stack.blobURL || null, scriptURL: stack && stack.scriptURL, fileURL: stack && stack.fileURL,
            state: document.querySelector('script[type^="application/x-ctm-payload;"]').getAttribute('data-ctm-state')};
        });
        result.first = await ask(result.blobURL || result.scriptURL);
        result.second = await ask(result.scriptURL);
        const downloads = counts.get('/lib/ctm-checkers-stack.js');
        const label = name + ', ' + (csp ? 'with a policy that forbids blob: scripts' : 'no-store') + (real ? ' (ctm-checkers\' engine)' : ' (stand-in engine)');
        assert.equal(result.adapterSaw, true, label + ': a script loaded later sees the engine');
        assert.equal(result.atStartup.ready, true, label + ': a component that waits with whenCheckers() at DOMContentLoaded sees the engine');
        for (const answer of [result.first, result.second]) {
          assert.deepEqual(answer, {sha256, admission: true}, label + ': the worker loads the engine');
        }
        assert.equal(result.fileURL, origin + '/lib/ctm-checkers-stack.js', label + ': fileURL is the file\'s own URL');
        if (!csp) {
          assert.match(result.blobURL, new RegExp('^blob:' + origin.replace(/[.]/g, '\\.') + '/'), label);
          assert.equal(result.scriptURL, result.blobURL, label);
          assert.equal(result.state, 'blob', label);
          assert.equal(downloads, 1, label + ': one download for the page and both workers');
          assert.deepEqual(problems, [], label);
        } else {
          assert.equal(result.blobURL, null, label);
          assert.equal(result.scriptURL, origin + '/lib/ctm-checkers-stack.js', label);
          assert.equal(result.state, 'loaded', label);
          // The download for the check, the page's script, and each worker's own.
          assert.equal(downloads, 4, label);
        }
        // A worker that cannot load the blob: URL falls back to fileURL (one more download).
        assert.deepEqual(await ask(result.fileURL), {sha256, admission: true}, label + ': a worker loads fileURL');
        console.log(label + ': ' + downloads + ' download(s) of ctm-checkers-stack.js'
          + (result.atStartup.early ? '' : '; not yet run at DOMContentLoaded, whenCheckers() waited'));
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }
  console.log('Checker engine blob test passed.');
} finally {
  server.close();
}
