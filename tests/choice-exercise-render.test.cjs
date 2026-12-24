// What ctm-libs gives multiple choice questions (the component choice-exercise of CTM Assessment, interface
// level 6), at render time. The probe component stands in for choice-exercise: it reads the settings,
// registers the questions and asks for the policies as the component does.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const C = require('./helpers/ctm-libs.cjs');
const F = require('../_extensions/ctm-libs/feedback/feedback-core.js');
const skip = C.hasQuarto ? false : 'Quarto required';

const NAME = 'choice-exercise';
const END = '_extensions/ctm-libs/ctm-libs-end.lua';
function withProject(files, run) {
  const dir = C.tempdir('ctm-choice-');
  try {
    C.installPackage(dir); C.install(dir); C.installProbe(dir);
    fs.writeFileSync(path.join(dir, '_extensions', 'probe', 'probe-options.lua'), 'return {api = 6}\n');
    C.write(dir, files);
    return run(dir);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
}
const project = (pages, extra = '') => 'project:\n  type: default\n  render: [' + pages.join(', ') + ']\nfilters: [ctm-libs, probe, ' + END + ']\n' + extra;
const page = (front, ...body) => '---\ntitle: t\n' + front + '---\n' + body.join('');
const settings = C.probe('settings', [
  'local s = ctm.settings',
  'return {',
  '  shuffle = s.choice("choice-exercise", "shuffle", {"true", "false", "keep-last"}) or "unset",',
  '  partial = (s.bool("choice-exercise", "partial-credit", {default = false})),',
  '  reason = s.choice("choice-exercise", "reason", {"auto", "true", "false"}) or "unset",',
  '  feedback = {s.choice("choice-exercise", "feedback", {"auto", "true", "false"})},',
  '  lang = {ctm.locale.resolve("choice-exercise")},',
  '  unknown = s.declare("choice-exercise", {"feedback", "shuffle", "partial-credit", "reason"}),',
  '}'].join('\n'));
// Registers every {.choice-registration} and {.math-registration} block as its component does.
const register = C.probe('registered', [
  'local out = {}',
  'doc.blocks:walk({CodeBlock = function(b)',
  '  local component = b.classes:includes("choice-registration") and "choice-exercise" or b.classes:includes("math-registration") and "math-exercise"',
  '  if not component then return end',
  '  local saved = ctm.ui.exercise({component = component, id = b.identifier, source = pandoc.utils.sha1(b.text):sub(1, 16), block = b, save = b.attributes.save})',
  '  out[#out + 1] = saved.save',
  'end})',
  'return out'].join('\n'));
const question = (id, attributes = '', component = 'choice') => '\n~~~{.' + component + '-registration #' + id + attributes + '}\nWhich one? (' + id + ')\n\n1. [x] this\n2. [ ] that\n~~~\n';
const manifest = html => JSON.parse(html.match(/id="ctm-store-manifest">([\s\S]*?)<\/script>/)[1]);
const policies = html => JSON.parse(html.match(/window\.__aiFeedbackPolicies = (.*?);<\/script>/s)[1]);

test('the choice-exercise section is read key by key over the project, a profile and the page', {skip}, () => withProject({
  '_quarto.yml': project(['page.qmd', 'plain.qmd'], 'choice-exercise:\n  shuffle: keep-last\n  partial-credit: true\n  reason: false\n'),
  '_quarto-spring.yml': 'choice-exercise:\n  reason: true\n',
  'page.qmd': page('ctm-assessment:\n  lang: nn\nchoice-exercise:\n  feedback: false\n  shuffle: false\n', settings),
  'plain.qmd': page('lang: de\n', settings),
}, dir => {
  const r = C.render(dir, ['--profile', 'spring']);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.stderr, /unknown option/);
  assert.deepEqual(C.probes(C.html(dir, 'page.qmd')).settings,
    {shuffle: 'false', partial: true, reason: 'true', feedback: ['false', 'page.qmd', NAME], lang: ['nn', 'nn', 'page.qmd'], unknown: []});
  const plain = C.probes(C.html(dir, 'plain.qmd')).settings;
  assert.deepEqual([plain.shuffle, plain.partial, plain.reason, plain.lang], ['keep-last', true, 'true', ['de', 'de', 'lang']]);
  assert.equal(plain.feedback[0] ?? null, null, 'no level sets feedback');
}));

test('a wrong value, and a credential, stop the render and name the key and the file', {skip}, () => withProject({
  '_quarto.yml': project(['page.qmd']),
  'page.qmd': page('choice-exercise:\n  shuffle: sometimes\n', settings),
}, dir => {
  let r = C.render(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /choice-exercise: shuffle must be .*keep-last.*sometimes.*page\.qmd/);
  C.write(dir, {'page.qmd': page('choice-exercise:\n  token: tok-1111\n', settings)});
  r = C.render(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /choice-exercise: token in page\.qmd looks like a credential\. Remove it/);
}));

