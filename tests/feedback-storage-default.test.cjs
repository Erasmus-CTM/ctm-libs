// The AI-feedback settings, API key included, stay in the browser tab unless the
// author or the learner chooses to remember them on the device; a configuration
// that an earlier version saved under the old fixed name is offered as an import.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');

function page(setup) {
  const w = new JSDOM('<main></main>', {url: 'https://example.invalid/course', runScripts: 'outside-only'}).window;
  if (setup) setup(w);
  for (const file of ['feedback-core.js', 'feedback-dom.js', 'ai-feedback.js']) w.eval(fs.readFileSync(path.join(C.feedback, file), 'utf8'));
  return w;
}
const KEY = 'ai-feedback-config-v2|' + encodeURIComponent('/');
const storageSelect = dialog => [...dialog.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'session') && [...s.options].some(o => o.value === 'local'));
const field = (dialog, label) => [...dialog.querySelectorAll('label')].find(l => l.textContent.trim().startsWith(label));
const press = (dialog, text) => [...dialog.querySelectorAll('button')].find(b => b.textContent === text).click();

test('without a setting the configuration is kept for this tab', () => {
  const w = page();
  try {
    assert.equal(w.AIFeedback.loadConfig().storage, 'session');
    const select = storageSelect(w.AIFeedback.buildSettings());
    assert.equal(select.value, 'session');
    assert.equal(select.selectedOptions[0].textContent, 'This tab');
  } finally { w.close(); }
});

test('a key saved with the default settings is never written to localStorage', () => {
  const w = page();
  try {
    const dialog = w.AIFeedback.buildSettings();
    const key = [...dialog.querySelectorAll('input')].find(i => /key/i.test(i.getAttribute('aria-label') || '') || /key/i.test(i.closest('label')?.textContent || ''));
    assert.ok(key, 'the key field');
    key.value = 'sk-DEFAULT-SECRET';
    press(dialog, 'Save settings');
    assert.equal(w.localStorage.length, 0);
    assert.equal(JSON.parse(w.sessionStorage.getItem(KEY)).apiKey, 'sk-DEFAULT-SECRET');
  } finally { w.close(); }
});

test('an author-set storage: local is honoured, and so is the learner choosing it', () => {
  const w = page(win => { win.__aiFeedbackConfig = {storage: 'local'}; });
  try {
    assert.equal(w.AIFeedback.loadConfig().storage, 'local');
    w.AIFeedback.saveConfig({mode: 'api', storage: 'local', apiKey: 'sk-ASKED-FOR-IT'});
    assert.equal(JSON.parse(w.localStorage.getItem(KEY)).apiKey, 'sk-ASKED-FOR-IT');
    assert.equal(w.sessionStorage.getItem(KEY), null);
  } finally { w.close(); }
});

test('a site\'s own local configuration is read, key included, and replaced when the learner saves another choice', () => {
  const w = page(win => win.localStorage.setItem(KEY, JSON.stringify({mode: 'api', baseUrl: 'https://p.invalid/v1', apiKey: 'sk-EARLIER', model: 'm', storage: 'local'})));
  try {
    const config = w.AIFeedback.loadConfig();
    assert.equal(config.hasApiKey, true);
    assert.equal('apiKey' in config, false);
    assert.equal(config.storage, 'local');
    const dialog = w.AIFeedback.buildSettings();
    assert.equal(storageSelect(dialog).value, 'local', 'the dialog shows what is stored');
    // Nothing is moved or removed until the learner saves with another choice.
    assert.notEqual(w.localStorage.getItem(KEY), null);
    storageSelect(dialog).value = 'session';
    press(dialog, 'Save settings');
    assert.equal(w.localStorage.getItem(KEY), null);
    assert.equal(JSON.parse(w.sessionStorage.getItem(KEY)).apiKey, 'sk-EARLIER');
  } finally { w.close(); }
});
