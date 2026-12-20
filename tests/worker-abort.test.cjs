// CTMWorker.start({signal}): a component that no longer needs a worker while
// Python still loads (a spare grader released, a page left) aborts the start.
// The fake Worker never answers `init` unless the test replies, so the start
// stays in flight as long as the test wants.
const test = require('node:test'), assert = require('node:assert/strict');
const W = require('./helpers/worker.cjs');

function page() {
  const p = W.pageContext(), revoked = [], failures = [];
  let made = 0;
  p.URL.createObjectURL = blob => (blob.type ? 'blob:source-' : 'blob:stop-') + (++made);
  p.URL.revokeObjectURL = url => revoked.push(url.replace(/-\d+$/, ''));
  return {p, revoked, failures};
}
// The page's realm is the vm context: compare names, not prototypes.
const isAbort = error => error instanceof Object && error.name === 'AbortError' && typeof error.message === 'string';

test('an abort while Python loads terminates the worker at once and rejects the start with an AbortError', async () => {
  const {p, revoked, failures} = page();
  const controller = new AbortController();
  const started = p.CTMWorker.start({indexURL: 'https://cdn.example/pyodide/', publish: false, page: false,
    signal: controller.signal, onFailure: error => failures.push(error)});
  const worker = p.workers[0];
  assert.equal(worker.posted[0].type, 'init');
  assert.equal(worker.terminated, false);
  const reason = new Error('spare released');
  controller.abort(reason);
  // At once: before any promise settles.
  assert.equal(worker.terminated, true);
  await assert.rejects(started, error => isAbort(error) && error.cause === reason);
  assert.deepEqual(revoked.sort(), ['blob:source', 'blob:stop']);
  assert.deepEqual(failures, [], 'an abort is no worker failure');
  // A late answer from the terminated worker changes nothing.
  worker.reply({type: 'result', id: worker.posted[0].id, value: true});
  assert.equal(p.workers.length, 1);
});

test('an aborted signal creates no worker; anything but an AbortSignal is refused', async () => {
  const {p} = page();
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(p.CTMWorker.start({indexURL: 'https://cdn.example/', publish: false, signal: controller.signal}), isAbort);
  assert.equal(p.workers.length, 0);
  for (const signal of [true, 'abort', {aborted: false}]) {
    await assert.rejects(p.CTMWorker.start({indexURL: 'https://cdn.example/', publish: false, signal}),
      error => error.name === 'TypeError' && /AbortSignal/.test(error.message));
  }
  assert.equal(p.workers.length, 0);
});

test('a published start that is aborted rejects the published promise and publishes no proxy', async () => {
  const {p} = page();
  const controller = new AbortController();
  const started = p.CTMWorker.start({indexURL: 'https://cdn.example/', publish: true, signal: controller.signal});
  assert.equal(p.qpyodideReady, started);
  controller.abort();
  assert.equal(p.workers[0].terminated, true);
  await assert.rejects(started, isAbort);
  assert.equal(p.mainPyodide, undefined);
});

test('a start that waits for the page to be parsed ends at once on abort', async () => {
  const listeners = [];
  const document = {readyState: 'loading', getElementById: () => null,
    addEventListener: (name, listener) => listeners.push([name, listener]), documentElement: {lang: 'en'}};
  const p = W.pageContext({document});
  const controller = new AbortController();
  const started = p.CTMWorker.start({indexURL: 'https://cdn.example/', page: true, publish: false, signal: controller.signal});
  assert.deepEqual(listeners.map(([name]) => name), ['DOMContentLoaded']);
  controller.abort();
  assert.equal(p.workers[0].terminated, true);
  await assert.rejects(started, isAbort);
  assert.equal(p.workers[0].posted.length, 0, 'no init after the abort');
});

test('after the start has resolved the signal does nothing, and a restart does not use it', async () => {
  const {p} = page();
  const controller = new AbortController();
  const started = p.CTMWorker.start({indexURL: 'https://cdn.example/', publish: false, signal: controller.signal});
  const worker = p.workers[0];
  worker.reply({type: 'result', id: worker.posted[0].id, value: true});
  const proxy = await started;
  controller.abort();
  assert.equal(worker.terminated, false);
  const call = proxy.runPythonAsync('1 + 1');
  worker.reply({type: 'result', id: worker.posted.at(-1).id, value: 2});
  assert.equal(await call, 2);
  const again = proxy.restart('Stopped.');
  assert.equal(p.workers.length, 2);
  const next = p.workers[1];
  assert.equal(next.terminated, false);
  next.reply({type: 'result', id: next.posted[0].id, value: true});
  assert.equal((await again).isWorkerProxy, true);
});

test('CTMWorker.page ignores signal: one component cannot abort the worker the page shares', async () => {
  const {p} = page();
  const controller = new AbortController();
  const started = p.CTMWorker.page({indexURL: 'https://cdn.example/', signal: controller.signal});
  const worker = p.workers[0];
  controller.abort();
  assert.equal(worker.terminated, false);
  assert.equal(p.CTMWorker.page(), started, 'later calls get the same start');
  worker.reply({type: 'result', id: worker.posted[0].id, value: true});
  assert.equal((await started).isWorkerProxy, true);
  assert.equal(p.mainPyodide, await started);
});

test('without a signal nothing changes: the start resolves as before', async () => {
  const {p} = page();
  const started = p.CTMWorker.start({indexURL: 'https://cdn.example/', publish: false});
  const worker = p.workers[0];
  worker.reply({type: 'result', id: worker.posted[0].id, value: true});
  assert.equal((await started).isWorkerProxy, true);
  assert.equal(worker.terminated, false);
});

test('an abort keeps the Python files downloaded so far for the next start', async () => {
  const base = 'https://course.example/python/';
  const p = W.pageContext(), requests = [];
  Object.assign(p, {AbortController, fetch: async (url, options) => {
    requests.push([url.slice(base.length), options.cache]);
    return new Response('module', {headers: {'Content-Type': 'text/javascript'}});
  }});
  const controller = new AbortController();
  const first = p.CTMWorker.start({indexURL: base, publish: false, page: false, signal: controller.signal});
  const file = (worker, name) => new Promise(resolve => worker.reply({
    type: 'distributionFile', url: base + name, port: {postMessage: resolve, close() {}}}));
  const sent = await file(p.workers[0], 'pyodide.mjs');
  assert.ok(sent.blob, 'the first worker got the file');
  controller.abort();
  await assert.rejects(first, isAbort);
  const second = p.CTMWorker.start({indexURL: base, publish: false, page: false});
  const again = await file(p.workers[1], 'pyodide.mjs');
  assert.equal(again.blob, sent.blob, 'the same download, not fetched again');
  assert.deepEqual(requests, [['pyodide.mjs', undefined]]);
  p.workers[1].reply({type: 'result', id: p.workers[1].posted[0].id, value: true});
  await second;
});
