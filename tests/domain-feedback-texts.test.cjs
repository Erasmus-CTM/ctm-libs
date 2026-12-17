// The two messages math-exercise shows when an answer is refused because its domain differs from the correct answer's
// (check-domain): they name the point, in every language of the catalogue.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const C = require('./helpers/ctm-libs.cjs');

const locales = path.join(C.library, 'locales');
const context = vm.createContext({console});
for (const file of ['ctm-locale.js', 'common.js', 'math-exercise.js']) vm.runInContext(fs.readFileSync(path.join(locales, file), 'utf8'), context, {filename: file});
const table = lang => context.CTMLocales.table('math-exercise', lang);

test('the domain texts name the point in en, de and nb', () => {
  assert.equal(table('en').resDomainGap('x = 1'), 'Your answer is not defined at x = 1, but the correct answer is.');
  assert.equal(table('en').resDomainExtra('x = 1, y = 0'), 'Your answer is defined at x = 1, y = 0, but the correct answer is not.');
  assert.equal(table('de').resDomainGap('x = 1'), 'Deine Antwort ist bei x = 1 nicht definiert, die richtige Antwort aber schon.');
  assert.equal(table('de').resDomainExtra('x = 1'), 'Deine Antwort ist bei x = 1 definiert, die richtige Antwort aber nicht.');
  assert.equal(table('nb').resDomainGap('x = 1'), 'Svaret ditt er ikke definert for x = 1, men det riktige svaret er det.');
  assert.equal(table('nb').resDomainExtra('x = 1'), 'Svaret ditt er definert for x = 1, men det riktige svaret er ikke det.');
});
