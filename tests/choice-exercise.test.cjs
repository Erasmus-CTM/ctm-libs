// What ctm-libs gives multiple choice questions (the component choice-exercise of CTM Assessment, interface
// level 6), in the browser: the shipped feedback policy with its four steps, and the texts in every language
// of the catalogue. The settings, quizzes and policy files at render time: choice-exercise-render.test.cjs.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');
const F = require('../_extensions/ctm-libs/feedback/feedback-core.js');

const NAME = 'choice-exercise';
const request = {profile: 'review', task: 'Which matrix is singular?', criteria: ['Rule of the component.'],
  responses: [{id: 'choice', label: 'Chosen answer', format: 'text', value: '- the first one'}], feedback: {language: 'nb'}};

test('the shipped policy: four steps of 120 words, and only the last one may give the solution, in 200 words', () => {
  const policy = F.resolvePolicy(NAME, 'nb', {}, {layers: []});
  assert.equal(policy['max-words'], 120);
  assert.equal(policy['max-issues'], 3);
  assert.equal(policy['allow-full-solution'], false);
  assert.equal(policy['reset-on-run'], true, 'a new check starts again at the first hint');
  assert.equal(policy.language, 'nb');
  assert.equal(policy.steps.length, 4);
  assert.deepEqual(policy.steps.map(step => step['allow-full-solution']), [undefined, undefined, undefined, true]);
  assert.deepEqual(policy.steps.map(step => step['max-words']), [undefined, undefined, undefined, 200]);
});

test('each request carries the limits of its step; further requests repeat the last step', () => {
  const steps = F.resolvePolicy(NAME, 'en', {}, {layers: []}).steps.map(step => step['step-prompt']);
  for (const [level, step, words, full] of [[1, 1, 120, false], [2, 2, 120, false], [3, 3, 120, false], [4, 4, 200, true], [9, 4, 200, true]]) {
    const applied = F.applyPolicy(NAME, request, level);
    assert.deepEqual([applied.feedback.level, applied.feedback.maxWords, applied.feedback.allowFullRewrite], [step, words, full], 'request ' + level);
    assert.equal(applied.criteria[0], 'Rule of the component.', 'the rules of the component come first');
    const prompt = F.buildPrompt(applied);
    assert.match(prompt, new RegExp('in at most ' + words + ' words'));
    assert.match(prompt, new RegExp('CURRENT HINT LEVEL: ' + step + ' OF 4'));
    assert.ok(prompt.includes(steps[step - 1]), 'the text of step ' + step);
    for (const other of steps.filter((_, i) => i !== step - 1)) assert.ok(!prompt.includes(other), 'no text of another step in request ' + level);
    assert[full ? 'match' : 'doesNotMatch'](prompt, /A complete rewrite or solution is permitted/);
    assert[full ? 'doesNotMatch' : 'match'](prompt, /Do not supply a complete rewritten response or finished solution/);
  }
});

test('the shipped base instructions protect the right answer and the options the student did not choose', () => {
  const base = F.resolvePolicy(NAME, 'en', {}, {layers: []})['base-prompt'];
  for (const rule of [/never say or imply which option is correct/, /never comment on an option the student did not choose/,
    /never rank, compare or eliminate options/, /have no letters or numbers/, /Judge the reason separately from the choice/]) assert.match(base, rule);
  assert.ok(F.buildPrompt(F.applyPolicy(NAME, request, 1)).includes(base));
});

test('a course selects its own policy for choice questions alone, or for one question', () => {
  const configuration = {
    layers: [{
      policies: {short: {'max-words': 60}, own: {'base-prompt': 'Own instructions.', steps: [{'step-prompt': 'Ask.'}]}},
      exercises: {[NAME]: {singular: {'max-words': 40}}},
    }],
    projectPolicy: {[NAME]: 'short'},
  };
  const short = F.resolvePolicy(NAME, 'en', {}, configuration);
  assert.equal(short['max-words'], 60);
  assert.equal(short.steps.length, 4, 'omitted fields are inherited');
  assert.equal(short.steps[3]['max-words'], 200, 'the limit of a step stays');
  assert.equal(F.resolvePolicy('math-exercise', 'en', {}, configuration)['max-words'], 120);
  assert.equal(F.resolvePolicy(NAME, 'en', {}, configuration, {exercise: 'singular', name: ''})['max-words'], 40);
  const own = F.resolvePolicy(NAME, 'en', {}, configuration, {exercise: 'other', name: 'own'});
  assert.equal(own['base-prompt'], 'Own instructions.');
  assert.deepEqual(own.steps, [{'step-prompt': 'Ask.'}]);
  assert.equal(own['allow-full-solution'], false, 'the permission leaves with the replaced step');
  assert.throws(() => F.resolvePolicy(NAME, 'en', {}, {layers: [{exercises: {choice: {singular: {'max-words': 40}}}}]}), /Unknown feedback integration: choice/);
});

