const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('./helpers/worker.cjs');
const base = 'https://cdn.example/pyodide/';

async function start(page, indexURL = base) {
  const getting = page.CTMWorker.start({indexURL, page: false, publish: false});
  const worker = page.workers.at(-1);
  assert.equal(worker.posted[0].config.shareFiles, true);
  worker.reply({type: 'result', id: worker.posted[0].id, value: true});
  await getting;
  return worker;
}
function file(worker, name) {
  return new Promise(resolve => worker.reply({type: 'distributionFile', url: base + name,
    port: {postMessage: resolve, close() {}}}));
}

test('concurrent and subsequent graders reuse only immutable files from the same distribution', async () => {
  const page = W.pageContext(), requests = [];
  Object.assign(page, {AbortController, btoa, fetch: async (url, init) => {
    requests.push([url, init.integrity]);
    if (url.endsWith('.json')) return Response.json({packages: {demo: {file_name:'demo.whl', sha256:'00'.repeat(32)}}});
    return new Response('wheel');
  }});
  const a = await start(page), b = await start(page);
  const copies = await Promise.all([file(a, 'demo.whl'), file(b, 'demo.whl')]);
  new Uint8Array(await copies[0].blob.arrayBuffer()).fill(1);
  assert.equal(await copies[1].blob.text(), 'wheel');
  assert.equal(await (await file(await start(page), 'demo.whl')).blob.text(), 'wheel');
  assert.match((await file(b, 'other.whl')).error, /Unknown Python package/);
  assert.match((await file(b, '../other')).error, /Unknown Python file/);
  assert.match((await file(await start(page, base+'other/'), 'demo.whl')).error, /Unknown Python file/);
  assert.deepEqual(requests, [[base+'pyodide-lock.json', undefined], [base+'demo.whl', 'sha256-'+Buffer.alloc(32).toString('base64')]]);
  assert.equal(page.mainPyodide, undefined);
});

test('a failed download can be retried by the next worker', async () => {
  const page = W.pageContext();
  let calls = 0;
  Object.assign(page, {AbortController, fetch: async () => ++calls === 1 ?
    new Response('', {status:503}) : Response.json({packages:{}})});
  assert.match((await file(await start(page), 'pyodide-lock.json')).error, /503/);
  assert.ok((await file(await start(page), 'pyodide-lock.json')).blob);
  assert.equal(calls, 2);
});

test('a transient HTML response is evicted and native dependencies use the lock', async () => {
  const page = W.pageContext();
  let calls = 0;
  const packages = ['lib.zip','tests.tar'].map(file_name => ({file_name,sha256:'aa'.repeat(32)}));
  Object.assign(page, {AbortController, btoa, fetch: async (url, init) => {
    if (url.endsWith('.wasm')) return new Response(++calls===1 ? '<html>' : Uint8Array.of(0,97,115,109));
    if (url.endsWith('.json')) return Response.json({packages});
    assert.equal(init.integrity,'sha256-'+Buffer.alloc(32,170).toString('base64'));
    return new Response('archive');
  }});
  assert.match((await file(await start(page), 'pyodide.asm.wasm')).error, /Invalid Python file/);
  const next = await start(page);
  assert.ok((await file(next, 'pyodide.asm.wasm')).blob);
  for (const item of packages) assert.ok((await file(next, item.file_name)).blob);
});

test('a notebook beside a STACK card can share files without a maths or Python exercise', async () => {
  const page = W.pageContext();
  Object.assign(page, {AbortController, fetch, document: {
    querySelector: selectors => selectors.split(', ').includes('.ctm-stack') ? {} : null
  }});
  const getting = page.CTMWorker.start({indexURL:base, page:true, publish:false, pluginURLs:['https://course.example/plugin.js']});
  const notebook = page.workers.at(-1);
  assert.equal(notebook.posted[0].config.shareFiles, true);
  notebook.reply({type:'result', id:notebook.posted[0].id, value:true});
  await getting;
  assert.notEqual(await start(page), notebook);
});
