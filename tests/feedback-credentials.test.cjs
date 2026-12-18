// Synthetic markers, an isolated document and in-memory responses only.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const {writing} = require('./fixtures.cjs');
const {feedback} = require('./helpers/ctm-libs.cjs');

const first = {baseUrl: 'https://one.invalid/v1', apiKey: 'INERT-ONE', storage: 'local', mode: 'api', model: 'chat', generatorModel: 'reasoning'};
function fixture(t) {
  const w = new JSDOM('<main></main>', {url: 'https://course.invalid/day1', runScripts: 'outside-only'}).window;
  t.after(() => w.close());
  w.AbortSignal = AbortSignal;
  w.AbortController = AbortController;
  const calls = [];
  w.fetch = async (url, options) => {
    calls.push({url, ...options});
    return {ok: true, json: async () => ({data: [{id: 'chat'}], choices: [{message: {content: 'OK'}}]})};
  };
  for (const file of ['feedback-core.js', 'feedback-dom.js', 'ai-feedback.js']) w.eval(fs.readFileSync(path.join(feedback, file), 'utf8'));
  const F = w.AIFeedback;
  const button = name => [...w.document.querySelectorAll('button')].find(b => b.textContent === name);
  const edit = (selector, value) => {
    const el = w.document.querySelector(selector);
    el.value = value;
    el.dispatchEvent(new w.Event('input', {bubbles: true}));
  };
  const password = 'input[type=password]';
  return {w, F, calls, button, edit, password, save: () => button('Save settings').click(),
    models: () => button('Fetch models').onclick(), key: () => w.document.querySelector(password).value};
}

test('activity config and password field stay redacted, provider changes drop credentials on lookup and chat', async t => {
  const {F, calls, w, edit, models, save, key, password} = fixture(t);
  F.saveConfig(first);
  F.openSettings();
  assert.equal('apiKey' in F.loadConfig(), false);
  assert.ok(!JSON.stringify(F.loadConfig()).includes(first.apiKey));
  assert.notEqual(key(), first.apiKey);
  edit('#ai-feedback-base-url', 'https://ONE.invalid:443/v1/');
  await models();
  assert.equal(calls[0].headers.Authorization, 'Bearer INERT-ONE');
  edit('#ai-feedback-base-url', 'https://two.invalid/v1');
  assert.equal(key(), '');
  await models();
  save();
  await F.getClient().request(writing);
  for (const request of calls.slice(1)) {
    assert.ok(request.url.startsWith('https://two.invalid/v1/'));
    assert.ok(!JSON.stringify(request).includes(first.apiKey));
    assert.equal(request.redirect, 'error');
  }
  assert.equal(calls.length, 3);
  F.openSettings();
  edit(password, 'INERT-TWO');
  await models();
  assert.equal(calls.at(-1).headers.Authorization, 'Bearer INERT-TWO');
  w.document.querySelector('[aria-controls=ai-feedback-base-url-menu]').click();
  w.document.querySelector('[data-value="http://localhost:11434/v1"]').click();
  await models();
  assert.equal(calls.at(-1).headers.Authorization, undefined);
  assert.equal(key(), '');
});

test('removal without a storage event rejects stale settings, client, model lookup and generation', async t => {
  const {F, w, save, models, calls} = fixture(t);
  F.saveConfig(first);
  const client = F.getClient(), generation = F.getGenerationClient();
  F.openSettings();
  w.localStorage.removeItem(F.configKey());
  assert.equal(F.loadConfig().mode, 'copy');
  await models();
  save();
  assert.equal(w.localStorage.getItem(F.configKey()), null);
  assert.match(w.document.querySelector('[role=status]').textContent, /settings changed/);
  for (const c of [client, generation]) await assert.rejects(c.request(writing), {code: 'CONFIGURATION'});
  assert.equal(calls.length, 0);
});