test('the Feedback button of a choice question goes through the four hints, and a check starts again', async () => {
  const w = new JSDOM('<button>Feedback</button><div id="out"></div>', {url: 'https://course.invalid/task', runScripts: 'outside-only'}).window;
  w.AbortController = AbortController;
  for (const file of ['feedback-core.js', 'feedback-dom.js', 'ai-feedback.js']) w.eval(fs.readFileSync(path.join(C.feedback, file), 'utf8'));
  try {
    const levels = [];
    const api = w.AIFeedback.attach({integration: NAME, id: 'choice-exercise-one', button: w.document.querySelector('button'), output: w.document.getElementById('out'),
      uiLanguage: 'en', getRequest: ({hintLevel}) => { levels.push(hintLevel); return request; }});
    const shown = () => [w.document.querySelector('.ai-feedback-hint').textContent, w.document.getElementById('out').textContent.match(/in at most (\d+) words/)[1]];
    const hints = [];
    for (let i = 0; i < 5; i++) { await api.request(); hints.push(shown()); }
    assert.deepEqual(hints, [['Hint 1', '120'], ['Hint 2', '120'], ['Hint 3', '120'], ['Hint 4', '200'], ['Hint 4', '200']]);
    assert.deepEqual([...new Set(levels)].slice(0, 4), [1, 2, 3, 4], 'the component learns the step, so it can hold back the right answers');
    api.reset('run');
    await api.request();
    assert.deepEqual(shown(), ['Hint 1', '120']);
  } finally { w.close(); }
});

const locales = path.join(C.library, 'locales');
const warnings = [];
const context = vm.createContext({console: {warn: message => warnings.push(message)}});
for (const file of ['ctm-locale.js', 'common.js', NAME + '.js']) vm.runInContext(fs.readFileSync(path.join(locales, file), 'utf8'), context, {filename: file});
const L = context.CTMLocales;
const LANGUAGES = ['en', 'de', 'nb', 'nn'];
// Values from the vm context have that context's prototypes.
const plain = value => JSON.parse(JSON.stringify(value));
// The texts the component reads, in Lua or in the browser.
const KEYS = ['chooseOne', 'chooseMany', 'check', 'reset', 'correct', 'wrong', 'wrongMany', 'noteBelow', 'partial', 'needChoice',
  'markCorrect', 'markWrong', 'reasonLabel', 'reasonHelp', 'answerLabel', 'noscript'];

test('the catalogue has every text in English, German, Bokmål and Nynorsk', () => {
  assert.deepEqual(plain(L.languages(NAME)), LANGUAGES);
  const english = L.table(NAME, 'en');
  for (const lang of LANGUAGES) {
    const table = L.table(NAME, lang);
    assert.deepEqual(Object.keys(table).sort(), [...KEYS].sort(), lang);
    for (const key of KEYS) {
      const text = key === 'partial' ? table.partial(50) : table[key];
      assert.equal(typeof text, 'string', lang + '.' + key);
      assert.ok(text.trim(), lang + '.' + key);
      assert.doesNotMatch(text, /[{}]|undefined/, lang + '.' + key + ' has no open placeholder');
      if (lang !== 'en') assert.notEqual(text, key === 'partial' ? english.partial(50) : english[key], lang + '.' + key + ' is translated');
    }
  }
  assert.deepEqual(warnings, [], 'no text falls back to English');
});

test('verdicts start with the signs of the progress panel and name the credit', () => {
  for (const lang of LANGUAGES) {
    const table = L.table(NAME, lang);
    assert.match(table.correct, /^✓ /, lang);
    for (const key of ['wrong', 'wrongMany']) assert.match(table[key], /^✗ /, lang + '.' + key);
    assert.match(table.partial(67), /^½ .*\(67 %\)$/, lang);
  }
  assert.equal(L.t(NAME, 'partial', 'en', 50), '½ Partly correct (50 %)');
  assert.equal(L.t(NAME, 'partial', 'de', 50), '½ Teilweise richtig (50 %)');
  assert.equal(L.t(NAME, 'partial', 'nb', 50), '½ Delvis riktig (50 %)');
  assert.equal(L.t(NAME, 'partial', 'nn', 50), '½ Delvis rett (50 %)');
});

test('a Nynorsk page gets Nynorsk texts; other tags follow the language chain', () => {
  assert.deepEqual(['nn', 'nn-NO', 'no', 'nb-NO', 'de-CH', 'sv', 'es'].map(tag => L.resolve(NAME, tag)), ['nn', 'nn', 'nb', 'nb', 'de', 'en', 'en']);
  assert.deepEqual(LANGUAGES.map(lang => L.t(NAME, 'chooseOne', lang)), ['Choose one answer', 'Wähle eine Antwort', 'Velg ett svar', 'Vel eitt svar']);
  assert.deepEqual(LANGUAGES.map(lang => L.t(NAME, 'chooseMany', lang)),
    ['Choose all that apply', 'Wähle alle zutreffenden Antworten', 'Velg alle som passer', 'Vel alle som passar']);
  assert.deepEqual(LANGUAGES.map(lang => L.t(NAME, 'needChoice', lang)),
    ['Choose an answer first.', 'Wähle zuerst eine Antwort.', 'Velg et svar først.', 'Vel eit svar først.']);
});

test('a wrong answer to a question with several right options has its own text, and no wrong verdict gives a number', () => {
  for (const lang of LANGUAGES) {
    const table = L.table(NAME, lang);
    assert.notEqual(table.wrongMany, table.wrong, lang);
    for (const key of ['wrong', 'wrongMany', 'noteBelow']) assert.doesNotMatch(table[key], /\d/, lang + '.' + key);
  }
});
