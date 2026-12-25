// Translation and input help for mathematics fields.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const C = require('./helpers/ctm-libs.cjs');

const locales = path.join(C.library, 'locales');
const context = vm.createContext({console});
for (const file of ['ctm-locale.js', 'common.js', 'math-exercise.js']) vm.runInContext(fs.readFileSync(path.join(locales, file), 'utf8'), context, {filename: file});
const table = lang => context.CTMLocales.table('math-exercise', lang);

test('the hint texts in en, de and nb', () => {
  assert.equal(table('en').hintMissingTimes('xsin'), 'Put * between factors. xsin is read as one variable, for example write x*sin(x).');
  assert.equal(table('de').hintMissingTimes('xsin'), 'Setze * zwischen die Faktoren. xsin wird als eine einzige Variable gelesen – schreibe zum Beispiel x*sin(x).');
  assert.equal(table('nb').hintMissingTimes('tcos'), 'Sett * mellom faktorene. tcos blir lest som én variabel, så skriv for eksempel x*sin(x).');
});

test('the forbidden-call text names the call twice, in en, de and nb', () => {
  assert.equal(table('en').resForbiddenCall('diff'), 'Carry out diff yourself. The answer should not contain diff(…).');
  assert.equal(table('de').resForbiddenCall('integrate'), 'Führe integrate selbst aus. Die Antwort darf kein integrate(…) enthalten.');
  assert.equal(table('nb').resForbiddenCall('limit'), 'Regn ut limit selv. Svaret skal ikke inneholde limit(…).');
});

test('a Nynorsk page gets the Bokmål hint texts, which this catalogue has in place of Nynorsk', () => {
  assert.equal(table('nn').resForbiddenCall('diff'), table('nb').resForbiddenCall('diff'));
});

test('input help shows both spellings of Euler’s number and the exponential', () => {
  for (const lang of ['en', 'de', 'nb', 'nn']) {
    const rows = table(lang).legend;
    assert.match(rows.find(([symbol]) => symbol === 'e')[1], /\be\b.*\bE\b/);
    assert.match(rows.find(([symbol]) => symbol === 'e^x')[1], /e\^x.*exp\(x\)/);
    assert.equal(table(lang).hintEulerE, undefined);
  }
});