test('a key rotation rejects older clients, and Forget rejects retries without replaying an echoed error', async t => {
  const {w, F, button, calls} = fixture(t);
  F.saveConfig(first);
  const old = F.getClient();
  F.saveConfig({...first, apiKey: 'INERT-TWO'});
  await assert.rejects(old.request(writing), {code: 'CONFIGURATION'});
  await F.getClient().request(writing);
  assert.equal(calls[0].headers.Authorization, 'Bearer INERT-TWO');
  F.openSettings();
  let sends = 0;
  w.fetch = async () => {
    sends++;
    button('Forget saved key').click();
    return {ok: false, status: 400, text: async () => 'unsupported max_tokens INERT-TWO'};
  };
  await assert.rejects(F.getClient().request(writing), {code: 'CONFIGURATION'});
  assert.equal(sends, 1);
  assert.equal(F.loadConfig().hasApiKey, false);
  assert.doesNotMatch(JSON.stringify(w.localStorage), /INERT/);
});

test('closing the dialog discards a replacement, and a migrated record cannot be restored by a stale button', t => {
  const {w, F, key, edit, password, button, save} = fixture(t);
  w.localStorage.setItem('ai-feedback-config-v1', JSON.stringify(first));
  F.openSettings();
  const migrate = button('Use saved settings from ai-feedback (earlier version)');
  migrate.click();
  edit(password, 'INERT-DRAFT');
  button('Cancel').click();
  assert.equal(key(), '');
  save();
  assert.ok(w.localStorage.getItem('ai-feedback-config-v1'), 'cancelled import preserved');
  F.openSettings();
  migrate.click();
  save();
  assert.equal(w.localStorage.getItem('ai-feedback-config-v1'), null);
  assert.equal(migrate.isConnected, false);
  F.openSettings();
  button('Forget saved key').click();
  migrate.click();
  save();
  assert.equal(F.loadConfig().hasApiKey, false);
});

test('failed persistence keeps the legacy source and tells the learner when only page memory is available', t => {
  const {w, F, button, save} = fixture(t);
  w.localStorage.setItem('ai-feedback-config-v1', JSON.stringify(first));
  w.Storage.prototype.setItem = () => { throw new Error('quota'); };
  F.openSettings();
  button('Use saved settings from ai-feedback (earlier version)').click();
  save();
  assert.match(w.document.querySelector('[role=status]').textContent, /page only/);
  assert.ok(w.localStorage.getItem('ai-feedback-config-v1'));
  assert.equal(F.loadConfig().hasApiKey, true);
  button('Forget saved key').click();
  assert.equal(F.loadConfig().hasApiKey, false);
  assert.equal(w.localStorage.getItem(F.configKey()), null);
});

test('model lookup and feedback diagnostics do not reflect provider errors or transport exception details', async t => {
  const {w, F, models} = fixture(t);
  F.saveConfig(first);
  F.openSettings();
  for (const response of [
    async () => { throw new Error(first.apiKey); },
    async () => ({ok: false, status: 401, text: async () => first.apiKey})
  ]) {
    w.fetch = response;
    await models();
    assert.doesNotMatch(w.document.querySelector('[role=status]').textContent, /INERT/);
    await assert.rejects(F.getClient().request(writing), e => !e.message.includes(first.apiKey) && !e.cause);
  }
});

test('a failed removal stops dispatch on this page and reports the failure, even if the old record remains', async t => {
  const {w, F, calls, button} = fixture(t);
  F.saveConfig(first);
  F.openSettings();
  const proto = w.Storage.prototype;
  proto.setItem = proto.removeItem = () => { throw new Error('denied'); };
  button('Forget saved key').click();
  assert.match(w.document.querySelector('[role=status]').textContent, /Could not update or remove/);
  assert.ok(w.localStorage.getItem(F.configKey()));
  await assert.rejects(F.getClient().request(writing), {code: 'CONFIGURATION'});
  assert.equal(calls.length, 0);
});

test('forget still removes a key if writes are full but removals work', t => {
  const {w, F, button} = fixture(t);
  F.saveConfig(first);
  F.openSettings();
  w.Storage.prototype.setItem = () => { throw new Error('full'); };
  button('Forget saved key').click();
  assert.equal(w.localStorage.getItem(F.configKey()), null);
  assert.equal(F.loadConfig().hasApiKey, false);
});
