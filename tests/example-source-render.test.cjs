// The source panel of _filters/example-source.lua shows an exercise block as the author wrote it: the older {math-exercise}, or
// the dot form with the id, classes and attributes of the fence line. The filter runs alone here; no component is needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { JSDOM } = require('jsdom');

const quarto = process.env.QUARTO_BIN || 'quarto';
const skip = spawnSync(quarto, ['--version']).error ? 'Quarto required' : false;
// An attribute value keeps its backslashes and double quotes, each escaped with a backslash as the author writes them; a value
// that ends in a backslash still closes its quote.
const openings = ['{.math-exercise}', '{.py-exercise}', '{#q1 .math-exercise .extra key="v"}', '{math-exercise}', '{py-exercise}', '{pyodide-python}',
  String.raw`{.math-exercise label="\\alpha \"x\" C:\\dir\\"}`, String.raw`{.jsxgraph #g1 label="$\\alpha$" path="C:\\dir\\"}`];

test('the source panel shows each opening line as written', { skip }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ctm-libs-example-source-'));
  try {
    fs.mkdirSync(path.join(dir, '_filters'));
    fs.copyFileSync(path.join(__dirname, '../_filters/example-source.lua'), path.join(dir, '_filters/example-source.lua'));
    const blocks = openings.map((open, i) => '```' + open + '\nblock ' + i + '\n```\n').join('\n');
    fs.writeFileSync(path.join(dir, 'page.qmd'), '---\nengine: markdown\nformat: html\nfilters: [_filters/example-source.lua]\n---\n\n' + blocks);
    const r = spawnSync(quarto, ['render', 'page.qmd'], { cwd: dir, encoding: 'utf8', timeout: 120000 });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const dom = new JSDOM(fs.readFileSync(path.join(dir, 'page.html'), 'utf8'));
    try {
      const shown = [...dom.window.document.querySelectorAll('details.math-example-source code')].map(code => code.textContent.split('\n')[0]);
      assert.deepEqual(shown, openings.map(open => '```' + open));
    } finally { dom.window.close(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
