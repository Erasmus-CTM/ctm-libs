// ctm-libs pins no other Erasmus-CTM repository: its CI tests against their current main, an unmerged
// dependency branch is selected by the CTM-Review-Refs trailer, and each run logs the commits it resolved.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const ROOT = path.resolve(__dirname, '..');
const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/test.yml'), 'utf8');

test('there is no pin file for the Erasmus-CTM dependencies', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'tests/pins.json')), false);
  assert.doesNotMatch(workflow, /pins\.json|steps\.pins/);
});

test('every Erasmus-CTM checkout in test.yml follows main unless a review ref names a commit', () => {
  const lines = workflow.split('\n');
  const checkouts = lines.map((line, i) => [line, i]).filter(([line]) => /repository:\s*Erasmus-CTM\//.test(line));
  assert.ok(checkouts.length >= 2, 'ctm-checkers and the umbrella tooling');
  for (const [line, i] of checkouts) {
    const ref = lines.slice(i, i + 4).find(x => /^\s*ref:/.test(x));
    assert.ok(ref, line);
    assert.match(ref, /ref:\s*(main|\$\{\{\s*steps\.review\.outputs\['[a-z-]+'\]\s*\|\|\s*'main'\s*\}\})\s*$/, `${line.trim()} -> ${ref}`);
    assert.doesNotMatch(ref, /[0-9a-f]{40}/);
  }
});

test('a run logs the dependency commits it resolved', () => {
  assert.match(workflow, /name: Dependency commits this run resolved/);
  assert.match(workflow, /git -C _ctm-checkers-source rev-parse HEAD/);
  assert.match(workflow, /GITHUB_STEP_SUMMARY/);
});
