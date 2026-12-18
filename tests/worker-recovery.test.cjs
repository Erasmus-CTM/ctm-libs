const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('./helpers/worker.cjs');

const base = 'https://course.example/python/';
function course() {
  const page = W.pageContext(), requests = [];
  Object.assign(page, {AbortController, fetch: async (url, options) => {
    const name = url.slice(base.length);
    requests.push([name, options.cache]);
    if (name === 'python_stdlib.zip') return new Response(Uint8Array.of(80,75,3,4));
    if (name === 'pyodide.asm.wasm') return new Response(Uint8Array.of(0,97,115,109));
    if (name === 'pyodide-lock.json') return new Response('', {status:503});
    return new Response('module', {headers:{'Content-Type':'text/javascript'}});
  }});
  function boot() {
    const started = page.CTMWorker.start({indexURL:base, publish:false, page:false});
    const worker = page.workers.at(-1);
    const file = name => new Promise(resolve => worker.reply({
      type:'distributionFile', url:base + name, port:{postMessage:resolve, close() {}}
    }));
    const id = worker.posted[0].id;
    const fail = async () => {
      worker.reply({type:'error', id, message:'startup failed', code:'python-runtime-unavailable'});
      await assert.rejects(started, {code:'python-runtime-unavailable'});
    };
    const ready = async () => {
      worker.reply({type:'distributionReady'});
      worker.reply({type:'result', id, value:true});
      return started;
    };
    return {worker, file, fail, ready};
  }
  return {boot, requests};
}

test('an invalid JS module is fetched afresh on the next explicit attempt, preserving its companion', async () => {
  const {boot, requests} = course();
  const first = boot();
  await first.file('pyodide.mjs');
  await first.file('pyodide.asm.js');
  first.worker.reply({type:'distributionInvalid', url:base + 'pyodide.mjs'});
  await first.fail();
  assert.equal(requests.length, 2);
  const next = boot();
  await next.file('pyodide.mjs');
  await next.file('pyodide.asm.js');
  await next.ready();
  assert.deepEqual(requests, [['pyodide.mjs', undefined], ['pyodide.asm.js', undefined], ['pyodide.mjs', 'reload']]);
});

test('a second failure from the same broken interpreter cannot evict the replacement download', async () => {
  const {boot, requests} = course();
  const a = boot(), b = boot();
  await Promise.all([a.file('pyodide.asm.wasm'), b.file('pyodide.asm.wasm')]);
  await a.fail();
  const c = boot();
  await c.file('pyodide.asm.wasm');
  await b.fail();
  const d = boot();
  await d.file('pyodide.asm.wasm');
  await Promise.all([c.ready(), d.ready()]);
  assert.deepEqual(requests, [['pyodide.asm.wasm', undefined], ['pyodide.asm.wasm', 'reload']]);
});

test('a failed request, a lesson setup error and a grading exception leave working files intact', async () => {
  const {boot, requests} = course();
  const a = boot();
  await a.file('python_stdlib.zip');
  assert.match((await a.file('pyodide-lock.json')).error, /503/);
  await a.fail();
  const b = boot(), c = boot();
  await Promise.all([b.file('python_stdlib.zip'), c.file('python_stdlib.zip')]);
  b.worker.reply({type:'distributionReady'});
  await b.fail(); // a later setup step, after loadPyodide succeeded
  await c.fail(); // the same files already worked for b
  const d = boot();
  await d.file('python_stdlib.zip');
  const proxy = await d.ready();
  const task = proxy.runPythonAsync('1/0');
  d.worker.reply({type:'error', id:d.worker.posted.at(-1).id, message:'ZeroDivisionError'});
  await assert.rejects(task, /ZeroDivisionError/);
  proxy.terminate();
  const e = boot();
  await e.file('python_stdlib.zip');
  await e.ready();
  assert.deepEqual(requests, [['python_stdlib.zip', undefined], ['pyodide-lock.json', undefined]]);
});

for (const type of ['loadPackage', 'loadPackagesFromImports']) {
  test(type + ' rejects a reported wheel failure before grading and permits a retry', async () => {
    let calls = 0;
    const w = W.workerContext({pyodide: () => ({
      [type]: async (value, options) => {
        calls++;
        assert.equal(options.checkIntegrity, true);
        if (calls === 1) options.errorCallback('HTTP 503 for numpy');
      }
    })});
    await w.init();
    const request = {type, name:'numpy', code:'import numpy'};
    await w.send({...request, id:1});
    assert.equal(w.result(1).type, 'error');
    assert.equal(w.result(1).code, 'python-runtime-unavailable');
    assert.equal(calls, 1);
    await w.send({...request, id:2});
    assert.equal(w.result(2).type, 'result');
  });
}
test('a syntax error in written code is not reported as a download failure', async () => {
  const w = W.workerContext({pyodide: () => ({
    loadPackagesFromImports: async () => { throw new Error('SyntaxError'); }
  })});
  await w.init();
  await w.send({type:'loadPackagesFromImports', id:1, code:'if'});
  assert.equal(w.result(1).message, 'SyntaxError');
  assert.equal(w.result(1).code, undefined);
});
