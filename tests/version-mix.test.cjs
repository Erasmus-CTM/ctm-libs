// One CTM installation per page. Two ctm-libs installations of different
// versions or files stop the page (ctm.lua), and so does an older ai-feedback (0.8)
// whose loader registered itself before ctm-libs (legacy registration).
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const C = require('./helpers/ctm-libs.cjs');
const skip = C.hasQuarto ? false : 'Quarto required';
// The installed version, as a pattern: these tests must not break at each release.
const V = C.version().replace(/\./g, '\\.');

function project(otherVersion) {
  const dir = C.tempdir('feedback-mix-');
  C.install(dir);
  // A second ctm-libs installation under an owner folder.
  const other = C.install(dir, {owner: 'other'});
  C.setVersion(path.join(other, 'ctm-libs'), otherVersion);
  // A second filter that loads the other installation, as an older component's loader would.
  C.write(dir, {
    'consumer.lua': 'local api = dofile(pandoc.path.join({pandoc.path.directory(PANDOC_SCRIPT_FILE), "_extensions", "other", "ctm-libs", "lua", "ctm.lua"}))\nreturn {}\n',
    'page.qmd': '---\ntitle: t\nfilters: [ctm-libs, consumer.lua]\n---\n\n::: {.ai-feedback}\nWrite.\n:::\n',
  });
  return dir;
}

