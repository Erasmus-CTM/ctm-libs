// The texts py-exercise shows for a failed check() test case that has no hint of its own, in every
// language of the catalogue. They stay plain strings: py-exercise fills in {call}, {expected} and {got}
// with Python's str.format, so a misspelt or extra placeholder would stop the message.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const C = require('./helpers/ctm-libs.cjs');

const locales = path.join(C.library, 'locales');
const context = vm.createContext({console});
for (const file of ['ctm-locale.js', 'common.js', 'py-exercise.js']) vm.runInContext(fs.readFileSync(path.join(locales, file), 'utf8'), context, {filename: file});
const table = lang => context.CTMLocales.table('py-exercise', lang);
const catalogue = fs.readFileSync(path.join(locales, 'py-exercise.js'), 'utf8');
const languages = JSON.parse(catalogue.split('/*BEGIN-JSON*/')[1].split('/*END-JSON*/')[0]).$languages;
const placeholders = text => [...text.matchAll(/\{([^{}]*)\}/g)].map(m => m[1]).sort();

test('the check() texts in en, de and nb', () => {
  assert.equal(table('en').msgCheckValue, '`{call}` should give {expected}, but gave {got}.');
  assert.equal(table('en').msgCheckNone, '`{call}` gave nothing. Is a `return` missing?');
  assert.equal(table('en').msgCheckShape, '`{call}` should give a result of size {expected}, but its size is {got}.');
  assert.equal(table('de').msgCheckValue, '`{call}` sollte {expected} ergeben, ergab aber {got}.');
  assert.equal(table('de').msgCheckNone, '`{call}` hat nichts zurückgegeben. Fehlt ein `return`?');
  assert.equal(table('de').msgCheckShape, '`{call}` sollte ein Ergebnis der Größe {expected} ergeben, hat aber die Größe {got}.');
  assert.equal(table('nb').msgCheckValue, '`{call}` skulle gi {expected}, men ga {got}.');
  assert.equal(table('nb').msgCheckNone, '`{call}` ga ingenting. Mangler det en `return`?');
  assert.equal(table('nb').msgCheckShape, '`{call}` skulle gi et resultat med størrelse {expected}, men størrelsen er {got}.');
});

test('every language has exactly the placeholders py-exercise fills in', () => {
  assert.ok(languages.length >= 3);
  for (const lang of languages) {
    assert.deepEqual(placeholders(table(lang).msgCheckValue), ['call', 'expected', 'got'], `${lang} msgCheckValue`);
    assert.deepEqual(placeholders(table(lang).msgCheckShape), ['call', 'expected', 'got'], `${lang} msgCheckShape`);
    assert.deepEqual(placeholders(table(lang).msgCheckNone), ['call'], `${lang} msgCheckNone`);
  }
});

test('a Nynorsk page gets the Bokmål check() texts', () => {
  for (const key of ['msgCheckValue', 'msgCheckNone', 'msgCheckShape']) assert.equal(table('nn')[key], table('nb')[key]);
});
