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

// Bounds of a Claude reply (P01/P02), with a stream we control.
const ev = (event, data) => 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';
const start = ev('message_start', { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'c', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
const blockStart = ev('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
const delta = t => ev('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } });
const tail = ev('content_block_stop', { type: 'content_block_stop', index: 0 }) + ev('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }) + ev('message_stop', { type: 'message_stop' });
// A body we control: chunks pushed on a schedule; records cancel().
function body(chunks, { keepOpen = false, everyMs = 0 } = {}) {
  const state = { cancelled: false };
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(c) {
      state.ctl = c;
      for (const ch of chunks) { if (everyMs) await new Promise(r => setTimeout(r, everyMs)); if (state.cancelled) return; c.enqueue(enc.encode(ch)); }
      if (!keepOpen) c.close();
    },
    cancel() { state.cancelled = true; }
  });
  return { get ctl() { return state.ctl; }, state, response: () => new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } }) };
}
const boundedClient = (fetch, deps = {}) => F.createClient({ baseUrl: 'https://api.anthropic.com/v1', model: 'claude-haiku-5-5', apiKey: 'x' }, { fetch, anthropic, ...deps });
// Like a browser: aborting the request's signal errors the body.
const fetchOf = b => async (url, init) => { init.signal?.addEventListener('abort', () => { b.state.abortedBySignal = true; try { b.ctl.error(new DOMException('aborted', 'AbortError')); } catch {} }); return b.response(); };


const inTime = (promise, ms = 3000) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('hung')), ms))]);
test('Claude bounds: a silent stream ends as TIMEOUT and aborts the request', async () => {
  const b = body([start, blockStart, delta('Hi')], { keepOpen: true });
  await assert.rejects(inTime(boundedClient(fetchOf(b), { timeoutMs: 300 }).request(fixtures.writing)), e => e.code === 'TIMEOUT' && /sent nothing new/.test(e.message));
  assert.equal(b.state.abortedBySignal, true);
});
test('Claude bounds: a stream that keeps sending ends after twice the budget', async () => {
  const b = body([start, blockStart, ...Array.from({ length: 100 }, () => delta('.'))], { keepOpen: true, everyMs: 100 });
  await assert.rejects(inTime(boundedClient(fetchOf(b), { timeoutMs: 400 }).request(fixtures.writing)), e => e.code === 'TIMEOUT' && /took longer than/.test(e.message));
});
test('Claude bounds: more than 100,000 characters fail as OUTPUT_LIMIT while streaming', async () => {
  const b = body([start, blockStart, delta('a'.repeat(60000)), delta('b'.repeat(60000)), tail], { keepOpen: true });
  await assert.rejects(inTime(boundedClient(fetchOf(b)).request(fixtures.writing)), e => e.code === 'OUTPUT_LIMIT');
});
test('Claude bounds: the learner cancelling ends as ABORTED', async () => {
  const b = body([start, blockStart, delta('Hi')], { keepOpen: true });
  const ac = new AbortController();
  setTimeout(() => ac.abort(), 100);
  await assert.rejects(inTime(boundedClient(fetchOf(b)).request(fixtures.writing, { signal: ac.signal })), e => e.code === 'ABORTED');
});
test('Claude bounds: a clean close in the middle of a message is STREAM_INCOMPLETE', async () => {
  const b = body([start, blockStart, delta('Partial answer that broke off')]);
  await assert.rejects(inTime(boundedClient(fetchOf(b)).request(fixtures.writing)), e => e.code === 'STREAM_INCOMPLETE');
});
test('Claude bounds: a close before any message is STREAM_INCOMPLETE', async () => {
  const b = body([]);
  await assert.rejects(inTime(boundedClient(fetchOf(b)).request(fixtures.writing)), e => e.code === 'STREAM_INCOMPLETE');
});
test('Claude bounds: a body that ignores the abort still settles', async () => {
  const b = body([start, blockStart, delta('Hi')], { keepOpen: true });
  const ignoring = async () => b.response();
  await assert.rejects(inTime(boundedClient(ignoring, { timeoutMs: 300 }).request(fixtures.writing)), e => e.code === 'TIMEOUT');
});
test('Claude: the client does not retry by itself', async () => {
  assert.equal(F.claudeOptions('k', 'https://api.anthropic.com').maxRetries, 0);
  let calls = 0;
  const fetch = async () => { calls++; return new Response('{}', { status: 500, headers: { 'content-type': 'application/json' } }); };
  await assert.rejects(inTime(boundedClient(fetch).request(fixtures.writing)), e => e.code === 'HTTP');
  assert.equal(calls, 1);
});
