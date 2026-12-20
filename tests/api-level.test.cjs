// The table "Interface levels" in docs/api.md says what a component can rely on at each level of
// ctm.api. Its levels run 1, 2, 3, ... without a gap, and the last one is the level lua/ctm.lua reports,
// so raising ctm.api without a row (or adding a row without raising it) fails here.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const C = require('./helpers/ctm-libs.cjs');

const API_MD = path.join(C.repository, 'docs', 'api.md');
const CTM_LUA = path.join(C.library, 'lua', 'ctm.lua');

// The rows of the table under "### Interface levels": [{level, interfaces, since}].
function levelTable(markdown) {
  const start = markdown.indexOf('\n### Interface levels\n');
  assert.notEqual(start, -1, 'docs/api.md has a section "Interface levels"');
  const section = markdown.slice(start + 1).split(/\n#{2,3} /)[0];
  const rows = [];
  for (const line of section.split('\n')) {
    const match = line.match(/^\|\s*(\d+)\s*\|(.*)\|(.*)\|\s*$/);
    if (match) rows.push({level: Number(match[1]), interfaces: match[2].trim(), since: match[3].trim()});
  }
  return rows;
}

function libraryLevel(lua) {
  const match = lua.match(/^local ctm = \{[^}]*\bapi = (\d+)\}/m);
  assert.ok(match, 'lua/ctm.lua sets api in its instance table');
  return Number(match[1]);
}

test('the levels of the table run from 1 without a gap and each names its interfaces and release', () => {
  const rows = levelTable(fs.readFileSync(API_MD, 'utf8'));
  assert.ok(rows.length >= 4, 'the table has a row per level');
  rows.forEach((row, index) => {
    assert.equal(row.level, index + 1, 'row ' + (index + 1));
    assert.ok(row.interfaces.length > 0 && row.since.length > 0, 'level ' + row.level + ' names its interfaces and when it came');
  });
});

test('the highest level of the table is ctm.api', () => {
  const rows = levelTable(fs.readFileSync(API_MD, 'utf8'));
  assert.equal(rows[rows.length - 1].level, libraryLevel(fs.readFileSync(CTM_LUA, 'utf8')));
});

test('a level without a row, or a row without the level, is caught', () => {
  const markdown = fs.readFileSync(API_MD, 'utf8');
  const rows = levelTable(markdown);
  const top = rows[rows.length - 1].level;
  const lua = fs.readFileSync(CTM_LUA, 'utf8');
  assert.notEqual(libraryLevel(lua.replace(/\bapi = \d+\}/, 'api = ' + (top + 1) + '}')), top);
  const extra = markdown.replace(/(\n\| \d+ \|[^\n]*\|\n)(?!\|)/, '$1| ' + (top + 1) + ' | something new | later |\n');
  assert.equal(levelTable(extra).length, rows.length + 1);
  assert.notEqual(levelTable(extra)[rows.length].level, libraryLevel(lua));
});

test('the bootstrap documentation and the saved-answers guide point to the table', () => {
  const markdown = fs.readFileSync(API_MD, 'utf8');
  assert.match(markdown, /\[Interface levels\]\(#interface-levels\)/);
  assert.match(markdown, /\[interface level\]\(#interface-levels\) 4/);
  assert.match(fs.readFileSync(path.join(C.repository, 'docs', 'store.md'), 'utf8'), /\[interface level\]\(api\.md#interface-levels\) 3/);
  assert.doesNotMatch(markdown, /`ctm\.api` is \d+ since/, 'no sentence that names one level as the current one');
});
