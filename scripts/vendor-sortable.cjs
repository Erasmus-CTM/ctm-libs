// Sortable.js for the Parsons input (ui/ctm-parsons-input.js): the exact version
// pinned in package.json, copied from node_modules with its licence, so that a
// page needs no network for it.
//   node scripts/vendor-sortable.cjs           # write the vendored files
//   node scripts/vendor-sortable.cjs --check   # fail if they differ (CI)
const fs = require('node:fs'), path = require('node:path');
const folder = path.dirname(require.resolve('sortablejs/package.json'));
const { version, license } = JSON.parse(fs.readFileSync(path.join(folder, 'package.json'), 'utf8'));
const wanted = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8')).devDependencies.sortablejs;
if (version !== wanted) throw new Error('package.json pins sortablejs ' + wanted + ' but ' + version + ' is installed');
if (license !== 'MIT') throw new Error('Unexpected licence ' + license);
const vendor = path.join(__dirname, '../_extensions/ctm-libs/ui/vendor');
const files = {
  'sortable.min.js': fs.readFileSync(path.join(folder, 'Sortable.min.js'), 'utf8'),
  'sortable.LICENSE': fs.readFileSync(path.join(folder, 'LICENSE'), 'utf8')
};
for (const [name, text] of Object.entries(files)) {
  const target = path.join(vendor, name);
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== text) throw new Error('Run node scripts/vendor-sortable.cjs');
  } else fs.writeFileSync(target, text);
}
