// The page's packages in the page worker (runtime/pyodide-worker.js): what the
// components named at render time (lua/python.lua writes
// <script id="ctm-python-preload">) reaches the page worker only, whichever
// component starts it. A component with Run buttons names its group (the
// option pagePackages, or the page-wide globalThis.__ctmPagePackages): that
// group's packages are background.optional (stage 2, which its Run waits for)
// and the others background.late (after stage 2, in the background; nothing
// waits for them). Without a group the whole list is stage 2 (a page that only
// has Checks).
const test = require('node:test'), assert = require('node:assert/strict');
const W = require('./helpers/worker.cjs');

function documentWith(text, readyState = 'complete') {
  const listeners = [];
  const doc = {
    readyState,
    getElementById: id => (id === 'ctm-python-preload' && doc.element ? {textContent: doc.element} : null),
    addEventListener: (type, fn) => listeners.push({type, fn}),
    element: text,
    fire() { doc.readyState = 'interactive'; for (const l of listeners.splice(0)) l.fn(); },
  };
  return doc;
}
const sent = (page, n = 0) => page.workers[n].posted.find(m => m.type === 'init').config.background;
const OPTIONS = {indexURL: 'http://local/pyodide/', workerURL: 'http://local/worker-core.js'};
const JSON_LIST = JSON.stringify({v: 1, release: '0.28.3', packages: ['numpy', 'sympy', 'Pillow'], groups: {'pyodide-interaktiv': ['numpy', 'Pillow'], other: ['sympy']}});

test('the page worker adds the page\'s packages to stage 2, minus what the start names (a page that only has Checks)', async () => {
  const page = W.pageContext({document: documentWith(JSON_LIST)});
  page.CTMWorker.page({...OPTIONS, background: {packages: ['pyodide_http', 'micropip', 'numpy'], run: 'PATCH'}});
  assert.deepEqual(JSON.parse(JSON.stringify(sent(page))), {packages: ['pyodide_http', 'micropip', 'numpy'], run: 'PATCH', optional: ['sympy', 'Pillow']});
});

test('H1: a component that names its group gets that group in stage 2 (optional) and the others late', async () => {
  const page = W.pageContext({document: documentWith(JSON_LIST)});
  page.CTMWorker.page({...OPTIONS, pagePackages: 'pyodide-interaktiv', background: {packages: ['pyodide_http', 'micropip'], run: 'PATCH'}});
  assert.deepEqual(JSON.parse(JSON.stringify(sent(page))), {packages: ['pyodide_http', 'micropip'], run: 'PATCH', optional: ['numpy', 'Pillow'], late: ['sympy']});
  const unknown = W.pageContext({document: documentWith(JSON_LIST)});
  unknown.CTMWorker.page({...OPTIONS, pagePackages: 'nobody'});
  assert.deepEqual(JSON.parse(JSON.stringify(sent(unknown))), {late: ['numpy', 'sympy', 'Pillow']}, 'a group the list does not know: everything is late');
  const older = W.pageContext({document: documentWith(JSON.stringify({v: 1, packages: ['numpy']}))});
  older.CTMWorker.page({...OPTIONS, pagePackages: 'pyodide-interaktiv'});
  assert.deepEqual(JSON.parse(JSON.stringify(sent(older))), {late: ['numpy']}, 'a list without groups: a group that is not in it holds nothing');
});

test('a start without background still gets the page\'s packages (a page of py-exercise or math-exercise only)', async () => {
  const page = W.pageContext({document: documentWith(JSON_LIST)});
  page.CTMWorker.page(OPTIONS);
  assert.deepEqual(JSON.parse(JSON.stringify(sent(page))), {optional: ['numpy', 'sympy', 'Pillow']});
});

test('H1: the page-wide setting of the component with the Run buttons wins over the option of whichever component starts the worker', async () => {
  const wide = W.pageContext({document: documentWith(JSON_LIST)});
  wide.__ctmPagePackages = 'pyodide-interaktiv';
  wide.CTMWorker.page(OPTIONS);   // an exercise starts the worker first
  assert.deepEqual(JSON.parse(JSON.stringify(sent(wide))), {optional: ['numpy', 'Pillow'], late: ['sympy']});
  const off = W.pageContext({document: documentWith(JSON_LIST)});
  off.__ctmPagePackages = false;   // preload-packages: true or false of pyodide-interaktiv: no list
  off.CTMWorker.page(OPTIONS);
  assert.deepEqual(JSON.parse(JSON.stringify(sent(off))), {});
});

test('pagePackages: false (preload-packages: false) and a private worker get none; no list, no change', async () => {
  const off = W.pageContext({document: documentWith(JSON_LIST)});
  off.CTMWorker.page({...OPTIONS, pagePackages: false, background: {}});
  assert.deepEqual(JSON.parse(JSON.stringify(sent(off))), {});
  const privateWorker = W.pageContext({document: documentWith(JSON_LIST)});
  privateWorker.CTMWorker.start({...OPTIONS, publish: false, background: {packages: ['micropip']}});
  assert.deepEqual(JSON.parse(JSON.stringify(sent(privateWorker))), {packages: ['micropip']});
  const none = W.pageContext({document: documentWith(null)});
  none.CTMWorker.page({...OPTIONS, background: {packages: ['micropip']}});
  assert.deepEqual(JSON.parse(JSON.stringify(sent(none))), {packages: ['micropip']});
  const broken = W.pageContext({document: documentWith('{not json')});
  broken.CTMWorker.page(OPTIONS);
  assert.deepEqual(JSON.parse(JSON.stringify(sent(broken))), {});
  const noDocument = W.pageContext();
  noDocument.CTMWorker.page(OPTIONS);
  assert.deepEqual(JSON.parse(JSON.stringify(sent(noDocument))), {});
});

test('a worker asked for while the page is still parsed waits for the list, and only then; a page that is done does not wait', async () => {
  const doc = documentWith(null, 'loading');
  const page = W.pageContext({document: doc});
  page.CTMWorker.page(OPTIONS);
  await W.tick();
  assert.equal(page.workers[0].posted.length, 0, 'no init before the document is parsed');
  doc.element = JSON_LIST;
  doc.fire();
  await W.tick();
  assert.deepEqual(JSON.parse(JSON.stringify(sent(page))), {optional: ['numpy', 'sympy', 'Pillow']});
  const early = W.pageContext({document: documentWith(JSON_LIST, 'loading')});
  early.CTMWorker.page(OPTIONS);
  assert.deepEqual(JSON.parse(JSON.stringify(sent(early))), {optional: ['numpy', 'sympy', 'Pillow']}, 'a list already in the document needs no wait');
});

test('the notebook does not preload private exercise imports, but keeps shared ones', () => {
  const list = {packages:['numpy', 'scipy', 'matplotlib', 'pandas', 'sympy'], groups:{
    'pyodide-interaktiv':['numpy'], 'py-exercise-1':['NumPy','scipy','matplotlib'],
    'math-exercise-two':['pandas','sympy'], other:['Pandas']
  }};
  const page = W.pageContext({document:documentWith(JSON.stringify(list))});
  page.CTMWorker.page({...OPTIONS, pagePackages:'pyodide-interaktiv'});
  assert.deepEqual(JSON.parse(JSON.stringify(sent(page))), {optional:['numpy'], late:['pandas']});
});
