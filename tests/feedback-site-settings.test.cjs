// The AI-feedback settings (API key included) belong to one site. Sites that share a browser
// origin (another course, a preview of this one) never see each other's settings; all pages
// of one site share them. The record that earlier versions kept under one fixed name for
// every site is never read.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');

const OLD = 'ai-feedback-config-v1';
// One window stands for one browser origin: its storage is shared by every "page" that go() opens.
function origin() {
  const w = new JSDOM('<head></head><main></main>', {url: 'https://example.invalid/', runScripts: 'outside-only'}).window;
  w.AbortController = AbortController;
  for (const file of ['feedback-core.js', 'feedback-dom.js', 'ai-feedback.js']) w.eval(fs.readFileSync(path.join(C.feedback, file), 'utf8'));
  // A page at `where`; a website page carries the offset from there to the site root.
  w.go = (where, offset) => {
    w.history.pushState({}, '', where);
    w.document.head.innerHTML = offset === undefined ? '' : `<meta name="quarto:offset" content="${offset}">`;
  };
  return w;
}
const keys = (w, kind = 'localStorage') => Object.keys(w[kind]).filter(k => k.startsWith('ai-feedback'));
const save = (w, key, storage = 'local') => w.AIFeedback.saveConfig({mode: 'api', baseUrl: 'https://p.invalid/v1', model: 'm', apiKey: key, storage});

// Check the active record via browser storage. Activity code learns only
// whether a credential exists, never its value.
function activeKey(w) {
  const config = w.AIFeedback.loadConfig();
  assert.equal('apiKey' in config, false);
  const saved = JSON.parse(w[config.storage + 'Storage'].getItem(w.AIFeedback.configKey()));
  assert.equal(config.hasApiKey, !!saved?.apiKey);
  return saved?.apiKey || '';
}

test('two sites on one origin do not see each other\'s settings', () => {
  const w = origin();
  try {
    w.go('/course-a/week1/page.html', '../');
    save(w, 'sk-SITE-A');
    assert.equal(activeKey(w), 'sk-SITE-A');
    w.go('/course-b/index.html', './');
    assert.equal(activeKey(w), '', 'site B does not read the key of site A');
    save(w, 'sk-SITE-B');
    assert.equal(activeKey(w), 'sk-SITE-B');
    w.go('/course-a/index.html', './');
    assert.equal(activeKey(w), 'sk-SITE-A', 'site A still has its own');
  } finally { w.close(); }
});

test('a preview published under the site\'s path is another site', () => {
  const w = origin();
  try {
    w.go('/ctm/example.html', './');
    save(w, 'sk-PRODUCTION', 'session');
    w.go('/ctm/preview/pr-1/example.html', './');
    assert.equal(activeKey(w), '');
    save(w, 'sk-PREVIEW', 'session');
    w.go('/ctm/example.html', './');
    assert.equal(activeKey(w), 'sk-PRODUCTION', 'the preview did not change the production settings');
  } finally { w.close(); }
});

test('all pages of one site share the settings, whatever their depth', () => {
  const w = origin();
  try {
    w.go('/course-a/index.html', './');
    save(w, 'sk-SHARED');
    for (const [where, offset] of [['/course-a/', './'], ['/course-a/week1/page.html', '../'], ['/course-a/week1/deep/page.html', '../../']]) {
      w.go(where, offset);
      assert.equal(activeKey(w), 'sk-SHARED', where);
    }
    assert.equal(keys(w).length, 1, 'one record for the site');
  } finally { w.close(); }
});

test('a page without a site root uses its own folder', () => {
  const w = origin();
  try {
    w.go('/files/one.html');
    save(w, 'sk-FOLDER');
    w.go('/files/two.html');
    assert.equal(activeKey(w), 'sk-FOLDER');
    w.go('/other/one.html');
    assert.equal(activeKey(w), '');
  } finally { w.close(); }
});

test('the record under the old fixed name is not read, and a save that did not import it leaves it', () => {
  const w = origin();
  try {
    w.go('/course-a/index.html', './');
    const old = JSON.stringify({mode: 'api', baseUrl: 'https://p.invalid/v1', model: 'm', apiKey: 'sk-OLD', storage: 'local'});
    w.localStorage.setItem(OLD, old); w.sessionStorage.setItem(OLD, old);
    assert.equal(activeKey(w), '', 'not read');
    assert.equal(w.AIFeedback.loadConfig().storage, 'session');
    assert.notEqual(w.localStorage.getItem(OLD), null, 'reading changes nothing');
    save(w, 'sk-NEW', 'session');
    assert.notEqual(w.localStorage.getItem(OLD), null, 'a save that did not import it leaves it for other sites');
    assert.notEqual(w.sessionStorage.getItem(OLD), null);
    assert.equal(activeKey(w), 'sk-NEW');
    w.go('/course-b/index.html', './');
    assert.ok([...w.AIFeedback.buildSettings().querySelectorAll('button')].some(b => /earlier version/.test(b.textContent)), 'another site can still import it');
  } finally { w.close(); }
});

