// The page of the equivalence reasoning input's browser test (tests/browser/equiv.mjs): the widget with a stand-in for the host's checker
// (a line is invalid when it holds the word "bad"; a line that holds "tall" has a tall formula), KaTeX from node_modules when it is installed.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const LIB = path.join(ROOT, '_extensions', 'ctm-libs');
export const KATEX = path.join(ROOT, 'node_modules', 'katex', 'dist');
export const hasKatex = fs.existsSync(path.join(KATEX, 'katex.min.js'));
const TYPES = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf'};

export const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Equivalence reasoning</title><link rel="icon" href="data:,"><link rel="stylesheet" href="/ui/ctm-equiv-input.css">
${hasKatex ? '<link rel="stylesheet" href="/katex/katex.min.css"><script src="/katex/katex.min.js"></script>' : ''}
<style>body{font:16px/1.4 sans-serif;margin:0 16px 2rem}h2{font-size:1.1rem;margin:1.2rem 0 .3rem}</style>
<script src="/locales/ctm-locale.js"></script><script src="/locales/equiv.js"></script></head><body>
<h2>Solve x^2 = 4</h2><div id="eq"></div><button id="after" type="button">after the answer</button>
<script src="/ui/ctm-equiv-input.js"></script>
<script>
  var params = new URLSearchParams(location.search), lang = params.get('lang') || 'en', delay = Number(params.get('delay') || 80);
  window.requests = [];
  function tex(el, text) {
    if (window.katex) { try { window.katex.render(text, el, {throwOnError: false}); } catch (e) { el.textContent = text; } } else el.textContent = text;
  }
  var timer = null;
  function check(event) {
    clearTimeout(timer);
    timer = setTimeout(function () {
      var lines = event.lines.map(function (line, i) {
        var bad = /bad/.test(line);
        return {state: bad ? 'invalid' : 'valid', symbol: i ? '\\\\Leftrightarrow' : '', domain: '\\\\mathbb{R}',
          tex: /tall/.test(line) ? '\\\\frac{\\\\frac{a}{b}}{\\\\frac{c}{d}} !OR! x' : line.replace(/[^a-z0-9=^+*() -]/g, ''),
          message: bad ? 'Line ' + (i + 1) + ' does not follow from \\\\(x^2=4\\\\).' : ''};
      });
      var state = !event.lines.length ? 'blank' : lines.some(function (l) { return l.state === 'invalid'; }) ? 'invalid' : 'valid';
      window.requests.push({seq: event.seq, kind: event.kind});
      editor.setValidation({seq: event.seq, state: state, lines: lines, messages: state === 'invalid' ? ['Check the lines marked with a cross.'] : []});
    }, delay);
  }
  var editor = EquivInput.create({labels: CTMLocales.table('equiv', lang), renderTeX: tex, onChange: check})
    .mount(document.getElementById('eq'), {name: 'ans1', lines: ['x^2=4'], description: 'Solve the equation step by step.'});
  window.editor = editor;
</script></body></html>`;

export function serve() {
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/') { response.writeHead(200, {'content-type': 'text/html'}); response.end(PAGE); return; }
    const katex = url.pathname.startsWith('/katex/');
    const root = katex ? KATEX : LIB, file = path.normalize(path.join(root, katex ? url.pathname.slice('/katex'.length) : url.pathname));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404); response.end('no'); return; }
    response.writeHead(200, {'content-type': TYPES[path.extname(file)] || 'application/octet-stream'}); response.end(fs.readFileSync(file));
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({server, origin: 'http://127.0.0.1:' + server.address().port})));
}
