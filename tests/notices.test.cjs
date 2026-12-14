// NOTICE (no behaviour): every vendored or derived file is listed with its upstream copyright line, and the
// licence texts that the upstream licences require are shipped INSIDE the extension folder (`quarto add` copies only that
// folder, and pyodide-interaktiv's generated copy is that folder): _extensions/ctm-libs/NOTICE, LICENSES/, vendor folders.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const EXT = '_extensions/ctm-libs/';
const notice = read(EXT + 'NOTICE').replace(/\s+/g, ' ');
const repoNotice = read('NOTICE').replace(/\s+/g, ' ');

test('NOTICE lists each vendored or derived file with the upstream copyright line', () => {
  const entries = [
    ['runtime/coi-serviceworker.js', 'Copyright (c) 2021 Guido Zuidhof'],
    ['ui/vendor/sortable.min.js', 'Copyright (c) 2019 All contributors to Sortable'],
    ['feedback/anthropic-sdk.js', 'Copyright 2023 Anthropic, PBC.']
  ];
  for (const [file, line] of entries) {
    assert.ok(fs.existsSync(path.join(ROOT, EXT + file)), file);
    assert.ok(notice.includes(file), file + ' is not in the extension NOTICE');
    assert.ok(notice.includes(line), line + ' is not in the extension NOTICE');
  }
  // The Monaco test fixture is not shipped: the repository's NOTICE lists it.
  assert.ok(repoNotice.includes('tests/fixtures/monaco-0.46/loader.js') && repoNotice.includes('Copyright (c) 2016 - present Microsoft Corporation'));
  assert.ok(fs.existsSync(path.join(ROOT, 'tests/fixtures/monaco-0.46/loader.js')));
  assert.ok(repoNotice.includes('_extensions/ctm-libs/NOTICE') && repoNotice.includes('_extensions/ctm-libs/LICENSES/'));
});

test('the licence text of every vendored or bundled package is shipped with its copyright line', () => {
  const texts = {
    'LICENSES/coi-serviceworker-MIT.txt': ['Copyright (c) 2021 Guido Zuidhof', 'Permission is hereby granted'],
    'LICENSES/opentelemetry-api-Apache-2.0.txt': ['Apache License', 'Version 2.0, January 2004'],
    'LICENSES/standardwebhooks-MIT.txt': ['Copyright (c) 2023 Standard Webhooks', 'Permission is hereby granted'],
    'LICENSES/stablelib-base64-MIT.txt': ['Copyright (C) 2016 Dmitry Chestnykh', 'Permission is hereby granted'],
    'LICENSES/fast-sha256-Unlicense.txt': ['free and unencumbered software'],
    'ui/vendor/sortable.LICENSE': ['Copyright (c) 2019 All contributors to Sortable', 'Permission is hereby granted'],
    'LICENSES/anthropic-sdk-qs-BSD-3-Clause.txt': ['BSD 3-Clause License', 'Copyright (c) 2014, Nathan LaFreniere and other', 'Redistributions in binary form must reproduce'],
    'LICENSES/anthropic-sdk-partial-json-parser-MIT.txt': ['Copyright (c) 2017 indgov', 'Permission is hereby granted'],
    'LICENSES/anthropic-sdk-host-environment-MIT.txt': ['Copyright (c) 2015 James Messinger', 'Permission is hereby granted'],
    'LICENSES/anthropic-sdk-MIT.txt': ['MIT License below still applies', 'Copyright 2023 Anthropic, PBC.', 'Permission is hereby granted'],
    'feedback/anthropic-sdk.LICENSE': ['Copyright 2023 Anthropic, PBC.', 'Apache License']
  };
  for (const [file, needles] of Object.entries(texts)) for (const needle of needles) assert.ok(read(EXT + file).includes(needle), file + ': ' + needle);
  for (const file of Object.keys(texts)) assert.ok(notice.includes(file), file + ' is not named in NOTICE');
});

test('NOTICE names the SDK\'s internal qs and its MIT text, and the extension folder carries the AGPL LICENSE of the repository', () => {
  assert.ok(notice.includes('Copyright (c) 2014, Nathan LaFreniere and other contributors') && notice.includes('src/internal/qs'));
  assert.ok(notice.includes('LICENSES/anthropic-sdk-MIT.txt') && notice.includes('partial-json-parser 1.2.2') && notice.includes('"license": "ISC"') && notice.includes('JS-DevTools/host-environment'));
  const agpl = read(EXT + 'LICENSE');
  assert.ok(agpl.includes('GNU AFFERO GENERAL PUBLIC LICENSE') && agpl.includes('Version 3, 19 November 2007'));
  assert.equal(agpl, read('LICENSE'), 'the extension LICENSE differs from the repository LICENSE');
  assert.ok(notice.includes('LICENSE in this folder'));
});

test('NOTICE names the two runtime pieces the SDK borrowed (the line decoder and the ReadableStream polyfill) and that the SDK has no notice for them', () => {
  for (const needle of ['src/internal/decoders/line.ts', "re-implementation of httpx's `LineDecoder`", 'https://github.com/encode/httpx', 'BSD-3-Clause',
    'src/internal/shims.ts', 'stream-utils.ts', 'ReadableStream polyfill', 'MattiasBuelens/web-streams-polyfill', 'pull request 122', 'ships no separate notice'])
    assert.ok(notice.includes(needle), needle + ' is not in the extension NOTICE');
});

test('the packages that the Anthropic SDK bundle contains are the ones NOTICE names', () => {
  const lock = JSON.parse(read('package-lock.json')).packages;
  for (const name of ['@anthropic-ai/sdk', '@opentelemetry/api', 'standardwebhooks', '@stablelib/base64', 'fast-sha256', 'sortablejs']) {
    const entry = lock['node_modules/' + name];
    assert.ok(entry, name + ' is not in package-lock.json');
    assert.ok(notice.includes(name + ' ' + entry.version), name + ' ' + entry.version + ' is not in NOTICE');
  }
});

test('no licence text lies outside the extension folder, and the NOTICE of the extension names only files inside it', () => {
  assert.ok(!fs.existsSync(path.join(ROOT, 'LICENSES')), 'LICENSES/ must live in the extension folder');
  const named = notice.match(/(?:LICENSES\/|ui\/vendor\/|feedback\/)[A-Za-z0-9._-]+\.(?:txt|LICENSE)/g) || [];
  assert.ok(named.length >= 11, named.join());
  for (const file of new Set(named)) assert.ok(fs.existsSync(path.join(ROOT, EXT + file)), file + ' is named in the NOTICE but not shipped');
  for (const file of fs.readdirSync(path.join(ROOT, EXT + 'LICENSES'))) assert.ok(notice.includes('LICENSES/' + file), file + ' is shipped but not named');
});
