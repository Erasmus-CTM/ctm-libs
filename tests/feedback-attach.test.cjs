// AIFeedback.attach for components: maxHintLevel, which holds the hints at a level, afterFeedback, and where
// the keyboard focus goes after a request.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');

const COUNTER = 'ai-feedback-hints-v2|/task|one';
// math-exercise has four steps, and only the last one permits a full solution.
const task = {profile: 'mathematics', task: 'Add 2 and 3.', responses: [{id: 'answer', format: 'text', value: '6'}], feedback: {language: 'en'}};
const reply = async () => ({text: 'Look again.', format: 'markdown'});
const turn = () => new Promise(resolve => setImmediate(resolve));

// A page with one exercise. `storage` holds what sessionStorage has kept from before a reload.
function open(options = {}, storage = {}) {
  const w = new JSDOM('<button id="ask">Feedback</button><input id="other"><div id="out"></div>', {url: 'https://course.invalid/task', runScripts: 'outside-only'}).window;
  w.AbortController = AbortController;
  for (const [key, value] of Object.entries(storage)) w.sessionStorage.setItem(key, value);
  for (const file of ['feedback-core.js', 'feedback-dom.js', 'ai-feedback.js']) w.eval(fs.readFileSync(path.join(C.feedback, file), 'utf8'));
  const ask = w.document.getElementById('ask'), output = w.document.getElementById('out'), asked = [];
  const api = w.AIFeedback.attach({integration: 'math-exercise', id: 'one', button: ask, output, uiLanguage: 'en',
    getRequest: ({hintLevel}) => { asked.push(hintLevel); return task; }, ...options});
  return {w, api, ask, output, asked, other: w.document.getElementById('other'),
    hint: () => output.querySelector('.ai-feedback-hint')?.textContent,
    stored: () => w.sessionStorage.getItem(COUNTER),
    storage: () => Object.fromEntries(Object.keys(w.sessionStorage).map(key => [key, w.sessionStorage.getItem(key)]))};
}

test('maxHintLevel holds the hints at a level, and they go on from there once it allows more', async () => {
  const sent = [];
  let limit = 2;
  const page = open({maxHintLevel: () => limit, client: {request: async request => { sent.push([request.feedback.level, request.feedback.allowFullRewrite]); return reply(); }}});
  try {
    const hints = [];
    for (let i = 0; i < 4; i++) { await page.api.request(); hints.push([page.hint(), page.stored()]); }
    assert.deepEqual(hints, [['Hint 1', '1'], ['Hint 2', '2'], ['Hint 2', '2'], ['Hint 2', '2']]);
    assert.deepEqual([...new Set(page.asked)], [1, 2], 'getRequest learns the level that is held');
    limit = Infinity;
    for (let i = 0; i < 3; i++) { await page.api.request(); hints.push([page.hint(), page.stored()]); }
    assert.deepEqual(hints.slice(4), [['Hint 3', '3'], ['Hint 4', '4'], ['Hint 4', '4']]);
    assert.deepEqual(sent, [[1, false], [2, false], [2, false], [2, false], [3, false], [4, true], [4, true]]);
    limit = 3;
    await page.api.request();
    assert.deepEqual([page.hint(), page.stored(), sent.at(-1)], ['Hint 3', '3', [3, false]], 'a lower limit also takes the hints back');
  } finally { page.w.close(); }
});

test('maxHintLevel also holds after a reload, when the stored counter is at the last step', async () => {
  const before = open({client: {request: reply}});
  let storage;
  try {
    for (let i = 0; i < 4; i++) await before.api.request();
    assert.equal(before.stored(), '4');
    storage = before.storage();
  } finally { before.w.close(); }
  const free = open({client: {request: reply}}, storage);
  try {
    await free.api.request();
    assert.equal(free.hint(), 'Hint 4', 'without a limit the counter goes on');
  } finally { free.w.close(); }
  let limit = 3;
  const sent = [], held = open({maxHintLevel: () => limit, client: {request: async request => { sent.push(request.feedback.allowFullRewrite); return reply(); }}}, storage);
  try {
    await held.api.request();
    assert.deepEqual([held.hint(), held.stored(), sent], ['Hint 3', '3', [false]]);
    limit = Infinity;
    await held.api.request();
    assert.deepEqual([held.hint(), held.stored(), sent], ['Hint 4', '4', [false, true]]);
  } finally { held.w.close(); }
});

test('a level below 1 counts as 1; no level is no limit', async () => {
  for (const [value, expected] of [[0, ['Hint 1', 'Hint 1', 'Hint 1']], [-2, ['Hint 1', 'Hint 1', 'Hint 1']],
    [undefined, ['Hint 1', 'Hint 2', 'Hint 3']], [null, ['Hint 1', 'Hint 2', 'Hint 3']]]) {
    const page = open({maxHintLevel: () => value, client: {request: reply}});
    try {
      const hints = [];
      for (let i = 0; i < 3; i++) { await page.api.request(); hints.push(page.hint()); }
      assert.deepEqual(hints, expected, String(value));
    } finally { page.w.close(); }
  }
});

