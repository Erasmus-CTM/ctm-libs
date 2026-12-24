const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const fixtures = require('./fixtures.cjs');
function page(html = '') {
  const dom = new JSDOM('<main>' + html + '</main>', { url: 'https://example.invalid/course', runScripts: 'outside-only' });
  const w = dom.window;
  w.AbortController = AbortController;
  w.eval(fs.readFileSync(path.join(__dirname, '../_extensions/ctm-libs/assets.js'), 'utf8'));
  for (const file of ['feedback-core.js', 'feedback-dom.js', 'ai-feedback.js']) w.eval(fs.readFileSync(path.join(__dirname, '../_extensions/ctm-libs/feedback', file), 'utf8'));
  return { dom, w, F: w.AIFeedback };
}
test('canonical and legacy contexts deduplicate and preserve LaTeX source', () => {
  const { w, F } = page('<div id="a" class="ai-feedback-context math-exercise-context">Area <span data-ai-feedback-tex="r^2">garbled</span><span hidden>secret</span><textarea>draft</textarea></div><div id="b" class="math-exercise-context">Legacy</div>');
  const contexts = F.collectExplicitContexts('a,b,a');
  assert.equal(contexts.length, 2); assert.match(contexts[0].content, /\\\(r\^2\\\)/); assert.doesNotMatch(contexts[0].content, /garbled|secret|draft/);
  w.close();
});
test('mixed lesson context excludes STACK cards while preserving prose and each component own task', () => {
  const {w, F} = page('<section id="lesson"><p>Before the exercises: <span data-ai-feedback-tex="x^2">rendered glyphs</span>.</p>'
    + '<section class="ctm-stack"><div class="stack-prompt">STACK task only.</div>'
    + '<input value="typed answer"><div class="stack-result">Private grading evidence.</div>'
    + '<button>Check answer</button><script type="application/json">{"teacher":"hidden payload"}</script></section>'
    + '<div class="math-exercise-cell">Math task only.</div><div class="py-exercise-cell">Python task only.</div>'
    + '<div class="choice-exercise-cell"><div class="choice-exercise-question">Choice question only.</div>'
    + '<fieldset class="choice-exercise-options"><legend>Choose one answer</legend><div class="choice-exercise-option"><label><input type="radio" checked>'
    + '<span class="choice-exercise-text">First option.</span></label><div class="choice-exercise-shown-note">Author note.</div></div></fieldset>'
    + '<div class="choice-exercise-verdict" role="status">Not correct yet.</div><div class="choice-exercise-explained">Why it is so.</div></div>'
    + '<div class="qpyodide-interactive-area">Python code only.</div><p>After the exercises.</p></section>');
  try {
    const context = F.contextText(w.document.getElementById('lesson'));
    assert.equal(context, 'Before the exercises: \\(x^2\\).\nAfter the exercises.');
    assert.doesNotMatch(context, /STACK|Private|Check answer|teacher|hidden payload|typed answer|Math task|Python task|Choice question|Choose one|First option|Author note|Not correct|Why it is|Python code|rendered glyphs/);
    // A component explicitly reads its prompt, rather than the whole card.
    assert.equal(F.contextText(w.document.querySelector('.stack-prompt')), 'STACK task only.');
    assert.equal(F.contextText(w.document.querySelector('.choice-exercise-question')), 'Choice question only.');
  } finally { w.close(); }
});
test('Markdown rendering never activates model HTML', () => {
  const { F, w } = page();
  const el = w.document.createElement('div'); el.innerHTML = F.renderMarkdown('<img src=x onerror=alert(1)> **word**');
  assert.equal(el.querySelector('img'), null); assert.equal(el.querySelector('strong').textContent, 'word'); w.close();
});
test('feedback renders ATX headings and removes closing hashes without changing literal content', () => {
  const { F, w } = page();
  const el = w.document.createElement('div');
  el.innerHTML = F.renderMarkdown('Before\n\n## **Next step** ##\nTry again.\n### Check $x^2$ ###\n#### Keep C#\n##### Escaped \\#\n###### <img src=x onerror=alert(1)> ######\n\n#tag\n####### literal\n\n`## code ##`\n\n```text\n## literal ##\n```');
  assert.equal(el.querySelector('h2').textContent, 'Next step');
  assert.equal(el.querySelector('h2 strong').textContent, 'Next step');
  assert.equal(el.querySelector('h3 .ai-feedback-math').dataset.tex, 'x^2');
  assert.equal(el.querySelector('h4').textContent, 'Keep C#');
  assert.equal(el.querySelector('h5').textContent, 'Escaped \\#');
  assert.equal(el.querySelector('img'), null);
  assert.equal(el.querySelector('h6').textContent, '<img src=x onerror=alert(1)>');
  assert.match(el.textContent, /#tag ####### literal/);
  assert.equal(el.querySelector('code').textContent, '## code ##');
  assert.equal(el.querySelector('pre code').textContent, '## literal ##');
  assert.equal(el.querySelector('h2').previousElementSibling.textContent, 'Before');
  assert.equal(el.querySelector('h2').nextElementSibling.textContent, 'Try again.');
  w.close();
});
test('feedback preserves inline/display TeX through Markdown and leaves code literal', () => {
  const {F, w} = page();
  const el = w.document.createElement('div');
  el.innerHTML = F.renderMarkdown(String.raw`Area $\pi \times r^2$, not $\pi \times r$. Also \(x_1 * x_2\).

$$
\begin{aligned}a &= b \\ c &= d\end{aligned}
$$

\[y = |x|\]

Code: \`$literal$\`.

\`\`\`python
print("$not_math$")
\`\`\`

**Keep prose bold.** <img src=x onerror=alert(1)>`.replace(/\\`/g, '`'));
  const math = [...el.querySelectorAll('.ai-feedback-math')];
  assert.equal(math.length, 5);
  assert.equal(math[0].dataset.tex, String.raw`\pi \times r^2`);
  assert.equal(math[2].dataset.tex, 'x_1 * x_2');
  assert.equal(math[3].dataset.display, 'true');
  assert.match(math[3].dataset.tex, /begin\{aligned\}/);
  assert.equal(math[4].dataset.tex, 'y = |x|');
  assert.equal(el.querySelector('code').textContent, '$literal$');
  assert.equal(el.querySelector('pre code').textContent, 'print("$not_math$")');
  assert.equal(el.querySelector('strong').textContent, 'Keep prose bold.');
  assert.equal(el.querySelector('img'), null);
  w.close();
});
test('shared attach typesets feedback after insertion but never typesets copy prompts', async () => {
  const {F, w} = page('<button>Feedback</button><div id="out"></div>');
  let calls = 0;
  F.typesetFeedback = async body => { calls++; assert.ok(body.isConnected); assert.equal(body.querySelector('.ai-feedback-math').dataset.tex, 'r^2'); };
  const options = {button: w.document.querySelector('button'), output: w.document.querySelector('#out'), getRequest: () => fixtures.writing};
  const api = F.attach({...options, client: {request: async () => ({text: '$r^2$', format: 'markdown'})}});
  await api.request(); assert.equal(calls, 1); api.dispose();
  const copy = F.attach(options); await copy.request(); assert.equal(calls, 1); copy.dispose(); w.close();
});
test('attach discards responses for edited work and failed requests do not advance hints', async () => {
  const { F, w } = page('<button>Feedback</button><div id="out"></div>');
  let request = structuredClone(fixtures.mathematics), finish;
  const adapter = F.attach({ id: 'exercise', button: w.document.querySelector('button'), output: w.document.querySelector('#out'), getRequest: () => request,
    client: { request: () => new Promise(resolve => { finish = resolve; }) } });
  const pending = adapter.request(); await new Promise(resolve => setImmediate(resolve));
  request = { ...request, task: 'Changed task' }; finish({ text: 'Old feedback.', format: 'markdown' }); await pending;
  assert.match(w.document.querySelector('#out').textContent, /changed/);
  assert.equal(w.sessionStorage.getItem('ai-feedback-hints-v2|/course|exercise'), null);
  adapter.dispose(); w.close();
});
test('copy-mode attachment needs no API call and advances hints only after display', async () => {
  const { F, w } = page('<button>Feedback</button><div id="out"></div>');
  w.fetch = () => { throw new Error('No API call expected.'); };
  const adapter = F.attach({ id: 'exercise', button: w.document.querySelector('button'), output: w.document.querySelector('#out'), getRequest: () => fixtures.mathematics });
  await adapter.request();
  assert.match(w.document.querySelector('pre').textContent, /diagnostic question/);
  assert.equal(w.sessionStorage.getItem('ai-feedback-hints-v2|/course|exercise'), '1');
  adapter.dispose(); w.close();
});
test('saved credentials stay out of prompts and old settings stay out of the dialog', () => {
  const { F, w } = page();
  w.localStorage.setItem('math-exercise-llm-config', JSON.stringify({ baseUrl: 'https://old.invalid', apiKey: 'secret' }));
  assert.equal(F.loadConfig().hasApiKey, false);
  F.buildSettings(); assert.doesNotMatch(w.document.body.textContent, /math-exercise/);
  assert.doesNotMatch(F.buildPrompt(fixtures.writing), /secret/); w.close();
});
test('all cogwheels open one shared dialog and saved settings are website-wide', () => {
  const { F, w } = page();
  const first = F.settingsButton(), second = F.settingsButton();
  w.document.body.append(first, second); first.click(); second.click();
  assert.equal(w.document.querySelectorAll('dialog.ai-feedback-settings').length, 1);
  F.saveConfig({ baseUrl: 'https://institution.invalid/v1', model: 'institution-model', apiKey: 'private-test-key', storage: 'local', mode: 'api' });
  assert.equal(JSON.parse(w.localStorage.getItem('ai-feedback-config-v2|' + encodeURIComponent('/'))).model, 'institution-model');
  w.localStorage.setItem('ai-feedback-config-v2|' + encodeURIComponent('/'), JSON.stringify({ model: 'changed-in-another-tab' }));
  assert.equal(F.loadConfig().model, 'changed-in-another-tab');
  w.close();
});

test('cancel during the final async snapshot prevents rendering and hint advancement', async () => {
  const {F, w} = page('<button>Feedback</button><div id="out"></div>');
  let calls = 0, finish;
  const request = structuredClone(fixtures.mathematics);
  const adapter = F.attach({id: 'cancel-snapshot', button: w.document.querySelector('button'), output: w.document.querySelector('#out'),
    getRequest: () => ++calls === 1 ? request : new Promise(resolve => {finish = resolve;}),
    client: {request: async () => ({text: 'OLD FEEDBACK', format: 'markdown'})}});
  const pending = adapter.request(); await new Promise(resolve => setImmediate(resolve));
  adapter.cancel(); finish(request); await pending;
  assert.doesNotMatch(w.document.querySelector('#out').textContent, /OLD FEEDBACK/);
  assert.equal(w.sessionStorage.getItem('ai-feedback-hints-v2|/course|cancel-snapshot'), null);
  adapter.dispose(); w.close();
});

test('feedback policy changes make a pending response stale', async () => {
  const {F, w} = page('<button>Feedback</button><div id="out"></div>');
  let request = structuredClone(fixtures.mathematics), finish;
  const adapter = F.attach({id: 'policy', button: w.document.querySelector('button'), output: w.document.querySelector('#out'), getRequest: () => request,
    client: {request: () => new Promise(resolve => {finish = resolve;})}});
  const pending = adapter.request(); await new Promise(resolve => setImmediate(resolve));
  request = {...request, feedback: {...request.feedback, language: 'en'}};
  finish({text: 'OLD FEEDBACK', format: 'markdown'}); await pending;
  assert.match(w.document.querySelector('#out').textContent, /changed/);
  assert.equal(w.sessionStorage.getItem('ai-feedback-hints-v2|/course|policy'), null);
  adapter.dispose(); w.close();
});

test('cancelling while math is typesetting does not consume a hint', async () => {
  const {F, w} = page('<button>Feedback</button><div id="out"></div>');
  let finish;
  F.typesetFeedback = () => new Promise(resolve => {finish = resolve;});
  const adapter = F.attach({id: 'typeset', button: w.document.querySelector('button'), output: w.document.querySelector('#out'), getRequest: () => fixtures.mathematics,
    client: {request: async () => ({text: '$x^2$', format: 'markdown'})}});
  const pending = adapter.request(); await new Promise(resolve => setImmediate(resolve));
  adapter.cancel(); finish(); await pending;
  assert.equal(w.sessionStorage.getItem('ai-feedback-hints-v2|/course|typeset'), null);
  assert.equal(w.document.querySelector('#out .ai-feedback-body'), null);
  adapter.dispose(); w.close();
});

test('over-escaped provider math renders while ordinary matrix row breaks and code stay intact', () => {
  const {F, w} = page();
  const katex = require('katex');
  const el = w.document.createElement('div');
  const gradient = String.raw`\nabla f = \left(\frac{\partial f}{\partial x}, \frac{\partial f}{\partial y}\right)`;
  const matrix = String.raw`\begin{pmatrix}a&b\\c&d\end{pmatrix}`;
  const escaped = value => value.replaceAll('\\', '\\\\');
  const fixtures = [String.raw`\\(x\\)`, String.raw`\\(x^2\\)`, String.raw`\\(` + escaped(gradient) + String.raw`\\)`,
    String.raw`\\[` + escaped(matrix) + String.raw`\\]`,
    String.raw`\[` + matrix + String.raw`\]`,
    String.raw`\\[` + matrix + String.raw`\\]`];
  el.innerHTML = F.renderMarkdown(fixtures.join('\n\n') + '\n\n`' + fixtures[2] + '`\n\n```tex\n' + fixtures[3] + '\n```');
  const nodes = [...el.querySelectorAll('.ai-feedback-math')];
  assert.deepEqual(nodes.map(node => node.dataset.tex), ['x', 'x^2', gradient, matrix, matrix, matrix]);
  for (const node of nodes) node.innerHTML = katex.renderToString(node.dataset.tex, {throwOnError: true, trust: false, displayMode: node.dataset.display === 'true'});
  assert.equal(el.querySelectorAll('.katex').length, 6);
  assert.equal(el.querySelectorAll('.katex-error').length, 0);
  assert.equal(el.querySelector('code').textContent, fixtures[2]);
  assert.equal(el.querySelector('pre code').textContent, fixtures[3]);
  // The old parser left a backslash before each partially matched math token.
  assert.equal([...el.querySelectorAll('p')].flatMap(p => [...p.childNodes]).filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim(), '');
  w.close();
});

test('teaching criteria show literal TeX delimiters rather than JSON-escaped instructions', () => {
  const {F, w} = page();
  const criterion = String.raw`Use \(x\) or \[x^2\], preserving \frac{a}{b}.`;
  const messages = F.buildMessages({...fixtures.mathematics, criteria: [criterion]});
  assert.ok(messages[0].content.includes(criterion));
  assert.ok(!messages[0].content.includes(criterion.replaceAll('\\', '\\\\')));
  assert.ok(F.buildPrompt({...fixtures.mathematics, criteria: [criterion]}).includes(criterion));
  w.close();
});

for (const stage of ['network', 'snapshot', 'typeset']) test('quiet cancellation stays empty during ' + stage, async () => {
  const {F, w} = page('<button>Feedback</button><div id="out"></div>');
  let finish, calls = 0;
  const pause = () => new Promise(resolve => {finish = resolve;});
  if (stage === 'typeset') F.typesetFeedback = pause;
  const request = fixtures.mathematics;
  const reply = {text: '$x^2$', format: 'markdown'};
  const handle = F.attach({id: stage, button: w.document.querySelector('button'), output: w.document.querySelector('#out'),
    getRequest: () => ++calls === 2 && stage === 'snapshot' ? pause() : request,
    client: {request: () => stage === 'network' ? pause() : reply}});
  const pending = handle.request(); await new Promise(resolve => setImmediate(resolve));
  handle.cancel({clearOutput: true}); finish(stage === 'network' ? reply : request); await pending;
  assert.equal(w.document.querySelector('#out').textContent, '');
  assert.equal(w.sessionStorage.getItem('ai-feedback-hints-v2|/course|' + stage), null);
  assert.equal(w.document.querySelector('button').disabled, false);
  handle.dispose(); w.close();
});
test('explicit context excludes live Python editors, choice questions, output and feedback', () => {
  const {F,w} = page('<div id="context" class="ai-feedback-context">Area <span data-ai-feedback-tex="r^2">math</span><div class="py-exercise-cell">HIDDEN_TEST</div><div class="choice-exercise-cell">OPTION_NOTE</div><div class="qpyodide-interactive-area">OLD_CODE OLD_REPLY</div><div class="qpyodide-non-interactive-area">SETUP_OUTPUT</div></div>');
  const content = F.collectExplicitContexts('context')[0].content;
  assert.match(content, /r\^2/); assert.doesNotMatch(content, /HIDDEN_TEST|OPTION_NOTE|OLD_CODE|OLD_REPLY|SETUP_OUTPUT/); w.close();
});
test('Norwegian legacy locale uses shared Norwegian settings', () => {
  const {F,w} = page(); w.document.documentElement.lang = 'no';
  F.buildSettings(); assert.match(w.document.querySelector('dialog h2').textContent, /Innstillinger/); w.close();
});

const diagramPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
function diagramContext(w, state = () => ({vertices:[[0,0],[3,0],[3,4]]})) {
  w.TextEncoder = TextEncoder;
  const frame = w.document.createElement('iframe'); frame.id = 'triangle'; w.document.body.append(frame);
  frame.contentWindow.postMessage = request => {
    const reply = {...request, type:'response', payload:state(), ai:{image:diagramPng, summary:'Triangle ABC'}};
    // Unrelated frames and stale requests must not satisfy the collection.
    w.dispatchEvent(new w.MessageEvent('message', {source:w, data:{...reply,payload:'FORGED'}}));
    w.dispatchEvent(new w.MessageEvent('message', {source:frame.contentWindow, data:{...reply,requestId:'old',payload:'STALE'}}));
    w.dispatchEvent(new w.MessageEvent('message', {source:frame.contentWindow, data:reply}));
  };
  return frame;
}
test('visual contexts reach the actual request as context while the typed response is preserved', async () => {
  const {F,w} = page('<div id="lesson" class="ai-context">Use the labelled triangle.</div><button>Feedback</button><div id="out"></div>');
  diagramContext(w);
  let sent;
  const request = {profile:'mathematics', task:'Find the sloping side.', responses:[{id:'answer',value:'4'}],
    materials:F.contextMaterials({mode:'explicit',refs:'lesson, jsxgraph:triangle'})};
  const api = F.attach({contextRefs:'lesson, jsxgraph:triangle, jsxgraph:triangle',
    button:w.document.querySelector('button'), output:w.document.querySelector('#out'), getRequest:()=>request,
    client:{request:async r=>{sent=F.normalizeRequest(r); return {text:'Try again.',format:'markdown'};}}});
  await api.request();
  assert.equal(sent.responses[0].value,'4');
  assert.equal(sent.materials.length,2); assert.match(sent.materials[1].text,/vertices/);
  assert.doesNotMatch(JSON.stringify(sent),/FORGED|STALE/);
  assert.equal(sent.attachments.length,1); assert.equal(sent.attachments[0].role,'context');
  assert.equal(F.buildMessages(sent)[1].content.filter(p=>p.type==='image_url').length,1);
  const policy = F.buildMessages(F.applyPolicy('math-exercise', sent, 1))[0].content;
  assert.match(policy, /a context image illustrates the task/);
  assert.doesNotMatch(policy, /An attached image is the student/);
  api.dispose(); w.close();
});
test('copy prompts expose the diagram image for attachment in chat', async () => {
  const {F,w} = page('<button>Feedback</button><div id="out"></div>'); diagramContext(w);
  F.saveConfig({mode:'copy',storage:'session'});
  const api = F.attach({contextRefs:'jsxgraph:triangle', button:w.document.querySelector('button'),output:w.document.querySelector('#out'),
    getRequest:()=>({task:'Find the side.',responses:[{id:'answer',value:'4'}]})});
  await api.request();
  assert.equal(w.document.querySelector('.ai-feedback-images img').src,diagramPng);
  assert.match(w.document.querySelector('a[download]').download,/diagram-triangle\.png$/);
  assert.match(w.document.querySelector('pre').textContent,/vertices/);
  api.dispose(); w.close();
});
test('changing diagram state during a provider request discards obsolete feedback', async () => {
  const {F,w} = page('<button>Feedback</button><div id="out"></div>');
  let length=3, finish, ready; const started=new Promise(r=>{ready=r;}); diagramContext(w,()=>({length}));
  const api=F.attach({contextRefs:'jsxgraph:triangle',button:w.document.querySelector('button'),output:w.document.querySelector('#out'),
    getRequest:()=>({task:'Find the side.',responses:[{id:'answer',value:'4'}]}),
    client:{request:()=>new Promise(r=>{finish=r;ready();})}});
  const pending=api.request(); await started; length=6; finish({text:'OBSOLETE',format:'markdown'}); await pending;
  assert.doesNotMatch(w.document.querySelector('#out').textContent,/OBSOLETE/);
  assert.match(w.document.querySelector('#out').textContent,/changed/);
  api.dispose(); w.close();
});
test('missing boards and oversized context state fail visibly instead of silently dropping the diagram', async () => {
  const {F,w}=page();
  await assert.rejects(F.collectVisualContexts('jsxgraph:missing'),/iframe not found/);
  diagramContext(w,()=>({value:'x'.repeat(1024*1024)}));
  await assert.rejects(F.collectVisualContexts('jsxgraph:triangle'),/exceeds 1 MiB/);
  w.close();
});
test('policy summary uses the same runtime defaults and per-step limits as feedback', () => {
  const {w,F}=page('<div class="ai-feedback-policy-summary" data-integration="pyodide-interaktiv"></div><div class="ai-feedback-policy-summary" data-integration="plain-text" data-max-issues="7"></div>');
  w.qpyodideFeedbackOptions={hints:false};F.renderPolicySummaries();
  const [python,text]=w.document.querySelectorAll('.ai-feedback-policy-summary');
  const request=F.applyPolicy('pyodide-interaktiv',{task:'Review code',feedback:{language:'en'}},1,{steps:[]});
  assert.equal(request.feedback.mode,'review');assert.match(python.textContent,/Review without a hint sequence/);
  const plain=F.applyPolicy('plain-text',{task:'Review text',feedback:{maxIssues:7}},1,{});
  assert.equal(text.querySelectorAll('td')[2].textContent,String(plain.feedback.maxIssues));w.close();
});

test('feedback math loads the page\'s pinned KaTeX through CTMAssets, local in an offline build', async () => {
  const {F, w} = page('<div class="body"><span class="ai-feedback-math" data-tex="x^2">$x^2$</span></div>');
  const requested = [];
  w.CTM_ASSETS = {v: 1, mode: 'local'};
  w.CTMAssets = {...w.CTMAssets, url: (name, file) => { requested.push([name, file]); return 'https://example.invalid/_ctm-assets/npm/katex@0.16.47/' + file; }};
  try {
    await F.typesetFeedback(w.document.querySelector('.body')).catch(() => {});  // jsdom cannot import the module
    assert.deepEqual(requested, [['katex', 'dist/katex.mjs'], ['katex', 'dist/katex.min.css']]);
    const sheets = [...w.document.querySelectorAll('link[rel="stylesheet"]')].map(link => link.href);
    assert.deepEqual(sheets, ['https://example.invalid/_ctm-assets/npm/katex@0.16.47/dist/katex.min.css']);
    assert.doesNotMatch(w.document.documentElement.outerHTML, /jsdelivr/);
  } finally { w.close(); }
});

test('feedback math rejects an unexpected CDN path before loading either file', async () => {
  const {F, w} = page('<div class="body"><span class="ai-feedback-math" data-tex="x^2">$x^2$</span></div>');
  let resolved = false;
  w.CTM_ASSETS = {v: 1, mode: 'cdn'};
  w.CTMAssets = {...w.CTMAssets, url: () => { resolved = true; return 'https://cdn.jsdelivr.net/npm/katex@0.16.47/'; }};
  try {
    await assert.rejects(F.typesetFeedback(w.document.querySelector('.body')), /same-origin local assets/);
    assert.equal(resolved, true);
    assert.equal(w.document.querySelectorAll('link[rel="stylesheet"]').length, 0);
    assert.equal(w.document.querySelector('.ai-feedback-math').textContent, '$x^2$');
  } finally { w.close(); }
});

test('CDN feedback keeps readable TeX when local math typesetting is unavailable', async () => {
  const {F, w} = page('<button>Feedback</button><div id="out"></div>');
  w.CTM_ASSETS = {v: 1, mode: 'cdn'};
  w.CTMAssets = {...w.CTMAssets, url: () => { throw new Error('CDN assets must not be resolved'); }};
  w.console.warn = () => {};
  const api = F.attach({button: w.document.querySelector('button'), output: w.document.querySelector('#out'),
    getRequest: () => fixtures.mathematics, client: {request: async () => ({text: '$r^2$', format: 'markdown'})}});
  try {
    await api.request();
    assert.equal(w.document.querySelector('#out .ai-feedback-math').textContent, '$r^2$');
    assert.equal(w.document.querySelectorAll('link[rel="stylesheet"]').length, 0);
  } finally { api.dispose(); w.close(); }
});

test('a later MathJax pass skips feedback: replies, error messages and the standalone panel', async () => {
  const {F, w} = page('<button>Feedback</button><div id="out"></div><button>Again</button><div id="err"></div>');
  w.console.warn = () => {};
  // MathJax 2 and 3.0 skip tex2jax_ignore, MathJax 3.1 and later mathjax_ignore, with everything inside.
  const skipped = el => ['tex2jax_ignore', 'mathjax_ignore'].every(name => el.closest('.' + name));
  const [first, second] = w.document.querySelectorAll('button');
  const request = () => fixtures.mathematics;
  const reply = String.raw`See \(\href{javascript:alert(1)}{x}\).` + '\n\n' + String.raw`\begin{equation}\href{javascript:alert(2)}{y}\end{equation}`;
  const api = F.attach({button: first, output: w.document.querySelector('#out'), getRequest: request,
    client: {request: async () => ({text: reply, format: 'markdown'})}});
  const failing = F.attach({button: second, output: w.document.querySelector('#err'), getRequest: request,
    client: {request: async () => { throw new F.FeedbackError('HTTP', String.raw`\(\href{javascript:alert(3)}{z}\)`); }}});
  try {
    await api.request(); await failing.request();
    const body = w.document.querySelector('#out .ai-feedback-body');
    assert.ok(body.classList.contains('tex2jax_ignore') && body.classList.contains('mathjax_ignore'));
    assert.ok(skipped(body.querySelector('.ai-feedback-math')));
    assert.ok([...body.querySelectorAll('p')].some(p => /\\begin\{equation\}/.test(p.textContent) && skipped(p)));
    assert.match(w.document.querySelector('#err').textContent, /javascript:alert\(3\)/);
    assert.ok(skipped(w.document.querySelector('#err')));
    const el = w.document.createElement('div'); el.className = 'ai-feedback-activity';
    const data = w.document.createElement('script'); data.className = 'ai-feedback-data';
    data.textContent = JSON.stringify({id: 'standalone', task: 'Explain.', contextMode: 'none', uiLanguage: 'en'});
    el.append(data); w.document.body.append(el); F.initActivity(el);
    const panel = el.querySelector('.ai-feedback-output');
    assert.ok(panel.classList.contains('tex2jax_ignore') && panel.classList.contains('mathjax_ignore'));
  } finally { api.dispose(); failing.dispose(); w.close(); }
});

test('feedback math rejects missing asset configuration and cross-origin local mappings', async () => {
  for (const setup of [
    () => {},
    w => {
      w.CTM_ASSETS = {v: 1, mode: 'local'};
      w.CTMAssets = {...w.CTMAssets, url: (name, file) => 'https://cdn.example.invalid/katex/' + file};
    },
  ]) {
    const {F, w} = page('<div class="body"><span class="ai-feedback-math" data-tex="x^2">$x^2$</span></div>');
    setup(w);
    try {
      await assert.rejects(F.typesetFeedback(w.document.querySelector('.body')), /same-origin local assets/);
      assert.equal(w.document.querySelectorAll('link[rel="stylesheet"]').length, 0);
      assert.equal(w.document.querySelector('.ai-feedback-math').textContent, '$x^2$');
    } finally { w.close(); }
  }
});

test('opening, saving and forgetting never access earlier settings in either storage', () => {
  const {F, w} = page();
  const names = ['math-exercise-llm-config', 'qpyodide-feedback-config', 'ai-feedback-config-v1'];
  const old = JSON.stringify({baseUrl: 'https://old.invalid', apiKey: 'INERT-OLD'});
  const accesses = [];
  try {
    for (const storage of [w.localStorage, w.sessionStorage]) {
      for (const name of names) storage.setItem(name, old);
    }
    for (const method of ['getItem', 'setItem', 'removeItem']) {
      const original = w.Storage.prototype[method];
      w.Storage.prototype[method] = function (name, ...args) {
        if (names.includes(name)) accesses.push([method, name]);
        return original.call(this, name, ...args);
      };
    }
    const dialog = F.buildSettings();
    const buttons = [...dialog.querySelectorAll('button')];
    assert.doesNotMatch(dialog.textContent, /Use saved settings from/);
    assert.equal(F.loadConfig().hasApiKey, false);
    buttons.find(b => b.textContent === 'Save settings').click();
    F.saveConfig({mode: 'api', baseUrl: 'https://current.invalid', apiKey: 'INERT-CURRENT'});
    F.openSettings();
    buttons.find(b => b.textContent === 'Forget saved key').click();
    assert.equal(F.loadConfig().hasApiKey, false);
    assert.deepEqual(accesses, []);
    for (const storage of [w.localStorage, w.sessionStorage]) {
      for (const name of names) assert.equal(storage.getItem(name), old);
    }
  } finally { w.close(); }
});

test('shared notes leave out code blocks and reveals even after opening them', () => {
  const {w, F} = page('<div class="ai-context" id="note">Keep <code>x</code>'
    + '<details class="ctm-reveal solution"><summary>Solution</summary>Answer</details>'
    + '<details open>Earlier answer</details><pre><code>print(42)</code></pre>'
    + '<div class="callout"><div class="callout-collapse collapse">Hidden answer</div></div></div>');
  try {
    for (const open of [false, true]) {
      w.document.querySelector('details').open = open;
      assert.equal(F.collectExplicitContexts('note')[0].content, 'Keep x');
    }
  } finally { w.close(); }
});

test('named notes respect hidden and ignored ancestors, including inside inactive tabs', () => {
  const {w, F} = page('<style>.tab-pane:not(.active) { display: none }</style>'
    + '<div class="tab-pane" role="tabpanel"><div id="public" class="ai-context">Shared rule</div>'
    + '<div class="ai-feedback-ignore"><div id="ignored" class="ai-context">Ignore me</div></div></div>'
    + '<div hidden><div id="hidden" class="ai-context">Answer</div></div>'
    + '<div aria-hidden="true"><div id="aria" class="ai-feedback-context">Answer</div></div>'
    + '<div style="display:none"><div id="css" class="math-exercise-context">Answer</div></div>'
    + '<div class="cell-output-display"><div id="output" class="ai-context">Result</div></div>');
  try {
    for (const active of [false, true]) {
      w.document.querySelector('.tab-pane').classList.toggle('active', active);
      const notes = F.collectExplicitContexts('ignored,public,hidden,aria,css,output');
      assert.equal(notes.length, 1);
      assert.equal(notes[0].content, 'Shared rule');
    }
  } finally { w.close(); }
});

test('a named note reaches a task on another slide, but not what its author hid there', () => {
  const {w, F} = page('<style>.slides section:not(.present) { visibility: hidden } .slides section.far { display: none } .notes { display: none } .fragment:not(.visible), .own { visibility: hidden }</style>'
    + '<div class="reveal"><div class="slides"><section class="past" hidden aria-hidden="true"><div id="rule" class="ai-context">Shared rule'
    + '<p style="visibility:hidden">Hidden line</p><p class="own">Hidden by a class</p><p class="fragment">Still to come</p><p class="fragment visible">Shown</p><aside class="notes">Speaker</aside></div>'
    + '<div hidden><div id="inside" class="ai-context">Answer</div></div></section>'
    + '<section class="stack future far" hidden aria-hidden="true"><section class="present"><div id="deep" class="ai-context">In a stack</div></section>'
    + '<section class="hidden future"><div id="ignored" class="ai-context">Answer</div></section></section>'
    + '<section class="present"><div id="here" class="ai-context">Here</div></section></div></div>');
  try {
    assert.deepEqual(Array.from(F.collectExplicitContexts('rule,inside,deep,ignored,here'), note => note.content), ['Shared rule\nShown', 'In a stack', 'Here']);
    assert.equal(w.document.querySelector('.past').getAttribute('style') || '', '', 'the slide is as before');
  } finally { w.close(); }
});

test('an explicit maths question shares its prompt without exposing the rest of the exercise', () => {
  const {w, F} = page('<details open><div class="math-exercise-cell" data-label="a">'
    + '<div id="a-question" class="math-exercise-question ai-feedback-context">Differentiate '
    + '<span data-math-exercise-tex="x^2">glyphs</span><input value="draft" data-answer="2*x">'
    + '<div class="math-equiv">Invalid attempt x=645</div>'
    + '<div class="math-parsons"><ol><li>Last reordered answer</li></ol></div>'
    + '<span class="math-mat">Previous score</span><span role="status">Correct</span>'
    + '<details open>Solution</details></div>'
    + '<div id="b-question" class="math-exercise-question ai-feedback-context">Other label</div>'
    + '<div id="private" class="ai-feedback-context">Private note</div>'
    + '<div class="math-feedback-area">Previous answer</div></div><div id="inside"></div></details>'
    + '<div id="outside"></div>');
  try {
    const refs = 'a-question,b-question,private';
    const texts = id => Array.from(F.collectExplicitContexts(refs, w.document.getElementById(id)), c => c.content);
    const cell = w.document.querySelector('.math-exercise-cell');
    assert.deepEqual(texts('inside'), ['Differentiate \\(x^2\\)']);
    assert.deepEqual(texts('outside'), []);
    cell.hidden = true;
    assert.deepEqual(texts('inside'), []);
    cell.hidden = false;
    cell.classList.add('ai-feedback-ignore');
    assert.deepEqual(texts('inside'), []);
    cell.classList.remove('ai-feedback-ignore');
    const body = w.document.createElement('div');
    body.className = 'math-exercise-body';
    cell.append(body);
    body.append(cell.querySelector('#a-question'));
    body.setAttribute('aria-hidden', 'true');
    assert.deepEqual(texts('inside'), []);
    body.setAttribute('aria-hidden', 'false');
    assert.deepEqual(texts('inside'), ['Differentiate \\(x^2\\)']);
  } finally { w.close(); }
});

test('a shared note inside a reveal belongs only to activities inside the same reveal', () => {
  const {w, F} = page('<details class="ctm-reveal solution"><div id="rule" class="ai-context">Rule</div>'
    + '<div id="inside"></div><details open><div id="next" class="ai-context">More</div></details></details>'
    + '<div class="callout"><div class="callout-collapse collapse show"><div id="answer" class="ai-context">Answer</div></div></div>'
    + '<div id="outside"></div>');
  try {
    const context = {mode: 'explicit', refs: 'rule,next,answer', text: 'Ordinary prose'};
    for (const open of [false, true]) {
      w.document.querySelector('details').open = open;
      const texts = id => Array.from(F.contextMaterials(context, w.document.getElementById(id)), item => item.text);
      assert.deepEqual(texts('inside'), ['Rule', 'Ordinary prose']);
      assert.deepEqual(texts('outside'), ['Ordinary prose']);
      assert.equal(F.collectExplicitContexts('rule').length, 0);
    }
  } finally { w.close(); }
});

test('CDN feedback authenticates the module and stylesheet before rendering', async () => {
  const {F, w} = page('<div class="body"><span class="ai-feedback-math" data-tex="x"></span></div>');
  const base = 'https://cdn.jsdelivr.net/npm/katex@0.16.47/';
  w.CTM_ASSETS = {v: 1, mode: 'cdn'};
  w.CTMAssets = {...w.CTMAssets, url: (_, file) => base + file};
  let request;
  w.fetch = async (url, options) => { request = {url, options}; throw Error('bad bytes'); };
  try {
    await assert.rejects(F.typesetFeedback(w.document.querySelector('.body')), /bad bytes/);
    assert.equal(request.url, base + 'dist/katex.mjs');
    assert.match(request.options.integrity, /^sha384-/);
    assert.equal(request.options.redirect, 'error');
    const link = w.document.querySelector('link');
    assert.equal(link.href, base + 'dist/katex.min.css');
    assert.match(link.integrity, /^sha384-/);
    assert.equal(link.crossOrigin, 'anonymous');
  } finally { w.close(); }
});
