// The STACK engine of ctm-checkers (CTMCheckersStack) on the page:
// runtime/checkers-loader.js downloads ctm-checkers-stack.js once (its tag is
// a data block that the browser neither downloads nor runs), checks that it
// names the wheel SHA-256 of checkers.json, runs it from a blob: URL and gives
// that URL as CTMCheckersStack.blobURL; on any failure the file runs from its
// own URL, as a plain tag would. CTMCheckersStack.fileURL keeps the file's own
// URL either way. MathExerciseRuntime.loadScript (ctm-stack's backends) waits
// for it, and MathExerciseRuntime.whenCheckers() resolves when it has run or
// failed. A fake page in a vm context: scripts that are added run from the fake
// network or from the blob they name.
// The real browser, a no-store server and a worker: tests/browser/checkers-blob.mjs.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const C = require('./helpers/ctm-libs.cjs');

const LOADER = fs.readFileSync(path.join(C.library, 'runtime', 'checkers-loader.js'), 'utf8');
const RUNTIME = fs.readFileSync(path.join(C.library, 'runtime', 'pyodide-runtime.js'), 'utf8');
const SHA = 'ab'.repeat(32);
const STACK = 'https://course.example/site_libs/quarto-contrib/ctm-checkers-stack-0.22.0/ctm-checkers-stack.js';
const ADAPTER = 'https://course.example/site_libs/quarto-contrib/ctm-stack/backends/maxima.js';
// The shape of ctm-checkers-stack.js: its wheel's SHA-256, its own URL, first definition wins.
const payload = (sha = SHA) => '(function (root) {\n  var checkers = {name: "ctm-checkers-stack", part: "stack",\n    sha256: "' + sha + '",\n'
  + '    scriptURL: (typeof document !== "undefined" && document.currentScript && document.currentScript.src) || null};\n'
  + '  if (!root.CTMCheckersStack) root.CTMCheckersStack = checkers;\n})(typeof globalThis !== "undefined" ? globalThis : this);\n';

function page({served = payload(), status = 200, fetchFails = false, blobBlocked = false, hold = false, block = 'src', present = null, runtime = false, loader = true} = {}) {
  const requests = [], warnings = [], errors = [], blobs = new Map(), revoked = [], ran = [];
  let release;
  const held = hold ? new Promise((resolve) => { release = resolve; }) : null;
  function element() {
    const attributes = {};
    return {
      attributes, dataset: {}, src: '', textContent: '',
      setAttribute(name, value) { attributes[name] = String(value); },
      getAttribute(name) { return Object.hasOwn(attributes, name) ? attributes[name] : null; },
      hasAttribute(name) { return Object.hasOwn(attributes, name); },
      addEventListener() {},
      remove() { this.removed = true; },
    };
  }
  const data = element();
  if (block === 'src') data.src = STACK;
  else data.textContent = served;   // embed-resources: the file inline
  data.setAttribute('type', 'application/x-ctm-payload;global=CTMCheckersStack;sha256=' + SHA);
  const appended = [];
  let context;
  async function execute(script) {
    let text = null;
    if (script.src.startsWith('blob:')) {
      if (!blobBlocked) text = await blobs.get(script.src).text();
    } else {
      requests.push(['script', script.src]);
      if (script.src === STACK && status === 200) text = served;
      if (script.src === ADAPTER) text = 'globalThis.adapterSaw = globalThis.CTMCheckersStack || null;';
    }
    if (text === null) { script.onerror?.(); return; }
    ran.push(script.src);
    context.document.currentScript = script;
    vm.runInContext(text, context);
    context.document.currentScript = null;
    script.onload?.();
  }
  const documentEvents = new EventTarget();
  const document = {
    readyState: 'loading', currentScript: null, documentElement: {},
    addEventListener: documentEvents.addEventListener.bind(documentEvents),
    parsed() { this.readyState = 'interactive'; documentEvents.dispatchEvent(new Event('DOMContentLoaded')); },
    head: {appendChild(script) { appended.push(script); setImmediate(() => execute(script)); }},
    querySelectorAll: (selector) => (block && selector === 'script[type^="application/x-ctm-payload;"]' ? [data] : []),
    querySelector: () => null,
    createElement: element,
  };
  const events = new EventTarget();
  context = vm.createContext({
    document, Promise, Blob, Response, AbortController, setTimeout, clearTimeout,
    addEventListener: events.addEventListener.bind(events), dispatchEvent: events.dispatchEvent.bind(events),
    console: {warn: (...args) => warnings.push(args.join(' ')), error: (...args) => errors.push(args.join(' ')), log() {}},
    URL: {
      createObjectURL(blob) { const url = 'blob:https://course.example/' + (blobs.size + 1); blobs.set(url, blob); return url; },
      revokeObjectURL(url) { revoked.push(url); },
    },
    fetch: async (url) => {
      requests.push(['fetch', url]);
      if (held) await held;
      if (fetchFails) throw new TypeError('Failed to fetch');
      return new Response(status === 200 ? served : '', {status});
    },
  });
  context.globalThis = context;
  if (present) context.CTMCheckersStack = present;
  if (runtime) vm.runInContext(RUNTIME, context);
  if (loader) vm.runInContext(LOADER, context);
  return {context, data, document, requests, warnings, errors, blobs, revoked, ran, appended, release: () => release(),
    settled: () => Promise.all(context.__ctmCheckerLoads || [])};
}

