// The texts py-exercise shows for a failed check() test case that has no hint of its own, in every
// language of the catalogue. They stay plain strings: py-exercise fills in {call}, {expected} and {got}.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const C = require('./helpers/ctm-libs.cjs');

const locales = path.join(C.library, 'locales');
const context = vm.createContext({console});
for (const file of ['ctm-locale.js', 'common.js', 'py-exercise.js']) vm.runInContext(fs.readFileSync(path.join(locales, file), 'utf8'), context, {filename: file});
const table = lang => context.CTMLocales.table('py-exercise', lang);

test('the check() texts in en, de and nb', () => {
  assert.equal(table('en').msgCheckValue, '`{call}` should give {expected}, but gave {got}.');
  assert.equal(table('en').msgCheckNone, '`{call}` gave nothing. Is a return missing?');
  assert.equal(table('en').msgCheckShape, '`{call}` should give {expected} values, but gave {got}.');
  assert.equal(table('de').msgCheckValue, '`{call}` sollte {expected} ergeben, ergab aber {got}.');
  assert.equal(table('de').msgCheckNone, '`{call}` hat nichts zurückgegeben. Fehlt ein return?');
  assert.equal(table('de').msgCheckShape, '`{call}` sollte {expected} Werte ergeben, ergab aber {got}.');
  assert.equal(table('nb').msgCheckValue, '`{call}` skal gi {expected}, men ga {got}.');
  assert.equal(table('nb').msgCheckNone, '`{call}` ga ingenting. Mangler det en return?');
  assert.equal(table('nb').msgCheckShape, '`{call}` skal gi {expected} verdier, men ga {got}.');
});

test('every check() text has the placeholders py-exercise fills in', () => {
  for (const lang of ['en', 'de', 'nb']) {
    for (const key of ['msgCheckValue', 'msgCheckShape']) {
      for (const name of ['{call}', '{expected}', '{got}']) assert.ok(table(lang)[key].includes(name), `${lang} ${key} ${name}`);
    }
    assert.ok(table(lang).msgCheckNone.includes('{call}'), `${lang} msgCheckNone`);
  }
});

test('a Nynorsk page gets the Bokmål check() texts', () => {
  assert.equal(table('nn').msgCheckValue, table('nb').msgCheckValue);
});
