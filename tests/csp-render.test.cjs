// ctm-assessment: csp: true writes a Content Security Policy into the head of every HTML page, as a
// <meta http-equiv="Content-Security-Policy"> tag (lua/csp.lua). It is off by default. The policy's script-src
// lists the origins of the browser libraries in assets.json and Pyodide's, the page's MathJax or KaTeX, and
// the addresses an author gives for Pyodide and JSXGraph; with assets: local it lists none.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');
const skip = C.hasQuarto ? false : 'Quarto required';

const END = '_extensions/ctm-libs/ctm-libs-end.lua';
const runtime = fs.readFileSync(path.join(C.library, 'runtime', 'pyodide-runtime.js'), 'utf8');
const indexURL = runtime.match(/\n\s*var indexURL = '([^']+)';/)[1];
const pyVersion = indexURL.match(/\/v([^/]+)\/full\/$/)[1];
const origin = url => new URL(url).origin;

// The policy for script origins `origins` (any order), as lua/csp.lua writes it and docs/reference.md shows it.
function policy(origins) {
  const sorted = [...new Set(origins)].sort();
  return ["object-src 'none'", "base-uri 'self'", "form-action 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:" + sorted.map(o => ' ' + o).join(''),
    "worker-src 'self' blob: data:", 'connect-src * blob: data:'].join('; ');
}

// The content of every CSP meta tag of the page, with where it is: [{content, inHead}].
function policies(dir, file) {
  const dom = new JSDOM(C.html(dir, file));
  try {
    return [...dom.window.document.querySelectorAll('meta[http-equiv="Content-Security-Policy"]')]
      .map(meta => ({content: meta.getAttribute('content'), inHead: meta.parentElement === dom.window.document.head}));
  } finally { dom.window.close(); }
}

function withProject(files, run) {
  const dir = C.tempdir('ctm-csp-');
  try {
    C.install(dir);
    C.write(dir, files);
    return run(dir);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}
const config = (pages, settings) => 'project:\n  type: default\n  render: [' + pages.join(', ') + ']\nfilters: [ctm-libs, ' + END + ']\n' + settings;
const page = front => '---\ntitle: t\n' + front + '---\n\nPlain text with $x^2$.\n';

test('csp: true writes one policy in the head that lists every asset origin; without it, none', {skip}, () => withProject({
  '_quarto.yml': config(['on.qmd', 'off.qmd', 'urls.qmd'], 'ctm-assessment:\n  csp: true\n  strict: true\n'),
  'on.qmd': page(''),
  'off.qmd': page('ctm-assessment:\n  csp: false\n'),
  'urls.qmd': page('pyodide:\n  base-url: https://py.example.org/pyodide/v1/\njsxgraph:\n  src_jxg: "https://boards.example.com:8443/jsxgraphcore.js"\n'
    + 'html-math-method:\n  method: katex\n  url: https://maths.example.net/katex/\n'),
}, dir => {
  // The policy follows assets.json: one library moved to another CDN brings its origin.
  const file = path.join(dir, '_extensions/ctm-libs/assets.json');
  const table = JSON.parse(fs.readFileSync(file, 'utf8'));
  table.assets.katex.cdn = 'https://katex.example.org/npm/katex@{version}/';
  fs.writeFileSync(file, JSON.stringify(table, null, 2));
  const assets = [...Object.values(table.assets).map(entry => origin(entry.cdn.replace('{version}', entry.version))), origin(indexURL)];
  assert.ok(assets.includes('https://katex.example.org'));

  const r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /unknown option csp/);
  // Quarto's MathJax comes from jsDelivr, which the asset origins already name.
  assert.deepEqual(policies(dir, 'on.qmd'), [{content: policy(assets), inHead: true}]);
  assert.deepEqual(policies(dir, 'off.qmd'), [], 'csp: false on the page wins');
  assert.deepEqual(policies(dir, 'urls.qmd'), [{content: policy([...assets, 'https://py.example.org',
    'https://boards.example.com:8443', 'https://maths.example.net']), inHead: true}]);

  C.write(dir, {'_quarto.yml': config(['on.qmd'], '')});
  const plain = C.render(dir);
  assert.equal(plain.status, 0, plain.stderr);
  assert.deepEqual(policies(dir, 'on.qmd'), [], 'off by default');

  C.write(dir, {'_quarto.yml': config(['on.qmd'], 'ctm-assessment:\n  csp: true\n')});
  const markdown = C.render(dir, ['on.qmd', '--to', 'gfm']);
  assert.equal(markdown.status, 0, markdown.stderr);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'on.md'), 'utf8'), /Content-Security-Policy/, 'HTML only');
}));

test('csp takes true or false only', {skip}, () => withProject({
  '_quarto.yml': config(['page.qmd'], ''),
  'page.qmd': page('ctm-assessment:\n  csp: maybe\n'),
}, dir => {
  const r = C.render(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /ctm-assessment: csp must be true or false \(found maybe in page\.qmd\)/);
}));

test('with assets: local the policy names no origin outside the site', {skip}, () => withProject({
  '_quarto.yml': 'project:\n  type: default\n  render: [page.qmd]\n  resources: ["_ctm-assets/**"]\nfilters: [ctm-libs, ' + END + ']\n'
    + 'format:\n  html:\n    theme: [default, offline.scss]\nctm-assessment:\n  csp: true\n  assets: local\nai-feedback:\n  enabled: false\n',
  'offline.scss': '/*-- scss:defaults --*/\n$web-font-path: false;\n',
  'page.qmd': page(''),
  ['_ctm-assets/pyodide/' + pyVersion + '/pyodide-lock.json']: JSON.stringify({packages: {}}),
}, dir => {
  const table = JSON.parse(fs.readFileSync(path.join(C.library, 'assets.json'), 'utf8'));
  const versions = Object.fromEntries(Object.entries(table.assets).map(([name, entry]) => [name, entry.version]));
  C.write(dir, {'_ctm-assets/manifest.json': JSON.stringify({v: 1, versions: {...versions, pyodide: pyVersion}, files: {}})});
  const r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(policies(dir, 'page.qmd'), [{content: policy([]), inHead: true}]);
}));

test('a page feedback setting preserves the project Python origin', {skip}, () => withProject({
  '_quarto.yml': config(['override.qmd'], 'ctm-assessment:\n  csp: true\npyodide:\n  base-url: https://py.example.org/full/\n'),
  'override.qmd': page('pyodide:\n  feedback: false\n'),
}, dir => {
  const result = C.render(dir);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(policies(dir, 'override.qmd')[0].content.includes('https://py.example.org'));
}));
