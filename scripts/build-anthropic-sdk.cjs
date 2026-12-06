// Browser build of the pinned Anthropic TypeScript SDK (package.json) for
// feedback-core.js's Claude path. ai-feedback.js loads it only when the API
// base URL is api.anthropic.com; it defines globalThis.CTMAnthropic.
//   node scripts/build-anthropic-sdk.cjs           # write the vendored files
//   node scripts/build-anthropic-sdk.cjs --check   # fail if they differ (CI)
const fs = require('node:fs'), path = require('node:path');
const esbuild = require('esbuild');
const sdk = path.dirname(require.resolve('@anthropic-ai/sdk'));
const { version, license } = JSON.parse(fs.readFileSync(path.join(sdk, 'package.json'), 'utf8'));
const vendor = path.join(__dirname, '../_extensions/ctm-libs/feedback');
const result = esbuild.buildSync({
  stdin: { contents: "import Anthropic from '@anthropic-ai/sdk';\nglobalThis.CTMAnthropic = { Anthropic, version: " + JSON.stringify(version) + " };\n", resolveDir: __dirname, loader: 'js' },
  bundle: true, minify: true, format: 'iife', platform: 'browser', target: 'es2020', legalComments: 'none', write: false,
  banner: { js: '/* @anthropic-ai/sdk ' + version + ' (' + license + ', see anthropic-sdk.LICENSE), built by scripts/build-anthropic-sdk.cjs. */' }
});
const files = {
  'anthropic-sdk.js': result.outputFiles[0].text,
  'anthropic-sdk.LICENSE': fs.readFileSync(path.join(sdk, 'LICENSE'), 'utf8')
};
for (const [name, text] of Object.entries(files)) {
  const target = path.join(vendor, name);
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== text) throw new Error('Run node scripts/build-anthropic-sdk.cjs');
  } else fs.writeFileSync(target, text);
}