test('afterFeedback runs once the reply, or the request to copy, is on the page with its hint', async () => {
  for (const client of [{request: reply}, undefined]) {
    const seen = [];
    const page = open({client, afterFeedback() { seen.push([page.hint(), page.stored(), !!page.output.querySelector(client ? '.ai-feedback-body' : '.ai-feedback-prompt')]); }});
    try {
      await page.api.request();
      await page.api.request();
      assert.deepEqual(seen, [['Hint 1', '1', true], ['Hint 2', '2', true]], client ? 'reply' : 'request to copy');
    } finally { page.w.close(); }
  }
});

test('afterFeedback does not run after an error, a cancelled request or an answer that has changed', async () => {
  let runs = 0, finish, answer = '6';
  const waiting = {request: () => new Promise((resolve, reject) => { finish = {resolve, reject}; })};
  const page = open({client: waiting, afterFeedback() { runs++; }, getRequest: () => ({...task, responses: [{...task.responses[0], value: answer}]})});
  try {
    let pending = page.api.request(); await turn();
    finish.reject(new Error('No connection.')); await pending;
    assert.notEqual(page.output.textContent, '', 'the student sees the error');
    pending = page.api.request(); await turn();
    page.output.querySelector('button').click(); finish.resolve(await reply()); await pending;
    assert.equal(page.output.querySelector('.ai-feedback-body'), null, 'Cancel in the panel');
    pending = page.api.request(); await turn();
    page.api.cancel({clearOutput: true}); finish.resolve(await reply()); await pending;
    assert.equal(page.output.textContent, '', 'cancelled by the component');
    pending = page.api.request(); await turn();
    answer = '5'; finish.resolve(await reply()); await pending;
    assert.match(page.output.textContent, /changed/);
    assert.deepEqual([runs, page.stored()], [0, null]);
    pending = page.api.request(); await turn();
    finish.resolve(await reply()); await pending;
    assert.deepEqual([runs, page.stored()], [1, '1'], 'the next reply counts');
  } finally { page.w.close(); }
  const failing = open({afterFeedback() { runs++; }, getRequest() { throw new Error('Choose an answer first.'); }});
  try {
    await failing.api.request();
    assert.equal(failing.output.textContent, 'Choose an answer first.');
    assert.equal(runs, 1);
  } finally { failing.w.close(); }
});

// A browser takes the focus from a button that becomes disabled. jsdom leaves it there, so the client moves it here.
const losingFocus = (page, then = () => {}) => async () => {
  const {document} = page.w;
  assert.equal(page.ask.disabled, true);
  page.other.focus(); page.other.blur();
  assert.equal(document.activeElement, document.body);
  then();
  return reply();
};

// A click as the browser reports it: detail counts the presses of the mouse, and is 0 for a key.
async function press(page, detail) {
  page.ask.focus();
  page.ask.dispatchEvent(new page.w.MouseEvent('click', {bubbles: true, cancelable: true, detail}));
  while (page.ask.disabled) await turn();
}

test('the Feedback button gets the focus back after a reply and after an error', async () => {
  const client = {}, page = open({client});
  try {
    const {document} = page.w;
    const scrolling = [], focus = page.ask.focus;
    page.ask.focus = function (options) { scrolling.push(options?.preventScroll); return focus.call(this, options); };
    client.request = losingFocus(page);
    await press(page, 0);
    assert.equal(page.hint(), 'Hint 1');
    assert.equal(document.activeElement, page.ask);
    assert.equal(page.ask.disabled, false);
    client.request = losingFocus(page, () => { throw new Error('No connection.'); });
    await press(page, 0);
    assert.equal(document.activeElement, page.ask, 'after an error');
    assert.deepEqual(scrolling, [undefined, true, undefined, true], 'the page does not scroll');
  } finally { page.w.close(); }
});

test('the focus stays where the student has gone, and a request from elsewhere takes none', async () => {
  const client = {}, page = open({client});
  try {
    const {document} = page.w;
    client.request = losingFocus(page, () => page.other.focus());
    await press(page, 0);
    assert.equal(page.hint(), 'Hint 1');
    assert.equal(document.activeElement, page.other, 'the student moved on during the request');
    // With the focus on the button, the space bar that scrolls the page would ask again.
    client.request = losingFocus(page);
    await press(page, 1);
    assert.equal(document.activeElement, document.body, 'after a click with the mouse');
    page.other.blur();
    client.request = reply;
    await page.api.request();
    assert.equal(page.hint(), 'Hint 3');
    assert.equal(document.activeElement, document.body, 'the button did not have the focus before');
  } finally { page.w.close(); }
});

