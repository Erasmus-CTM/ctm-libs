// ctm.python (lua/python.lua): the Pyodide packages the page's Python imports.
// The scan on its own (plain Lua through `quarto pandoc lua`), then on rendered
// pages: components add their code, the page ends with one list.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {spawnSync} = require('node:child_process');
const C = require('./helpers/ctm-libs.cjs');
const skip = C.hasQuarto ? false : 'Quarto required';
const LUA = path.join(C.library, 'lua');

// Runs a Lua chunk that has `python` (the module with a stub of ctm) and prints JSON.
function lua(body) {
  const script = `local ctm = {path = function(...) return "${C.library}/" .. table.concat({...}, "/") end}
local python = dofile("${path.join(LUA, 'python.lua')}")(ctm)
local function sorted(set) local out = {} for k in pairs(set) do out[#out+1] = k end table.sort(out) return out end
local function show(list) print("[" .. table.concat(list, ",") .. "]") end
${body}`;
  const file = path.join(C.tempdir('ctm-python-lua-'), 'scan.lua');
  fs.writeFileSync(file, script);
  const r = spawnSync(C.quarto, ['pandoc', 'lua', file], {encoding: 'utf8'});
  fs.rmSync(path.dirname(file), {recursive: true, force: true});
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}
const scan = (...sources) => {
  const lines = sources.map(source => `show(sorted(python.scan(${JSON.stringify(source)}, {})))`).join('\n');
  return lua(lines).split('\n').map(line => line.slice(1, -1));
};

test('imports of Pyodide packages count; the standard library, js, pyodide and local modules do not', {skip}, () => {
  assert.deepEqual(scan(
    'import numpy as np, scipy.linalg as sl\nfrom sympy import symbols\nimport os, math, json',
    'print(1)\nimport helper\nfrom js import document\nimport pyodide\nfrom . import numpyish\nfrom mymodule import numpy_like',
    'import numpy\nimport numpy.linalg as la\nimport pandas as pd\nfrom PIL import Image',
  ), ['numpy,scipy,sympy', '', 'numpy,pandas,pillow']);
});

test('the dependencies are the worker\'s: matplotlib comes in with networkx, not with numpy', {skip}, () => {
  assert.deepEqual(scan('import numpy as np', 'import networkx as nx', 'import matplotlib.pyplot as plt', 'from mpl_toolkits.mplot3d import Axes3D', 'import pylab'),
    ['numpy', 'networkx', 'matplotlib', 'matplotlib', 'matplotlib']);
});

test('an import in a string, a comment, a one-line statement or a dynamic call counts (a false positive costs bytes)', {skip}, () => {
  assert.deepEqual(scan(
    'exec("import scipy")', '# needs: import sympy', 'x = 1; import networkx', 'importlib.import_module("pandas")', '__import__(\'sympy\')',
    '%matplotlib inline', 'import_module("skimage.io")', 'import matplotlib_inline',
  ), ['scipy', 'sympy', 'networkx', 'pandas', 'sympy', 'matplotlib', 'scikit-image', 'matplotlib-inline']);
});

test('names that are no import do not count: variables, attributes, prose words, test', {skip}, () => {
  assert.deepEqual(scan('numpy = 1\nnp.numpy_version\nyt = 3\nsympy_result = f(x)', 'import test\nimport time\nimport random, itertools', 'the numpy of it and scipy-like text'), ['', '', '']);
});

test('names at the end of a list, with aliases, over a line end and in parentheses', {skip}, () => {
  assert.deepEqual(scan('import os, sys, numpy as np, scipy', 'from numpy import (\n  array,\n)', 'import   sympy\n', 'import (numpy)'), ['numpy,scipy', 'numpy', 'sympy', '']);
});

test('a page that names no package has an empty list and reads neither settings nor assets (a page without Python needs none)', {skip}, () => {
  // the stub ctm has no settings and no assets: asking either would stop the chunk
  assert.equal(lua('show(python.packages())'), '[]');
});

