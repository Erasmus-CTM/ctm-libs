// NOTICE (no behaviour): every vendored or derived file is listed with its upstream copyright line, and the
// licence texts that the upstream licences require are shipped (LICENSES/, vendor folders).
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const notice = read('NOTICE').replace(/\s+/g, ' ');

test('NOTICE lists each vendored or derived file with the upstream copyright line', () => {
  const entries = [
    ['_extensions/ctm-libs/runtime/coi-serviceworker.js', 'Copyright (c) 2021 Guido Zuidhof'],
    ['_extensions/ctm-libs/ui/vendor/sortable.min.js', 'Copyright (c) 2019 All contributors to Sortable'],
    ['_extensions/ctm-libs/feedback/anthropic-sdk.js', 'Copyright 2023 Anthropic, PBC.'],
    ['tests/fixtures/monaco-0.46/loader.js', 'Copyright (c) 2016 - present Microsoft Corporation']
  ];
  for (const [file, line] of entries) {
    assert.ok(fs.existsSync(path.join(ROOT, file)), file);
    assert.ok(notice.includes(file), file + ' is not in NOTICE');
    assert.ok(notice.includes(line), line + ' is not in NOTICE');
  }
});

test('the licence text of every vendored or bundled package is shipped with its copyright line', () => {
  const texts = {
    'LICENSES/coi-serviceworker-MIT.txt': ['Copyright (c) 2021 Guido Zuidhof', 'Permission is hereby granted'],
    'LICENSES/opentelemetry-api-Apache-2.0.txt': ['Apache License', 'Version 2.0, January 2004'],
    'LICENSES/standardwebhooks-MIT.txt': ['Copyright (c) 2023 Standard Webhooks', 'Permission is hereby granted'],
    'LICENSES/stablelib-base64-MIT.txt': ['Copyright (C) 2016 Dmitry Chestnykh', 'Permission is hereby granted'],
    'LICENSES/fast-sha256-Unlicense.txt': ['free and unencumbered software'],
    '_extensions/ctm-libs/ui/vendor/sortable.LICENSE': ['Copyright (c) 2019 All contributors to Sortable', 'Permission is hereby granted'],
    '_extensions/ctm-libs/feedback/anthropic-sdk.LICENSE': ['Copyright 2023 Anthropic, PBC.', 'Apache License']
  };
  for (const [file, needles] of Object.entries(texts)) for (const needle of needles) assert.ok(read(file).includes(needle), file + ': ' + needle);
  for (const file of Object.keys(texts)) assert.ok(notice.includes(file), file + ' is not named in NOTICE');
});

test('the packages that the Anthropic SDK bundle contains are the ones NOTICE names', () => {
  const lock = JSON.parse(read('package-lock.json')).packages;
  for (const name of ['@anthropic-ai/sdk', '@opentelemetry/api', 'standardwebhooks', '@stablelib/base64', 'fast-sha256', 'sortablejs']) {
    const entry = lock['node_modules/' + name];
    assert.ok(entry, name + ' is not in package-lock.json');
    assert.ok(notice.includes(name + ' ' + entry.version), name + ' ' + entry.version + ' is not in NOTICE');
  }
});
