// Fixtures of the drag-and-drop widget's browser tests (tests/browser/parsons.mjs): a small server for the library's files (and KaTeX from
// node_modules, when it is installed) and the pages: the plain one (pointer, keyboard), the plain one after an AMD loader, and the phone
// one (ordering with long text and a formula, grouping, matching, clone, a locked answer).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LIB = path.join(ROOT, '_extensions', 'ctm-libs');
export const KATEX = path.join(ROOT, 'node_modules', 'katex', 'dist');
export const hasKatex = fs.existsSync(path.join(KATEX, 'katex.min.js'));
const TYPES = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf'};

export const PAGE = `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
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

// The plain page with an AMD loader before Sortable.js, as Monaco's vs/loader.js leaves one on a page with a Python editor: a global
// define with define.amd. Every call to it is counted; a UMD library that registers itself there sets no global.
const LOADER = '<script>window.amdCalls = 0; window.define = function () { window.amdCalls += 1; }; window.define.amd = {};</script>';
export const AMD = PAGE.replace('<script src="/ui/vendor/sortable.min.js">', LOADER + '<script src="/ui/vendor/sortable.min.js">');
if (AMD === PAGE) throw new Error('parsons-fixture: the AMD page has no loader');

// The phone page. `?lang=en` for the English texts; the widgets are in blocks of their own so that a test can size or hide one.
export const LONG = 'Supercalifragilisticexpialidocious-unbrokenwordthatisfarlongerthanaphonescreenisbroadenough-0123456789';
export const MOBILE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Parsons on a phone</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/ui/ctm-parsons-input.css">
${hasKatex ? '<link rel="stylesheet" href="/katex/katex.min.css"><script src="/katex/katex.min.js"></script>' : ''}
<style>body{font:16px/1.4 sans-serif;margin:0 16px 2rem}h2{font-size:1.1rem;margin:1.2rem 0 .3rem}body.dark-page{background:#111;color:#eee}</style>
<script>if (/[?&]page=dark/.test(location.search)) addEventListener('DOMContentLoaded', function () { document.body.classList.add('dark-page'); });</script>
<script src="/locales/ctm-locale.js"></script><script src="/locales/parsons.js"></script></head><body>
<h2>Ordering</h2><div id="proof"></div>
<h2>Grouping</h2><div id="group"></div>
<h2>Matching</h2><div id="grid"></div>
<h2>Clone</h2><div id="clone"></div>
<h2>Locked</h2><div id="locked"></div>
<script src="/ui/vendor/sortable.min.js"></script><script src="/ui/ctm-parsons-input.js"></script>
<script>
  var lang = new URLSearchParams(location.search).get('lang') || 'en';
  window.changes = {};
  // Formulas go through KaTeX, as a host does it in renderContent; the words for a screen reader are set before.
  function content(el, text, role) {
    var m = /^\\$(.+)\\$$/.exec(text);
    if (m && window.katex) { el.setAttribute('data-text', m[1]); window.katex.render(m[1], el, {throwOnError: false}); } else el.textContent = text;
  }
  function make(id, spec, extra) {
    window.changes[id] = [];
    return ParsonsInput.create(Object.assign({labels: CTMLocales.table('parsons', lang), animation: 0, renderContent: content,
      onChange: function (event) { window.changes[id].push({kind: event.kind, json: event.value.json}); }}, extra || {}))
      .mount(document.getElementById(id), Object.assign({name: id}, spec));
  }
  var proofItems = [
    {key: 'a', text: 'Assume n is even.'},
    {key: 'b', text: 'Then n = 2k for some integer k, and so the square of n is a multiple of four, which is even in particular.'},
    {key: 'c', text: ${JSON.stringify('$n^2 = (2k)^2 = 4k^2 = 2(2k^2)$')}},
    {key: 'd', text: ${JSON.stringify('$a_1+a_2+a_3+a_4+a_5+a_6+a_7+a_8+a_9+a_{10}+a_{11}+a_{12}+a_{13}+a_{14}+a_{15}=\\sum_{i=1}^{15} a_i$')}},
    {key: 'e', text: ${JSON.stringify(LONG)}}
  ];
  var small = ['a', 'b', 'c', 'd'].map(function (key, i) { return {key: key, text: ['2', '7', '10', '3'][i]}; });
  window.editors = {
    proof: make('proof', {mode: 'proof', items: proofItems}),
    group: make('group', {columns: 2, headers: ['Even', 'Odd'], items: small}),
    grid: make('grid', {columns: 2, rows: 2, headers: ['Function', 'Derivative'], items: [{key: 'f1', text: 'x^2'}, {key: 'f2', text: 'sin x'}, {key: 'd1', text: '2x'}, {key: 'd2', text: 'cos x'}]}),
    clone: make('clone', {mode: 'proof', clone: true, items: [{key: 'b', text: 'B'}, {key: 'a', text: 'A'}, {key: 'n', text: 'N'}]}),
    locked: make('locked', {mode: 'proof', readonly: true, items: [{key: 'a', text: 'Locked one'}, {key: 'b', text: 'Locked two'}]})
  };
</script></body></html>`;

export function serve() {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/') { response.writeHead(200, {'content-type': 'text/html'}); response.end(PAGE); return; }
    if (url.pathname === '/phone') { response.writeHead(200, {'content-type': 'text/html'}); response.end(MOBILE); return; }
    if (url.pathname === '/amd') { response.writeHead(200, {'content-type': 'text/html'}); response.end(AMD); return; }
    const katex = url.pathname.startsWith('/katex/');
    const root = katex ? KATEX : LIB, file = path.normalize(path.join(root, katex ? url.pathname.slice('/katex'.length) : url.pathname));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404); response.end('no'); return; }
    response.writeHead(200, {'content-type': TYPES[path.extname(file)] || 'application/octet-stream'}); response.end(fs.readFileSync(file));
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({server, origin: 'http://127.0.0.1:' + server.address().port})));
}