test('a saved record is stored under a name that carries the site root, not under the old name', () => {
  const w = origin();
  try {
    w.go('/course-a/index.html', './');
    save(w, 'sk-A');
    assert.deepEqual(keys(w), ['ai-feedback-config-v2|' + encodeURIComponent('/course-a/')]);
  } finally { w.close(); }
});

test('the capability cache is kept per site too', () => {
  const w = origin();
  try {
    w.go('/course-a/index.html', './');
    save(w, 'k', 'local');
    w.AIFeedback.getClient().saveCapability('unsupported', 'stream');
    assert.ok(!keys(w).includes('ai-feedback-capabilities-v1'), 'no fixed name');
    assert.deepEqual(keys(w).filter(k => k.includes('capabilities')), ['ai-feedback-capabilities-v2|' + encodeURIComponent('/course-a/')]);
    w.go('/course-b/index.html', './');
    save(w, 'k', 'local');
    w.AIFeedback.getClient().saveCapability('supported', 'stream');
    const record = site => Object.values(JSON.parse(w.localStorage.getItem('ai-feedback-capabilities-v2|' + encodeURIComponent(site)))).map(r => r.value);
    assert.deepEqual(record('/course-a/'), ['unsupported'], 'site A\'s record is not overwritten by site B');
    assert.deepEqual(record('/course-b/'), ['supported']);
  } finally { w.close(); }
});

test('the old record is offered as an explicit import; saving brings the key over and removes it', () => {
  const w = origin();
  try {
    w.go('/course-a/index.html', './');
    w.localStorage.setItem(OLD, JSON.stringify({mode: 'api', baseUrl: 'https://p.invalid/v1', model: 'm', apiKey: 'sk-OLD', storage: 'local'}));
    const dialog = w.AIFeedback.buildSettings();
    const buttons = [...dialog.querySelectorAll('button')];
    const importOld = buttons.find(b => /earlier version/.test(b.textContent));
    assert.ok(importOld, 'an import button for the old record');
    assert.equal(activeKey(w), '', 'nothing is used before the learner chooses');
    importOld.click();
    buttons.find(b => b.textContent === 'Save settings').click();
    assert.equal(activeKey(w), 'sk-OLD');
    assert.equal(w.localStorage.getItem(OLD), null);
    assert.deepEqual(keys(w), ['ai-feedback-config-v2|' + encodeURIComponent('/course-a/')]);
  } finally { w.close(); }
});

test('the author\'s storage-key names the site before the root path does, as for saved answers', () => {
  const w = origin();
  try {
    // Two sites with different roots but the same storage-key share; one key under a name is one record.
    w.go('/a/index.html', './'); w.__aiFeedbackConfig = {storageKey: 'linear-algebra-2027'};
    save(w, 'sk-NAMED');
    w.go('/b/deep/page.html', '../'); w.__aiFeedbackConfig = {storageKey: 'linear-algebra-2027'};
    assert.equal(activeKey(w), 'sk-NAMED');
    assert.deepEqual(keys(w), ['ai-feedback-config-v2|linear-algebra-2027']);
    // Without it the root path decides again, and a different name is another site.
    w.__aiFeedbackConfig = {storageKey: 'other-course'};
    assert.equal(activeKey(w), '');
    w.__aiFeedbackConfig = {};
    assert.equal(activeKey(w), '');
  } finally { w.close(); }
});

test('a page that has only the saved-answers manifest uses its course name too', () => {
  const w = origin();
  try {
    w.go('/a/index.html', './');
    w.document.body.insertAdjacentHTML('beforeend', '<script type="application/json" id="ctm-store-manifest">{"course":"manifest-course"}</script>');
    save(w, 'sk-MANIFEST');
    assert.deepEqual(keys(w), ['ai-feedback-config-v2|manifest-course']);
  } finally { w.close(); }
});

test('configKey() and capabilityKey() name where the current page keeps its settings', () => {
  const w = origin();
  try {
    w.go('/course-a/week1/page.html', '../');
    assert.equal(w.AIFeedback.configKey(), 'ai-feedback-config-v2|' + encodeURIComponent('/course-a/'));
    assert.equal(w.AIFeedback.capabilityKey(), 'ai-feedback-capabilities-v2|' + encodeURIComponent('/course-a/'));
    w.__aiFeedbackConfig = {storageKey: 'linear-algebra-2027'};
    assert.equal(w.AIFeedback.configKey(), 'ai-feedback-config-v2|linear-algebra-2027');
    // Seeding the record under that name is what the page then uses.
    w.localStorage.setItem(w.AIFeedback.configKey(), JSON.stringify({mode: 'api', apiKey: 'sk-SEEDED'}));
    assert.equal(activeKey(w), 'sk-SEEDED');
  } finally { w.close(); }
});
