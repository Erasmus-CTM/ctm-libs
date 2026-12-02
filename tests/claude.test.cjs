// Claude (api.anthropic.com) goes through the vendored Anthropic SDK; these
// tests drive it with a stubbed fetch that answers in the Messages API's
// streaming format.
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../_extensions/ctm-libs/feedback/feedback-core.js');
const fixtures = require('./fixtures.cjs');
const anthropic = async () => { require('../_extensions/ctm-libs/feedback/anthropic-sdk.js'); return globalThis.CTMAnthropic.Anthropic; };

function sse(text, stopReason = 'end_turn', stopDetails = null) {
  const events = [
    ['message_start', { type: 'message_start', message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-test', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ['message_delta', { type: 'message_delta', delta: { stop_reason: stopReason, stop_sequence: null, ...(stopDetails ? { stop_details: stopDetails } : {}) }, usage: { output_tokens: 5 } }],
    ['message_stop', { type: 'message_stop' }]
  ];
  return new Response(events.map(([event, data]) => 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n').join(''), { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
const apiError = (status, message) => new Response(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message } }), { status, headers: { 'content-type': 'application/json' } });
function recorder(...replies) {
  const calls = [];
  const fetch = async (url, init) => { calls.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) }); return replies.shift()(); };
  return { calls, fetch };
}
const client = (fetch, model = 'claude-haiku-5-5', extra = {}) => F.createClient({ baseUrl: 'https://api.anthropic.com/v1', model, apiKey: 'test-only', ...extra }, { fetch, anthropic });

test('Claude: the Messages API with the browser header, the key and low effort', async () => {
  const r = recorder(() => sse('Check the verb ending.'));
  assert.equal((await client(r.fetch).request(fixtures.writing)).text, 'Check the verb ending.');
  const [call] = r.calls;
  assert.equal(call.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(call.headers.get('anthropic-dangerous-direct-browser-access'), 'true');
  assert.equal(call.headers.get('x-api-key'), 'test-only');
  assert.equal(call.headers.get('authorization'), null);
  assert.ok(call.headers.get('anthropic-version'));
  assert.equal(call.body.model, 'claude-haiku-5-5');
  assert.equal(call.body.stream, true);
  assert.deepEqual(call.body.output_config, { effort: 'low' });
  assert.match(call.body.system, /Write explanations in en/);
  assert.deepEqual(call.body.messages.map(m => m.role), ['user']);
  assert.equal(call.body.fallbacks, undefined);
});

test('Claude: a base URL without /v1 reaches the same endpoint', async () => {
  const r = recorder(() => sse('Fine.'));
  await client(r.fetch, 'claude-haiku-5-5', { baseUrl: 'https://api.anthropic.com' }).request(fixtures.writing);
  assert.equal(r.calls[0].url, 'https://api.anthropic.com/v1/messages');
});

test('Claude: uploaded images become base64 image blocks', async () => {
  const r = recorder(() => sse('Readable.'));
  await client(r.fetch).request(fixtures.image);
  const parts = r.calls[0].body.messages[0].content;
  const image = parts.find(p => p.type === 'image');
  assert.equal(image.source.type, 'base64');
  assert.equal(image.source.media_type, 'image/png');
  assert.equal(image.source.data, fixtures.image.attachments[0].dataUrl.split(',')[1]);
  assert.ok(!parts.some(p => p.type === 'image_url'));
});

test('Claude: models with a refusal fallback ask for it', async () => {
  const r = recorder(() => sse('Fine.'));
  await client(r.fetch, 'claude-opus-5-5').request(fixtures.writing);
  assert.match(r.calls[0].headers.get('anthropic-beta') || '', /server-side-fallback-2026-07-01/);
  assert.equal(r.calls[0].body.fallbacks, 'default');
  assert.equal(r.calls[0].body.betas, undefined);
});

test('Claude: a model that rejects effort is asked again without it', async () => {
  const r = recorder(() => apiError(400, 'output_config.effort: not supported on this model'), () => sse('Fine.'));
  assert.equal((await client(r.fetch, 'claude-older').request(fixtures.writing)).text, 'Fine.');
  assert.ok(r.calls[0].body.output_config);
  assert.equal(r.calls[1].body.output_config, undefined);
});

test('Claude: a refusal, an API error and a missing key are reported', async () => {
  await assert.rejects(client(recorder(() => sse('', 'refusal', { type: 'refusal', category: 'cyber' })).fetch).request(fixtures.writing), e => e.code === 'REFUSAL');
  await assert.rejects(client(recorder(() => apiError(401, 'invalid x-api-key')).fetch).request(fixtures.writing), e => e.code === 'HTTP' && /API 401/.test(e.message));
  await assert.rejects(client(recorder().fetch, 'claude-haiku-5-5', { apiKey: '' }).request(fixtures.writing), e => e.code === 'CONFIGURATION');
});

test('Other providers still use chat/completions', async () => {
  const r = recorder(() => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: 'Fine.' } }] }), { status: 200 }));
  await F.createClient({ baseUrl: 'https://example.invalid/v1', model: 'custom-chat', apiKey: 'test-only' }, { fetch: r.fetch, anthropic }).request(fixtures.writing);
  assert.equal(r.calls[0].url, 'https://example.invalid/v1/chat/completions');
  assert.equal(r.calls[0].headers.get('authorization'), 'Bearer test-only');
});
