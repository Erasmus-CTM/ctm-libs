// The texts math-exercise shows beside a wrong answer when the checker recognises a common slip (a lone e
// for Euler's number, a missing * after a variable), and when an answer is refused because it still contains
// a call the teacher forbade (forbid-calls), in every language of the catalogue.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const C = require('./helpers/ctm-libs.cjs');

const locales = path.join(C.library, 'locales');
const context = vm.createContext({console});
for (const file of ['ctm-locale.js', 'common.js', 'math-exercise.js']) vm.runInContext(fs.readFileSync(path.join(locales, file), 'utf8'), context, {filename: file});
const table = lang => context.CTMLocales.table('math-exercise', lang);

test('the hint texts in en, de and nb', () => {
  assert.equal(table('en').hintEulerE, "Write Euler's number as E or exp(…). A lone e is read as a variable.");
  assert.equal(table('en').hintMissingTimes('xsin'), 'Put * between factors. xsin is read as one variable, for example write x*sin(x).');
  assert.equal(table('de').hintEulerE, 'Schreibe die Eulersche Zahl als E oder exp(…). Ein einzelnes e wird als Variable gelesen.');
  assert.equal(table('de').hintMissingTimes('xsin'), 'Setze * zwischen die Faktoren. xsin wird als eine einzige Variable gelesen – schreibe zum Beispiel x*sin(x).');
  assert.equal(table('nb').hintEulerE, 'Skriv Eulers tall som E eller exp(…). Står e alene, blir den lest som en variabel.');
  assert.equal(table('nb').hintMissingTimes('tcos'), 'Sett * mellom faktorene. tcos blir lest som én variabel, så skriv for eksempel x*sin(x).');
});

test('the forbidden-call text names the call twice, in en, de and nb', () => {
  assert.equal(table('en').resForbiddenCall('diff'), 'Carry out diff yourself. The answer should not contain diff(…).');
  assert.equal(table('de').resForbiddenCall('integrate'), 'Führe integrate selbst aus. Die Antwort darf kein integrate(…) enthalten.');
  assert.equal(table('nb').resForbiddenCall('limit'), 'Regn ut limit selv. Svaret skal ikke inneholde limit(…).');
});

test('a Nynorsk page gets the Bokmål hint texts, which this catalogue has in place of Nynorsk', () => {
  assert.equal(table('nn').hintEulerE, table('nb').hintEulerE);
  assert.equal(table('nn').resForbiddenCall('diff'), table('nb').resForbiddenCall('diff'));
});