test('the engine is downloaded once and runs from a blob: URL of those bytes, which CTMCheckersStack.blobURL gives workers', async () => {
  const p = page();
  assert.equal(p.data.getAttribute('data-ctm-state'), 'loading');
  await p.settled();
  const stack = p.context.CTMCheckersStack;
  assert.ok(stack, 'CTMCheckersStack is defined');
  assert.deepEqual(p.requests, [['fetch', STACK]], 'one download, no script request for the file');
  assert.match(stack.blobURL, /^blob:https:\/\/course\.example\//);
  assert.equal(stack.scriptURL, stack.blobURL, 'the script ran from the blob');
  assert.equal(stack.fileURL, STACK, 'the file\'s own URL, for a worker that cannot load the blob');
  assert.equal(await p.blobs.get(stack.blobURL).text(), payload(), 'the blob holds the downloaded bytes');
  assert.equal(p.blobs.get(stack.blobURL).type, 'text/javascript');
  assert.deepEqual(p.revoked, []);
  assert.equal(p.data.getAttribute('data-ctm-state'), 'blob');
  assert.deepEqual([p.warnings, p.errors], [[], []]);
});

test('a script loaded later with MathExerciseRuntime.loadScript (a ctm-stack backend) runs after the engine', async () => {
  const p = page({runtime: true, hold: true});
  const loaded = p.context.MathExerciseRuntime.loadScript(ADAPTER);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(p.appended.length, 0, 'the backend waits while the engine downloads');
  p.release();
  await loaded;
  assert.deepEqual(p.ran, [p.context.CTMCheckersStack.blobURL, ADAPTER]);
  assert.equal(p.context.adapterSaw, p.context.CTMCheckersStack);
});

test('without an engine to load, loadScript adds its script at once, as before', () => {
  const p = page({runtime: true, block: null});
  p.context.MathExerciseRuntime.loadScript(ADAPTER);
  assert.equal(p.appended.length, 1);
  assert.equal(p.context.__ctmCheckerLoads.length, 0);
});

test('a failed download, a page that forbids blob: scripts or a wrong file: the engine runs from its own URL, without blobURL', async () => {
  for (const [label, options, warning] of [
    ['download', {fetchFails: true}, /Failed to fetch/],
    ['blob refused', {blobBlocked: true}, /Failed to load: blob:/],
    ['another wheel', {served: payload('cd'.repeat(32))}, /not the payload of wheel/],
  ]) {
    const p = page({...options, runtime: true});
    const loaded = p.context.MathExerciseRuntime.loadScript(ADAPTER);
    await p.settled();
    await loaded;
    const stack = p.context.CTMCheckersStack;
    assert.ok(stack, label);
    assert.equal(stack.blobURL, undefined, label);
    assert.equal(stack.scriptURL, STACK, label);
    assert.equal(stack.fileURL, STACK, label);
    assert.deepEqual(p.requests.filter(([kind]) => kind === 'script').map(([, url]) => url), [STACK, ADAPTER], label);
    assert.equal(p.context.adapterSaw, stack, label);
    assert.match(p.warnings.join('\n'), warning, label);
    assert.equal(p.data.getAttribute('data-ctm-state'), 'loaded', label);
    if (label === 'blob refused') assert.deepEqual(p.revoked, ['blob:https://course.example/1']);
  }
});

test('a file that names the wheel but defines another runs as it is (the components\' checks report it), without blobURL', async () => {
  const served = '// "' + SHA + '"\n' + payload('cd'.repeat(32));
  const p = page({served});
  await p.settled();
  const stack = p.context.CTMCheckersStack;
  assert.equal(stack.sha256, 'cd'.repeat(32));
  assert.equal(stack.blobURL, undefined);
  assert.equal(stack.fileURL, STACK);
  assert.deepEqual(p.revoked, [], 'its scriptURL still names the blob');
  assert.equal(p.data.getAttribute('data-ctm-state'), 'loaded');
  assert.match(p.warnings.join('\n'), /runs without a blob URL/);
});

test('a file that is missing on the server leaves CTMCheckersStack unset, reports it, and lets later scripts load', async () => {
  const p = page({status: 404, runtime: true});
  const loaded = p.context.MathExerciseRuntime.loadScript(ADAPTER);
  await p.settled();
  await loaded;
  assert.equal(p.context.CTMCheckersStack, undefined);
  assert.equal(p.context.adapterSaw, null);
  assert.equal(p.data.getAttribute('data-ctm-state'), 'failed');
  assert.match(p.errors.join('\n'), /CTMCheckersStack could not load/);
});

test('embedded in the page (embed-resources), the engine runs from a blob of its text, with no download', async () => {
  const p = page({block: 'inline'});
  await p.settled();
  assert.deepEqual(p.requests, []);
  assert.match(p.context.CTMCheckersStack.blobURL, /^blob:/);
  assert.equal(p.context.CTMCheckersStack.fileURL, undefined, 'no file of its own');
});

test('MathExerciseRuntime.whenCheckers() waits for the engine, also when it is called while the head is parsed', async () => {
  // At DOMContentLoaded the engine may still be downloading: a component that reads it as the page starts waits.
  const p = page({runtime: true, hold: true});
  p.document.parsed();
  let done = false;
  const waiting = p.context.MathExerciseRuntime.whenCheckers().then(() => { done = true; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(done, false, 'it waits while the engine downloads');
  assert.equal(p.context.CTMCheckersStack, undefined);
  p.release();
  await waiting;
  assert.match(p.context.CTMCheckersStack.blobURL, /^blob:/, 'the engine has run');

  // Called in the head, before the loader's tag has run: it first waits for DOMContentLoaded.
  const early = page({runtime: true, hold: true, loader: false});
  let seen = null;
  const before = early.context.MathExerciseRuntime.whenCheckers().then(() => { seen = early.context.CTMCheckersStack || 'unset'; });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(seen, null, 'it waits for the page to be parsed');
  vm.runInContext(LOADER, early.context);
  early.document.parsed();
  early.release();
  await before;
  assert.match(seen.blobURL, /^blob:/, 'it waited for the loader that came after it');
});

test('whenCheckers() resolves when the engine fails to load, and on a page without one, with nothing to wait for', async () => {
  const failed = page({status: 404, runtime: true});
  failed.document.parsed();
  await failed.context.MathExerciseRuntime.whenCheckers();
  assert.equal(failed.context.CTMCheckersStack, undefined);
  assert.equal(failed.data.getAttribute('data-ctm-state'), 'failed');
  for (const options of [{block: null}, {present: {sha256: SHA, scriptURL: STACK}}]) {
    const p = page({...options, runtime: true});
    p.document.parsed();
    let done = false;
    p.context.MathExerciseRuntime.whenCheckers().then(() => { done = true; });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(done, true);
    assert.deepEqual(p.requests, []);
  }
});

test('an engine already on the page (a component\'s plain script tag) is not loaded again', async () => {
  const present = {sha256: SHA, scriptURL: STACK};
  const p = page({present});
  await p.settled();
  assert.equal(p.context.CTMCheckersStack, present);
  assert.deepEqual(p.requests, []);
  assert.equal(p.data.getAttribute('data-ctm-state'), 'present');
});

test('the loader only loads the globals it knows, and each data block once', async () => {
  const p = page();
  p.data.setAttribute('type', 'application/x-ctm-payload;global=SomethingElse;sha256=' + SHA);
  delete p.data.attributes['data-ctm-state'];
  const before = p.context.__ctmCheckerLoads.length;
  vm.runInContext(LOADER, p.context);
  assert.equal(p.context.__ctmCheckerLoads.length, before, 'an unknown global is not loaded');
  await p.settled();
  const again = page();
  vm.runInContext(LOADER, again.context);
  assert.equal(again.context.__ctmCheckerLoads.length, 1, 'a second copy of the loader skips the block');
  await again.settled();
  assert.deepEqual(again.requests, [['fetch', STACK]]);
});
