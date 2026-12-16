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

test('the import button for the record of an earlier version is in the page language', () => {
  const labels = {en: 'ai-feedback (earlier version)', de: 'ai-feedback (frühere Version)', nb: 'ai-feedback (tidligere versjon)', nn: 'ai-feedback (tidlegare versjon)', es: 'ai-feedback (versión anterior)'};
  for (const [lang, label] of Object.entries(labels)) {
    const w = page(lang);
    try {
      w.localStorage.setItem('ai-feedback-config-v1', JSON.stringify({mode: 'api', apiKey: 'k'}));
      const buttons = [...w.AIFeedback.buildSettings().querySelectorAll('button')].map(b => b.textContent);
      assert.ok(buttons.some(text => text.endsWith(label)), lang + ': ' + buttons.join(' | '));
    } finally { w.close(); }
  }
});