function render(files, {mode = 'cdn', format = 'html', extra = ''} = {}, check) {
  const dir = C.tempdir('ctm-python-render-');
  try {
    C.installPackage(dir); C.install(dir);
    const filters = ['ctm-libs', 'first.lua', 'second.lua', '_extensions/ctm-libs/ctm-libs-end.lua'];
    C.write(dir, {
      '_quarto.yml': `project:\n  type: default\n${mode === 'local' ? '  resources: ["_ctm-assets/**"]\n' : ''}filters: [${filters.join(', ')}]\nctm-assessment:\n  assets: ${mode}\n${mode === 'local' ? 'format:\n  html:\n    theme: [default, offline-system.scss]\n' : ''}${extra}`,
      ...(mode === 'local' ? {'offline-system.scss': '/*-- scss:defaults --*/\n$web-font-path: false;\n'} : {}),
      'page.qmd': '---\ntitle: Python packages\n---\n\nText.\n',
      'first.lua': `local ctm = rawget(_G, '__ctmLibs')
return {{Pandoc = function(doc)
  ${files.first || ''}
  return ctm.ui.finalize(doc)
end}}`,
      'second.lua': `local ctm = rawget(_G, '__ctmLibs')
return {{Pandoc = function(doc)
  ${files.second || ''}
  return ctm.ui.finalize(doc)
end}}`,
      ...(files.more || {}),
    });
    const result = C.render(dir, ['page.qmd', '--to', format]);
    check(result, dir);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}
const listOf = html => {
  const found = [...html.matchAll(/<script type="application\/json" id="ctm-python-preload">([^<]*)<\/script>/g)];
  return found.map(m => JSON.parse(m[1]));
};

test('two components add their code; the page ends with one list of the union', {skip}, () => render({
  first: `ctm.python.add({source = "import numpy as np\\nimport matplotlib.pyplot as plt", origin = "pyodide-interaktiv:a"})`,
  second: `ctm.python.add({source = "from sympy import Symbol", origin = "math-exercise:b"})
  ctm.python.add({source = "import numpy", origin = "py-exercise:c"})
  ctm.python.add({packages = {"scipy"}})`,
}, {}, (result, dir) => {
  assert.equal(result.status, 0, result.stderr);
  const lists = listOf(fs.readFileSync(path.join(dir, 'page.html'), 'utf8'));
  assert.equal(lists.length, 1, 'one list');
  assert.deepEqual(lists[0], {v: 1, release: '0.28.3', packages: ['matplotlib', 'numpy', 'scipy', 'sympy']});
}));

test('a standalone component (no end filter) replaces its earlier list with the complete one', {skip}, () => {
  const dir = C.tempdir('ctm-python-standalone-');
  try {
    C.install(dir);
    C.write(dir, {
      '_quarto.yml': 'project:\n  type: default\nfilters: [first.lua, second.lua]\n',
      'page.qmd': '---\ntitle: t\n---\n\nText.\n',
      'first.lua': `local ctm = dofile(os.getenv('CTM_LIBS_LUA'))
return {{Pandoc = function(doc) ctm.python.add({source = "import numpy"}); return ctm.ui.finalize(doc) end}}`,
      'second.lua': `local ctm = rawget(_G, '__ctmLibs')
return {{Pandoc = function(doc) ctm.python.add({source = "import sympy"}); return ctm.ui.finalize(doc) end}}`,
    });
    const r = require('node:child_process').spawnSync(C.quarto, ['render', 'page.qmd', '--to', 'html'],
      {cwd: dir, encoding: 'utf8', env: {...process.env, CTM_LIBS_LUA: path.join(dir, '_extensions/ctm-libs/lua/ctm.lua')}});
    assert.equal(r.status, 0, r.stderr);
    const lists = listOf(fs.readFileSync(path.join(dir, 'page.html'), 'utf8'));
    assert.equal(lists.length, 1);
    assert.deepEqual(lists[0].packages, ['numpy', 'sympy']);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('component package names count when the release has them, in any spelling; others are left out', {skip}, () => render({
  first: `ctm.python.add({packages = {"NumPy", "scikit_image", "Pillow", "no-such-package", "micropip"}})`,
}, {}, (result, dir) => {
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(listOf(fs.readFileSync(path.join(dir, 'page.html'), 'utf8'))[0].packages, ['Pillow', 'micropip', 'numpy', 'scikit-image']);
}));

test('a page without Python imports of Pyodide packages, and a page in another format, get no list', {skip}, () => {
  render({first: `ctm.python.add({source = "print(1)\\nimport os"})`}, {}, (result, dir) => {
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(listOf(fs.readFileSync(path.join(dir, 'page.html'), 'utf8')), []);
  });
  render({first: `ctm.python.add({source = "import numpy"})`}, {format: 'latex'}, (result, dir) => {
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(fs.readFileSync(path.join(dir, 'page.tex'), 'utf8'), /ctm-python-preload/);
  });
});

test('local assets: only packages of the shipped subset lock count; nothing else is asked for', {skip}, () => {
  const version = '0.28.3';
  const lock = JSON.stringify({packages: {numpy: {name: 'numpy'}, micropip: {name: 'micropip'}, matplotlib: {name: 'matplotlib'}}});
  const assetsJson = JSON.parse(fs.readFileSync(path.join(C.library, 'assets.json'), 'utf8'));
  const versions = Object.fromEntries(Object.entries(assetsJson.assets).map(([k, v]) => [k, v.version]));
  versions.pyodide = version;
  render({
    first: `ctm.python.add({source = "import numpy\\nimport scipy\\nimport sympy\\nimport networkx\\nimport matplotlib"})`,
    more: {
      '_ctm-assets/manifest.json': JSON.stringify({v: 1, versions, files: {}}),
      [`_ctm-assets/pyodide/${version}/pyodide-lock.json`]: lock,
    },
  }, {mode: 'local'}, (result, dir) => {
    assert.equal(result.status, 0, result.stderr);
    const lists = listOf(fs.readFileSync(path.join(dir, 'page.html'), 'utf8'));
    assert.deepEqual(lists[0].packages, ['matplotlib', 'numpy']);
  });
});

test('the generated import map is the pinned Pyodide\'s (scripts/sync-pyodide-imports.py --check)', {skip: fs.existsSync(path.join(path.join(C.library, '..', '..'), 'node_modules/pyodide/pyodide-lock.json')) ? false : 'npm ci first'}, () => {
  const r = spawnSync('python3', ['-I', path.join(path.join(C.library, '..', '..'), 'scripts/sync-pyodide-imports.py'), '--check'], {encoding: 'utf8'});
  assert.equal(r.status, 0, r.stderr);
});

test('L1: a backslash continuation and a non-ASCII name do not hide an import', {skip}, () => {
  assert.deepEqual(scan(
    'import os, \\\n    numpy', 'import \\\n    numpy', 'from \\\n  sympy import symbols', 'import os, \\\r\n    scipy',
    'import numpy as æøå, scipy', 'import æøå, scipy', 'import numpy as Π', 'x = "a\\\nb"\nprint(x)',
  ), ['numpy', 'numpy', 'sympy', 'scipy', 'numpy,scipy', 'scipy', 'numpy', '']);
});

test('L2: a quoted string is a module only as the argument of import_module(...) or __import__(...)', {skip}, () => {
  assert.deepEqual(scan(
    'el.addEventListener("click", handler)', "name = 'river'", "label = 'yt'", 'if ext == "py": pass', 'micropip.install("sympy")',
    "x = ['numpy', 'scipy']", 'importlib.import_module("networkx.algorithms")', "import_module( 'pandas' )", "__import__(\"scipy.linalg\")",
    'f(\'numpy\')',
  ), ['', '', '', '', '', '', 'networkx', 'pandas', 'scipy', '']);
});

test('matplotlib_inline is the lock\'s matplotlib-inline', {skip}, () => {
  assert.deepEqual(scan('import matplotlib_inline.backend_inline'), ['matplotlib-inline']);
});

test('groups: the list says which packages a component\'s own code needs; no group, no groups', {skip}, () => {
  const out = lua(`
    quarto = {doc = {is_format = function() return true end}, project = {}}
    ctm.settings = {loaded = function() return false end}
    python.add({source = "import numpy", origin = "a", group = "pyodide-interaktiv"})
    python.add({source = "import scipy", origin = "b"})
    python.add({source = "import scipy\\nimport numpy", origin = "c", group = "other"})
    show(python.packages())
    show(python.group("pyodide-interaktiv"))
    show(python.group("other"))
    show(python.group("none"))`);
  assert.deepEqual(out.split('\n'), ['[numpy,scipy]', '[numpy]', '[numpy,scipy]', '[]']);
});