test('the ctm-libs filter and another installation with a different version stop the page', {skip}, () => {
  const dir = project('9.9.9');
  try {
    const r = C.render(dir, ['page.qmd']);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, new RegExp(`This page combines two CTM installations: .*\\(${V}\\) and .*other.ctm-libs \\(9\\.9\\.9\\)`, 's'));
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

// The stop names the owner folder to remove when one of the two is a separately added copy
// (`_extensions/<owner>/ctm-libs`, what `quarto add Erasmus-CTM/ctm-libs` installs), and the
// package's migration command when the package is installed. One message, whatever the order.
const SEP = '[/\\\\]';
const REMOVE = owner => new RegExp(`or remove the separately added copies in [^\\n]*_extensions${SEP}${owner}\\.`);
const MIGRATE = '`python3 _extensions/ctm-assessment/migrate-project.py` (Windows: `py`) moves all old copies aside; `--undo` brings them back.';

function withMigration(dir) {
  // What the package installs next to its manifest since the migration command exists.
  C.installPackage(dir);
  C.write(dir, {'_extensions/ctm-assessment/migrate-project.py': '# stand-in\n'});
}

test('the stop names the owner folder as the one to remove, whichever installation came first', {skip}, () => {
  for (const filters of ['ctm-libs, consumer.lua', 'consumer.lua, ctm-libs']) {
    const dir = project('9.9.9');
    try {
      C.write(dir, {'page.qmd': `---\ntitle: t\nfilters: [${filters}]\n---\n\n::: {.ai-feedback}\nWrite.\n:::\n`});
      const r = C.render(dir, ['page.qmd']);
      assert.notEqual(r.status, 0, filters);
      assert.match(r.stderr, new RegExp(`This page combines two CTM installations: .*other${SEP}ctm-libs`, 's'), filters);
      assert.match(r.stderr, REMOVE('other'), filters);
      assert.match(r.stderr, /List only ctm-assessment in filters, or remove the separately added copies in /, filters);
      assert.equal(r.stderr.match(/combines two CTM installations/g).length, 1, 'one message');
    } finally { fs.rmSync(dir, {recursive: true, force: true}); }
  }
});

test('with the package installed the stop names the migration command; without it, not', {skip}, () => {
  const dir = project('9.9.9');
  try {
    let r = C.render(dir, ['page.qmd']);
    assert.notEqual(r.status, 0);
    assert.doesNotMatch(r.stderr, /migrate-project/, 'no package, no command');
    withMigration(dir);
    r = C.render(dir, ['page.qmd']);
    assert.notEqual(r.status, 0);
    assert.ok(r.stderr.includes(MIGRATE), r.stderr);
    assert.match(r.stderr, REMOVE('other'));
    assert.equal(r.stderr.match(/combines two CTM installations/g).length, 1, 'one message');
    // A package from before the command (no script next to its manifest) is not pointed at it.
    fs.rmSync(path.join(dir, '_extensions', 'ctm-assessment', 'migrate-project.py'));
    r = C.render(dir, ['page.qmd']);
    assert.notEqual(r.status, 0);
    assert.doesNotMatch(r.stderr, /migrate-project/);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('two owner-folder copies are both listed and neither is named as the one to remove', {skip}, () => {
  const dir = C.tempdir('feedback-mix-');
  try {
    for (const owner of ['first', 'second']) C.setVersion(path.join(C.install(dir, {owner}), 'ctm-libs'), owner === 'first' ? '9.9.8' : '9.9.9');
    withMigration(dir);
    const loader = owner => `dofile(pandoc.path.join({pandoc.path.directory(PANDOC_SCRIPT_FILE), "_extensions", "${owner}", "ctm-libs", "lua", "ctm.lua"}))\nreturn {}\n`;
    C.write(dir, {
      'one.lua': loader('first'), 'two.lua': loader('second'),
      'page.qmd': '---\ntitle: t\nfilters: [one.lua, two.lua]\n---\n\nText.\n',
    });
    const r = C.render(dir, ['page.qmd']);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, new RegExp(`This page combines two CTM installations: .*first${SEP}ctm-libs \\(9\\.9\\.8\\) and .*second${SEP}ctm-libs \\(9\\.9\\.9\\)\\. List only ctm-assessment in filters, or remove the separately added copy\\.`, 's'));
    assert.ok(r.stderr.includes(MIGRATE), r.stderr);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('the same version and files from two installations renders', {skip}, () => {
  const dir = project(C.version());
  try {
    const r = C.render(dir, ['page.qmd']);
    assert.equal(r.status, 0, r.stderr);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('the same version with different files stops the page (B1)', {skip}, () => {
  const dir = project(C.version());
  try {
    const settings = path.join(dir, '_extensions', 'other', 'ctm-libs', 'lua', 'settings.lua');
    fs.appendFileSync(settings, '\n-- an edited copy\n');
    const r = C.render(dir, ['page.qmd']);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, new RegExp(`This page combines two CTM installations: .*\\(${V}\\) and .*other.ctm-libs \\(${V}, with different files\\)`, 's'));
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('the same version with a different file outside lua/ stops the page (B1)', {skip}, () => {
  for (const file of [['runtime', 'pyodide-worker.js'], ['feedback', 'feedback-core.js'], ['read-settings.ts']]) {
    const dir = project(C.version());
    try {
      fs.appendFileSync(path.join(dir, '_extensions', 'other', 'ctm-libs', ...file), '\n// an edited copy\n');
      const r = C.render(dir, ['page.qmd']);
      assert.notEqual(r.status, 0, file.join('/'));
      assert.match(r.stderr, new RegExp(`This page combines two CTM installations: .*other.ctm-libs \\(${V}, with different files\\)`, 's'), file.join('/'));
    } finally { fs.rmSync(dir, {recursive: true, force: true}); }
  }
});

test('copies that differ only by dotfiles, empty folders or CRLF line endings render (B1)', {skip}, () => {
  const crlf = file => fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/\n/g, '\r\n'));
  const edits = {
    '.DS_Store': other => { fs.writeFileSync(path.join(other, 'lua', '.DS_Store'), 'x'); fs.writeFileSync(path.join(other, '.DS_Store'), 'x'); },
    'a dot folder': other => C.write(other, {'.git/HEAD': 'ref: refs/heads/main\n'}),
    'an empty subfolder': other => { fs.mkdirSync(path.join(other, 'lua', 'old')); fs.mkdirSync(path.join(other, 'runtime', 'old', 'older'), {recursive: true}); },
    'CRLF': other => { crlf(path.join(other, 'lua', 'ui.lua')); crlf(path.join(other, 'runtime', 'pyodide-worker.js')); },
  };
  for (const [name, edit] of Object.entries(edits)) {
    const dir = project(C.version());
    try {
      edit(path.join(dir, '_extensions', 'other', 'ctm-libs'));
      const r = C.render(dir, ['page.qmd']);
      assert.equal(r.status, 0, name + ': ' + r.stderr);
    } finally { fs.rmSync(dir, {recursive: true, force: true}); }
  }
});

test('an ai-feedback 0.8 registered on the page before ctm-libs stops it with the migration message', {skip}, () => {
  const dir = C.tempdir('feedback-mix-');
  try {
    C.install(dir);
    // What ai-feedback 0.8.1's feedback-quarto.lua registers when its filter loads first.
    C.write(dir, {
      'old.lua': '_G.__ctmAiFeedbackInstallation = {path = "/old/_extensions/Erasmus-CTM/ai-feedback/feedback-quarto.lua", version = "0.8.1"}\nreturn {}\n',
      'page.qmd': '---\ntitle: t\nfilters: [old.lua, ctm-libs]\n---\n\n::: {.ai-feedback}\nWrite.\n:::\n',
    });
    const r = C.render(dir, ['page.qmd']);
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, new RegExp(`This page combines filters that use different ai-feedback versions: \\/old\\/.* \\(0\\.8\\.1\\) and .*ctm-libs.lua.feedback\\.lua \\(${V}\\)\\. AI feedback is part of CTM Assessment and of pyodide-interaktiv 1\\.9: remove ai-feedback from filters: and delete the old folder\\.`, 's'));
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});
