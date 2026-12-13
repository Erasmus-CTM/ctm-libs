const test = require('node:test'), assert = require('node:assert/strict');
const W = require('./helpers/worker.cjs');

function local(pyodide, plugin = '') {
  const net = W.fakeNet({packages: {'pyodide-http': {}, sympy: {}}});
  const warnings = [];
  const worker = W.workerContext({pyodide, plugin, globals: {
    fetch: net.fetch, URL, AbortController,
    console: {...console, warn: (...args) => warnings.push(args.join(' '))}
  }});
  return {worker, warnings};
}

test('local stage 1 verifies canonical required packages before readiness', async () => {
  const calls = [];
  const {worker} = local((ctx, fake) => ({loadPackage: async (names, options) => {
    calls.push({names, options});
    for (const name of names) fake.loadedPackages[name] = 'default channel';
  }}));
  await worker.init({assetsMode: 'local', packages: ['pyodide_http', 'sympy']});
  assert.equal(worker.result(0).type, 'result');
  assert.deepEqual([...calls[0].names], ['pyodide-http', 'sympy']);
  assert.equal(calls[0].options.checkIntegrity, true);
});

test('a reported stage-1 package failure rejects init and prevents plugin/background execution', async () => {
  const executed = [];
  const {worker, warnings} = local((ctx, fake) => ({
    loadPackage: async (names, options) => {
      fake.loadedPackages.sympy = 'default channel';
      options.errorCallback("Failed to load 'https://cdn.example/pyodide-http.whl': request failed.");
    },
    runPythonAsync: async code => executed.push(code)
  }), 'registerPlugin(() => ({stage1: "required-stage1-hook"}));');
  await worker.init({assetsMode: 'local', packages: ['pyodide_http', 'sympy'], background: {packages: ['sympy'], run: 'background'}});
  assert.equal(worker.result(0).type, 'error');
  assert.match(worker.result(0).message, /^pyodide-http: Failed to load 'pyodide-http.whl': request failed\./);
  assert.doesNotMatch(worker.result(0).message, /https:/);
  await W.tick();
  assert.deepEqual(executed, []);
  assert.equal(worker.messages.some(message => message.type === 'setup'), false);
  assert.match(warnings[0], /stage 1 could not install pyodide-http/);
});

test('a silently missing required package also fails init with its name', async () => {
  const {worker} = local(() => ({loadPackage: async () => {}}));
  await worker.init({assetsMode: 'local', packages: ['sympy']});
  assert.equal(worker.result(0).type, 'error');
  assert.equal(worker.result(0).message, 'sympy: not installed');
});

test('M3: local stage 1 fetches and verifies the wheels first and keeps them in the Cache Storage, so a second runtime need not download them again', async () => {
  const crypto = require('node:crypto');
  const net = W.fakeNet({packages: {'pyodide-http': {size: 1500}, numpy: {size: 2600}}});
  for (const [name, entry] of Object.entries(net.lockJSON.packages)) {
    entry.sha256 = crypto.createHash('sha256').update(Buffer.alloc({'pyodide-http': 1500, numpy: 2600}[name] || 0)).digest('hex');
  }
  const worker = W.workerContext({pyodide: (ctx, fake) => ({loadPackage: async names => {
    for (const name of [].concat(names)) {
      const response = await ctx.fetch(new URL(name.replace('-', '_') + '-1.0-py3-none-any.whl', 'https://cdn.example/pyodide/'), {integrity: 'sha256-x'});
      await response.arrayBuffer();
      fake.loadedPackages[name] = 'default channel';
    }
  }}), globals: {fetch: net.fetch, URL, AbortController, console: {...console, warn() {}}}});
  worker.context.Response = Response;
  worker.context.crypto = globalThis.crypto;
  const kept = new Map();
  worker.context.caches = {open: async () => ({match: async url => kept.get(url), put: async (url, response) => { kept.set(url, response); }})};
  worker.ctx.fetch = (...args) => worker.context.fetch(...args);
  await worker.init({assetsMode: 'local', packages: ['numpy']});
  assert.equal(worker.result(0).type, 'result', worker.result(0).message);
  assert.equal(kept.size, 1, 'numpy is kept for the second runtime');
  // R4: from the page's own origin each wheel is one whole-file GET: no HEAD, no byte ranges (an exam page's start is not slower), and loadPackage asks for none.
  const wheelRequests = net.log.filter(entry => entry.file.endsWith('.whl'));
  assert.deepEqual(wheelRequests.map(entry => [entry.file, entry.method, entry.range || null]), [['numpy-1.0-py3-none-any.whl', 'GET', null]]);
});