test('policy files and policy: accept choice-exercise; a mistake in them stops the render', {skip}, () => withProject({
  '_quarto.yml': project(['page.qmd'], 'ai-feedback:\n  policy-files: course.yml\n  policy:\n    choice-exercise: short\n'),
  'course.yml': 'ai-feedback:\n  policies:\n    short:\n      max-words: 60\n  exercises:\n    choice-exercise:\n      singular:\n        max-words: 40\n',
  'page.qmd': page('', '\n::: {.ai-feedback}\nExplain.\n:::\n', C.probe('selection',
    'local b = pandoc.CodeBlock("x"); return ctm.feedback.selection(b, {label = "singular", ["feedback-policy"] = "short"})')),
}, dir => {
  let r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
  const html = C.html(dir, 'page.qmd'), configuration = policies(html);
  assert.equal(F.resolvePolicy(NAME, 'en', {}, configuration)['max-words'], 60);
  assert.equal(F.resolvePolicy(NAME, 'en', {}, configuration).steps.length, 4);
  assert.equal(F.resolvePolicy(NAME, 'en', {}, configuration, {exercise: 'singular', name: ''})['max-words'], 40);
  assert.equal(F.resolvePolicy('math-exercise', 'en', {}, configuration)['max-words'], 120);
  assert.deepEqual(C.probes(html).selection, {exercise: 'singular', name: 'short'});
  const course = fs.readFileSync(path.join(dir, 'course.yml'), 'utf8');
  C.write(dir, {'course.yml': course.replace('max-words: 40', 'max-words: 5')});
  r = C.render(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /exercises\.choice-exercise\.singular\.max-words/);
  C.write(dir, {'course.yml': course.replace('    choice-exercise:\n', '    choice:\n')});
  r = C.render(dir);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Unknown feedback integration: choice/);
}));

test('a quiz of choice questions alone gets a progress panel; saving follows the section and the question', {skip}, () => withProject({
  '_quarto.yml': project(['quiz.qmd', 'off.qmd', 'empty.qmd']),
  'quiz.qmd': page('', '\n## Check yourself {quiz=q}\n', question('one'), question('two'), '\n## More\n', question('three', '', 'math'), register,
    C.probe('use', 'ctm.locale.use("choice-exercise"); return true')),
  'off.qmd': page('choice-exercise:\n  save: none\nctm-assessment:\n  progress: true\n', question('one'), question('two', ' save="true"'), register),
  'empty.qmd': page('', '\n## Check yourself {quiz=q}\n\nNothing here.\n\n## More\n', question('one'), register),
}, dir => {
  let r = C.render(dir, ['quiz.qmd']);
  assert.equal(r.status, 0, r.stderr);
  let html = C.html(dir, 'quiz.qmd'), data = manifest(html);
  assert.deepEqual(data.quizzes.map(quiz => quiz.id), ['q']);
  assert.deepEqual(data.exercises.map(e => [e.component, e.id, e.quiz ?? null, e.save]),
    [[NAME, 'one', 'q', true], [NAME, 'two', 'q', true], ['math-exercise', 'three', null, true]]);
  // A new ctm-libs outdates a result that its Python graded; a choice is graded by the question's own data.
  assert.deepEqual(data.exercises.map(e => typeof e.grader), ['undefined', 'undefined', 'string']);
  assert.match(html, /class="[^"]*ctm-progress-slot[^"]*"[^>]*data-ctm-quiz="q"/);
  const v = C.version();
  for (const file of ['ctm-progress-' + v + '/ctm-progress.js', 'ctm-locale-' + NAME + '-' + v + '/' + NAME + '.js']) {
    const src = [...html.matchAll(/<script src="([^"]*)"/g)].map(m => m[1]).filter(value => value.endsWith('/' + file));
    assert.equal(src.length, 1, file);
    assert.ok(fs.existsSync(path.join(dir, src[0])), src[0]);
  }
  r = C.render(dir, ['off.qmd']);
  assert.equal(r.status, 0, r.stderr);
  html = C.html(dir, 'off.qmd'); data = manifest(html);
  assert.deepEqual(C.probes(html).registered, [false, true], 'save on the question wins over the section');
  assert.deepEqual(data.exercises.map(e => e.save), [false, true]);
  assert.equal(data.progress, true);
  r = C.render(dir, ['empty.qmd']);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /A quiz has no exercises: q/);
}));

test('a build without AI feedback names choice questions that ask for it, and keeps the shipped texts', {skip}, () => withProject({
  '_quarto.yml': project(['page.qmd'], 'choice-exercise:\n  feedback: true\n'),
  'page.qmd': page('lang: nb\n', C.probe('asked', 'local value, origin = ctm.settings.choice("choice-exercise", "feedback", {"auto", "true", "false"})\n'
    + 'return {ctm.feedback.request("choice-exercise", value == "true", "feedback: true in " .. origin), ctm.locale.text("choice-exercise", "chooseOne", "nb")}')),
}, dir => {
  let r = C.render(dir);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(C.probes(C.html(dir, 'page.qmd')).asked, [true, 'Velg ett svar']);
  r = C.render(dir, [], {CTM_FEEDBACK: 'off'});
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /AI feedback is off for this build \(CTM_FEEDBACK=off\); [Ll]eft out on this page: choice-exercise feedback \(feedback: true in _quarto\.yml\)\./);
  const html = C.html(dir, 'page.qmd');
  assert.deepEqual(C.probes(html).asked, [false, 'Velg ett svar']);
  assert.doesNotMatch(html, /feedback-core\.js|__aiFeedbackPolicies/);
}));
