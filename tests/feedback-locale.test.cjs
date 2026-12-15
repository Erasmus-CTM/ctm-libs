// The AI feedback widget shows the page language's texts from the shared catalogue chain:
// nn -> nn, nb, en; a key the language lacks comes from the next language of the chain.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require('jsdom');
const C = require('./helpers/ctm-libs.cjs');

function page(lang, withResolver = true) {
  const w = new JSDOM('<html lang="' + lang + '"><body><main></main></body></html>', {url: 'https://example.invalid/course', runScripts: 'outside-only'}).window;
  const files = [];
  if (withResolver) files.push(path.join(C.library, 'locales', 'ctm-locale.js'), path.join(C.library, 'locales', 'feedback.js'));
  for (const file of ['feedback-core.js', 'feedback-dom.js', 'ai-feedback.js']) files.push(path.join(C.feedback, file));
  for (const file of files) w.eval(fs.readFileSync(file, 'utf8'));
  return w;
}

for (const withResolver of [true, false]) {
  const how = withResolver ? 'with the shared resolver' : 'without it';
  test('a Nynorsk page shows the Nynorsk texts (' + how + ')', () => {
    const w = page('nn', withResolver);
    try {
      assert.equal(w.AIFeedback.settingsButton().title, 'KI-innstillingar');
      assert.equal(w.AIFeedback.settingsButton('nn-NO').title, 'KI-innstillingar');
      assert.equal(w.AIFeedback.settingsButton('nb').title, 'Innstillinger for KI');
    } finally { w.close(); }
  });

  test('a Bokmål page is unchanged (' + how + ')', () => {
    for (const tag of ['nb', 'no', 'nb-NO']) {
      const w = page(tag, withResolver);
      try { assert.equal(w.AIFeedback.settingsButton().title, 'Innstillinger for KI', tag); } finally { w.close(); }
    }
    const w = page('en', withResolver);
    try { assert.equal(w.AIFeedback.settingsButton().title, 'Feedback settings'); } finally { w.close(); }
  });

  test('a key missing in Nynorsk falls back to Bokmål, then English (' + how + ')', () => {
    const w = page('nn', withResolver);
    try {
      const texts = w.AIFeedback.locales;
      delete texts.nn.settings;
      assert.equal(w.AIFeedback.settingsButton().title, 'Innstillinger for KI');
      delete texts.nb.settings;
      assert.equal(w.AIFeedback.settingsButton().title, 'Feedback settings');
    } finally { w.close(); }
  });
}