test('a held Enter key asks once', () => {
  const page = open();
  try {
    const down = options => page.ask.dispatchEvent(new page.w.KeyboardEvent('keydown', {key: 'Enter', bubbles: true, cancelable: true, ...options}));
    assert.deepEqual([down(), down({repeat: true}), down({repeat: true, key: 'Tab'})], [true, false, true], 'false: the browser does not click');
    page.api.dispose();
    assert.equal(down({repeat: true}), true);
  } finally { page.w.close(); }
});

test('cancel with keepOutput leaves a reply on the page whose formulas are still being typeset, and it counts as a hint', async () => {
  let runs = 0, rendered = 0;
  const page = open({client: {request: async () => ({text: 'What is $x$?', format: 'markdown'})}, afterFeedback() { runs++; }, afterRender() { rendered++; }});
  try {
    let typeset;
    page.w.AIFeedback.typesetFeedback = () => new Promise(resolve => { typeset = resolve; });
    const ask = async act => { const pending = page.api.request(); while (!typeset) await turn(); act(); typeset(); typeset = null; await pending; };
    await ask(() => page.api.cancel({keepOutput: true}));
    assert.match(page.output.textContent, /^Hint 1What is/);
    assert.deepEqual([page.stored(), runs, rendered], ['1', 1, 0]);
    // A reply that is taken away does not count.
    await ask(() => page.api.cancel({clearOutput: true}));
    assert.deepEqual([page.output.textContent, page.stored()], ['', '1']);
    await ask(() => page.api.cancel());
    assert.deepEqual([page.output.textContent, page.stored()], ['Feedback cancelled.', '1']);
    await ask(() => page.api.reset());
    assert.deepEqual([page.output.textContent, page.stored()], ['', null], 'a reset starts again');
    await ask(() => {});
    assert.deepEqual([page.hint(), rendered], ['Hint 1', 1]);
    page.api.cancel({keepOutput: true}); page.api.cancel();
    assert.deepEqual([page.hint(), page.stored()], ['Hint 1', '1'], 'nothing is on its way any more');
  } finally { page.w.close(); }
});

test('reset with keepOutput starts the hints again and leaves the reply, and a request on its way, alone', async () => {
  let finish;
  const page = open({client: {request: () => new Promise(resolve => { finish = resolve; })}});
  const ask = async act => { const pending = page.api.request(); await turn(); act?.(); finish(await reply()); await pending; };
  try {
    await ask();
    await ask(() => page.api.reset('run', {keepOutput: true}));
    assert.equal(page.hint(), 'Hint 2');
    page.api.reset('run', {keepOutput: true});
    assert.deepEqual([page.hint(), page.stored()], ['Hint 2', null]);
    await ask();
    assert.equal(page.hint(), 'Hint 1');
  } finally { page.w.close(); }
});

test('the settings button and the notices take the colour of the page into theirs', () => {
  const css = fs.readFileSync(path.join(C.feedback, 'ai-feedback.css'), 'utf8');
  for (const name of ['.ai-feedback-gear', '.ai-feedback-notice']) assert.match(css, new RegExp('\\' + name + ' \\{[^}]*color: color-mix\\(in srgb, #\\w+ 40%, currentColor\\)'), name);
});

test('the request to copy takes the focus, so the keys can scroll it', async () => {
  const page = open();
  try {
    await page.api.request();
    const {document} = page.w, prompt = page.output.querySelector('.ai-feedback-prompt');
    assert.equal(prompt.getAttribute('tabindex'), '0', 'the Tab key reaches it');
    prompt.focus();
    assert.equal(document.activeElement, prompt);
    prompt.blur();
    // Without access to the clipboard, Copy moves to the text, where the student can select it.
    Object.defineProperty(page.w.navigator, 'clipboard', {value: {writeText: async () => { throw new Error('denied'); }}, configurable: true});
    prompt.nextElementSibling.click(); await turn();
    assert.equal(document.activeElement, prompt);
  } finally { page.w.close(); }
});

test('the focus ring shows on the request to copy, and its background lets a dark page through', () => {
  const css = fs.readFileSync(path.join(C.feedback, 'ai-feedback.css'), 'utf8');
  assert.match(css, /\.ai-feedback-prompt:focus-visible[^{}]*\{ outline: 3px solid/);
  // The text has the colour of the page, so an opaque light box would hide it on a dark page.
  for (const name of ['.ai-feedback-prompt', '.ai-feedback-context']) {
    const rule = css.split('\n').find(line => line.startsWith(name + ' ') || line.startsWith(name + ','));
    const alpha = rule.match(/background: rgb\(\d+ \d+ \d+ \/ (\d+)%\)/);
    assert.ok(alpha && Number(alpha[1]) <= 15, rule);
    assert.doesNotMatch(rule, /[{;] *color:/, rule);
  }
});
