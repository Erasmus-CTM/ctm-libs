const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{JSDOM}=require('jsdom');
const C=require('./helpers/ctm-libs.cjs');
const catalogue=JSON.parse(fs.readFileSync(path.join(C.library,'locales/ui.js'),'utf8').split('/*BEGIN-JSON*/')[1].split('/*END-JSON*/')[0]);
async function page(language='en',holder=['','']) {
 const manifest={save:true,export:true,course:'settings',exercises:[],messages:{...catalogue[language],locale:language}};
 const w=new JSDOM(`<!doctype html><html lang="${language}"><body><main><header id="title-block-header"><h1>Practice</h1></header>${holder[0]}<div class="ctm-save-bar" hidden><p class="ctm-save-notice"></p><div class="ctm-save-actions"><button data-ctm-save-toggle>Stop saving</button><button data-ctm-export>Export</button><button data-ctm-clear-page>Delete page</button><button data-ctm-clear-course>Delete course</button></div><span class="ctm-save-status" role="status"></span></div>${holder[1]}<script type="application/json" id="ctm-store-manifest">${JSON.stringify(manifest)}</script></main></body></html>`,{url:'https://example.test/course/page.html',runScripts:'outside-only',pretendToBeVisual:true}).window;
 w.TextEncoder=TextEncoder;
 w.HTMLElement.prototype.scrollIntoView=function(){};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};
 for(const file of ['locales/ctm-locale.js','locales/common.js','locales/ui.js','ui/ctm-layout.js','ui/ctm-settings.js','ui/ctm-store.js','feedback/feedback-core.js','feedback/feedback-dom.js','feedback/ai-feedback.js']) w.eval(fs.readFileSync(path.join(C.library,file),'utf8'));
 if(w.document.readyState==='loading') await new Promise(resolve=>w.document.addEventListener('DOMContentLoaded',resolve));
 await Promise.resolve();
 return w;
}
test('the bar is taken out of its template into the settings dialog, and its buttons work',async()=>{
 const w=await page('en',['<template class="ctm-save-holder">','</template>']),d=w.document;
 assert.equal(d.querySelector('template'),null);
 assert.equal(d.querySelector('main .ctm-save-bar'),null);
 const bar=d.querySelector('#ctm-settings-answers .ctm-save-bar');
 assert.equal(bar.hidden,false);
 assert.equal(bar.querySelector('.ctm-save-notice').textContent,catalogue.en.savingNotice);
 w.confirm=()=>true;
 bar.querySelector('[data-ctm-save-toggle]').click();
 assert.equal(w.CTMStore.enabled(),false);
 assert.equal(bar.querySelector('.ctm-save-notice').textContent,catalogue.en.savingOffNotice);
 w.close();
});
test('storage and AI controls share one dialog reached from the toolbar and exercise cogwheels',async()=>{
 const w=await page(),d=w.document;
 assert.equal(d.querySelector('main .ctm-save-bar'),null);
 assert.equal(d.querySelector('#ctm-settings-answers .ctm-save-bar').hidden,false);
 d.querySelector('.ctm-settings-toolbar .ctm-icon-button').click();
 const dialog=d.querySelector('#ctm-settings');assert.equal(dialog.open,true);
 assert.equal(d.querySelectorAll('#ctm-settings-ai').length,1);
 const gears=[w.AIFeedback.settingsButton(),w.AIFeedback.settingsButton()];d.querySelector('main').append(...gears);
 for(const gear of gears) gear.click();
 assert.equal(d.querySelectorAll('dialog').length,1);
 assert.equal(d.querySelectorAll('#ctm-settings-ai').length,1);
 assert.equal(dialog.querySelectorAll('input[type=password]').length,1);
 w.close();
});
test('a key in the dialog, or one that scrolls a request to copy, does not reach the slides behind it',async()=>{
 const w=await page(),d=w.document,reached=[];
 d.addEventListener('keydown',event=>reached.push(event.key));
 d.querySelector('.ctm-settings-toolbar .ctm-icon-button').click();
 const press=(target,...keys)=>{for(const key of keys) target.dispatchEvent(new w.KeyboardEvent('keydown',{key,bubbles:true}));};
 press(d.querySelector('#ctm-settings .ctm-settings-close'),' ','ArrowRight','End');
 assert.deepEqual(reached,[]);
 const trigger=d.createElement('button'),output=d.createElement('div');d.querySelector('main').append(trigger,output);
 w.AIFeedback.attach({button:trigger,output,getRequest:async()=>({profile:'review',task:'Explain.',responses:[{id:'answer',label:'Answer',format:'text',value:'Because.'}]})});
 trigger.click();
 for(let i=0;i<50&&!output.querySelector('.ai-feedback-prompt');i++) await new Promise(resolve=>setTimeout(resolve,10));
 press(output.querySelector('.ai-feedback-prompt'),' ','ArrowDown','PageDown','Home','End','Escape','c');
 assert.deepEqual(reached,['Escape','c']);
 w.close();
});
test('saving status opens storage directly and deletion requires an explicit confirmed scope',async()=>{
 const w=await page(),d=w.document;
 d.querySelector('.ctm-save-summary').click();
 assert.equal(d.activeElement.hasAttribute('data-ctm-save-toggle'),true);
 const key=w.CTMStore.key('answer');w.localStorage.setItem(key,'record');
 const confirmations=[];w.confirm=message=>{confirmations.push(message);return false;};
 d.querySelector('[data-ctm-clear-page]').click();
 assert.equal(w.localStorage.getItem(key),'record');
 assert.deepEqual(confirmations,['Delete all saved answers on this page?']);
 w.confirm=()=>true;d.querySelector('[data-ctm-clear-page]').click();
 assert.equal(w.localStorage.getItem(key),null);
 d.querySelector('[data-ctm-save-toggle]').click();
 assert.equal(w.CTMStore.enabled(),false);
 assert.equal(d.querySelector('.ctm-save-summary').textContent,catalogue.en.notSaving);
 w.close();
});
test('shared settings labels and storage explanations use the selected UI language',async()=>{
 for(const language of ['en','de','nb','nn']){
  const w=await page(language),d=w.document;
  assert.equal(d.querySelector('#ctm-settings-title').textContent,catalogue[language].settings);
  assert.equal(d.querySelector('#ctm-settings-answers-title').textContent,catalogue[language].answersStorage);
  assert.equal(d.querySelector('.ctm-save-summary').textContent,catalogue[language].savingLocal);
  w.close();
 }
});
test('manual code drafts survive unrelated saves and are never written on pagehide', async t => {
 const w=await page(),d=w.document,summary=d.querySelector('.ctm-save-summary');
 t.after(()=>w.close());
 const element=d.createElement('section');d.body.append(element);
 let code='work',auto=true;
 const editor=w.CTMStore.register({component:'code',id:'one',element,source:'same',
   autoSave:()=>auto,read:()=>code ? {code} : null,write() {},
   exportItem:()=>({parts:[{kind:'code',text:code || 'starter'}]})});
 const sibling=w.CTMStore.register({component:'math',id:'two',read:()=>({value:'4'}),write() {}});
 const key=w.CTMStore.key('one');
 editor.changed();
 auto=false;
 w.dispatchEvent(new w.Event('pagehide'));
 sibling.flush();
 assert.equal(w.localStorage.getItem(key),null);
 assert.equal(summary.textContent,catalogue.en.unsavedDraft);
 assert.equal(element.textContent,catalogue.en.unsavedDraft);
 assert.equal(w.CTMStore.exportItems({identifyCodeEdits:true})[0].editedCode,true);
 editor.flush();
 assert.equal(JSON.parse(w.localStorage.getItem(key)).inputs.code,'work');
 assert.equal(summary.textContent,catalogue.en.savedLocal);
 code='new';editor.draft();sibling.flush();
 assert.equal(summary.textContent,catalogue.en.unsavedDraft);
 assert.equal(JSON.parse(w.localStorage.getItem(key)).inputs.code,'work');
 code='work';editor.draft();
 assert.equal(summary.textContent,catalogue.en.savedLocal);
 auto=true;code='';editor.changed();editor.cancel(true);sibling.flush();
 assert.equal(summary.textContent,catalogue.en.unsavedDraft);
 assert.equal(w.CTMStore.exportItems({identifyCodeEdits:true})[0].editedCode,false);
 editor.flush();
 assert.equal(w.localStorage.getItem(key),null);
 assert.equal(summary.textContent,catalogue.en.savedLocal);
});
test('the size warning stays until every large answer is saved or cleared',async()=>{
 const w=await page('nb'),d=w.document,summary=d.querySelector('.ctm-save-summary'),status=d.querySelector('.ctm-save-status');
 function editor(id) {
  const element=d.createElement('div');d.body.append(element);
  let code='';
  const handle=w.CTMStore.register({component:'code',id,element,read:()=>code?{code}:null,write(){}});
  return {element,handle,edit(value){code=value;handle.changed();handle.flush();}};
 }
 const one=editor('one'),two=editor('two'),three=editor('three'),tooLarge='ø'.repeat(33000);
 one.edit('original');
 one.edit(tooLarge);one.edit(tooLarge+'x');
 two.edit(tooLarge);three.edit('ok');
 assert.equal(summary.textContent,catalogue.nb.recordTooLarge);
 assert.equal(status.textContent,catalogue.nb.recordTooLarge);
 assert.equal(one.element.textContent,catalogue.nb.recordTooLarge);
 assert.equal(JSON.parse(w.localStorage.getItem(w.CTMStore.key('one'))).inputs.code,'original');
 two.edit('short');
 assert.equal(two.element.textContent,'');
 assert.equal(summary.textContent,catalogue.nb.recordTooLarge);
 // A storage event invalidates history, but the open editor still holds
 // the large answer. Only an explicit reset also removes the draft.
 for(const [key,newValue] of [[w.CTMStore.key('one'),'{}'],[w.CTMStore.key('one'),null],[null,null]]) {
  w.dispatchEvent(new w.StorageEvent('storage',{key,newValue}));
  three.edit('ok');
  assert.equal(one.element.textContent,catalogue.nb.recordTooLarge);
  assert.equal(summary.textContent,catalogue.nb.recordTooLarge);
 }
 one.edit('');
 assert.equal(status.textContent,'');
 // The raw browser clear also invalidated the second editor's last save.
 assert.equal(summary.textContent,catalogue.nb.unsavedDraft);
 two.edit('short');
 assert.equal(summary.textContent,catalogue.nb.savedLocal);
 one.edit(tooLarge);
 assert.equal(summary.textContent,catalogue.nb.recordTooLarge);
 one.handle.clear();
 assert.equal(one.element.textContent,'');
 assert.equal(status.textContent,'');
 assert.notEqual(summary.textContent,catalogue.nb.recordTooLarge);
 w.close();
});
test('AI feedback comes first; model fields offer fetched models; a component gear replaces the toolbar gear, so a page shows one; the base URL field offers free providers and explains how to get a key',async()=>{
 const w=await page(),d=w.document;
 w.AIFeedback.buildSettings();
 w.CTMSettings.register('code',"Code autosave",d.createElement('div'));
 assert.deepEqual([...d.querySelectorAll('#ctm-settings>section')].map(s=>s.id),['ctm-settings-ai','ctm-settings-answers','ctm-settings-code']);
 const row=d.createElement('div');d.querySelector('main').append(row);
 const own=d.createElement('button');own.textContent='⚙';
 w.CTMSettings.mount(row,own);
 assert.equal(d.querySelectorAll('.ctm-settings-toolbar').length,1);
 assert.equal(row.querySelector('.ctm-settings-toolbar'),d.querySelector('.ctm-settings-toolbar'));
 assert.equal(d.querySelector('#title-block-header .ctm-settings-toolbar'),null);
 assert.equal(d.querySelectorAll('.ctm-settings-toolbar button.ctm-icon-button').length,0);
 assert.ok(row.querySelector('.ctm-save-summary'));
 own.click();assert.equal(d.querySelector('#ctm-settings').open,true);
 const url=d.querySelector('#ai-feedback-base-url'),toggle=d.querySelector('.ai-feedback-combo-toggle'),menu=d.getElementById(toggle.getAttribute('aria-controls'));
 assert.equal(url.tagName,'INPUT');assert.equal(menu.hidden,true);
 toggle.click();assert.equal(menu.hidden,false);assert.equal(toggle.getAttribute('aria-expanded'),'true');
 const names=[...menu.querySelectorAll('.ai-feedback-preset span')].map(s=>s.textContent);
 assert.ok(names.includes('OpenRouter')&&names.includes('Cerebras')&&names.includes('Ollama'));assert.ok(!names.includes('OpenAI'));
 menu.querySelector('[data-value="https://api.cerebras.ai/v1"]').click();
 assert.equal(url.value,'https://api.cerebras.ai/v1');assert.equal(menu.hidden,true);
 const info=d.querySelector('.ai-feedback-info'),help=d.getElementById(info.getAttribute('aria-controls'));
 assert.equal(help.hidden,true);info.click();assert.equal(help.hidden,false);
 assert.match(help.textContent,/Cerebras/);assert.equal(help.querySelector('a').href,'https://cloud.cerebras.ai/');
 url.value='https://openrouter.ai/api/v1/';url.dispatchEvent(new w.Event('input'));
 assert.equal(help.querySelector('a').href,'https://openrouter.ai/keys');
 url.value='https://ai.example.edu/v1';url.dispatchEvent(new w.Event('input'));
 assert.equal(help.querySelector('a'),null);assert.match(help.textContent,/OpenAI-compatible/);
 const model=d.querySelector('#ai-feedback-model'),modelToggle=model.parentElement.querySelector('.ai-feedback-combo-toggle');
 assert.equal(d.querySelectorAll('#ai-feedback-settings select').length,2,'only mode and storage are selects');
 assert.equal(modelToggle.hidden,true);
 w.fetch=async()=>({ok:true,json:async()=>({data:[{id:'openai/gpt-6.2',pricing:{prompt:'0.1',completion:'0.2'}},{id:'openai/gpt-6.2-mini',pricing:{prompt:'0.01',completion:'0.02'}},{id:'meta/llama-4:free',pricing:{prompt:'0',completion:'0'}}]})});
 [...d.querySelectorAll('#ai-feedback-settings button')].find(b=>b.textContent==='Fetch models').click();
 await new Promise(r=>setTimeout(r,20));
 assert.equal(modelToggle.hidden,false);assert.equal(d.querySelectorAll('#ai-feedback-settings select').length,2);
 assert.match(d.querySelector('#ai-feedback-settings [role=status]').textContent,/^3 models loaded/);
 modelToggle.click();const menuOf=input=>d.getElementById(input.id+'-menu');
 assert.deepEqual([...menuOf(model).querySelectorAll('.ai-feedback-presets-group')].map(n=>n.textContent),['Free models','Other models']);
 assert.equal(menuOf(model).querySelector('.ai-feedback-preset').dataset.value,'meta/llama-4:free');
 menuOf(model).querySelector('[data-value="openai/gpt-6.2-mini"]').click();
 assert.equal(model.value,'openai/gpt-6.2-mini');assert.equal(menuOf(model).hidden,true);
 const gen=d.querySelector('#ai-feedback-generatorModel');gen.focus();gen.value='gpt-6';
 gen.dispatchEvent(new w.Event('input'));
 assert.deepEqual([...menuOf(gen).querySelectorAll('.ai-feedback-preset')].map(o=>o.dataset.value),['openai/gpt-6.2','openai/gpt-6.2-mini']);
 url.value='https://api.cerebras.ai/v1';url.dispatchEvent(new w.Event('input'));
 assert.equal(modelToggle.hidden,true,'a different provider clears the fetched models');
 w.close();
});

test('the summary only acknowledges saves when every live answer has been saved',async()=>{
 const w=await page(),d=w.document,store=w.CTMStore,summary=d.querySelector('.ctm-save-summary');
 function editor(id,save=true){
  const element=d.createElement('div');d.body.append(element);
  let answer='';
  const h=store.register({component:'code',id,save,element,read:()=>answer?{answer}:null,write(){},clear(){answer='';}});
  return {element,edit(value){answer=value;h.changed();h.flush();},change(value){answer=value;h.changed();}};
 }
 const first=editor('one'),second=editor('two'),excluded=editor('excluded',false);
 first.edit('38');
 w.dispatchEvent(new w.StorageEvent('storage',{key:store.key('one'),newValue:'{"answer":"42"}'}));
 second.edit('12');
 assert.equal(summary.textContent,catalogue.en.unsavedDraft);
 assert.equal(first.element.querySelector('[role=status]').textContent,catalogue.en.unsavedDraft);
 first.edit('39');
 assert.equal(summary.textContent,catalogue.en.savedLocal);
 store.setEnabled(false);first.change('private');store.setEnabled(true);
 w.dispatchEvent(new w.Event('pagehide'));
 assert.equal(w.localStorage.getItem(store.key('one')),null);
 assert.equal(summary.textContent,catalogue.en.unsavedDraft);
 second.edit('13');
 assert.equal(summary.textContent,catalogue.en.unsavedDraft);
 first.edit('public');
 assert.equal(summary.textContent,catalogue.en.savedLocal);
 excluded.edit('notes');second.edit('20');
 assert.equal(summary.textContent,catalogue.en.unsavedDraft);
 assert.equal(excluded.element.textContent,catalogue.en.unsavedDraft);
 assert.equal(w.localStorage.getItem(store.key('excluded')),null);
 store.clearPage();
 assert.equal(excluded.element.textContent,'');
 assert.notEqual(summary.textContent,catalogue.en.unsavedDraft);
 w.close();
});

test('page and course resets retire visible exports and their download controls',async()=>{
 const w=await page(),d=w.document;
 w.eval(fs.readFileSync(path.join(C.library,'ui/ctm-export.js'),'utf8'));
 w.CTMStore.register({component:'code',id:'ex',read:()=>null,write(){},
  exportItem:()=>({title:'example',parts:[{kind:'answer',text:'old draft'}]})});
 for(const action of ['clearPage','clearCourse']){
  w.CTMExport.open();
  assert.match(d.querySelector('#ctm-export-view textarea').value,/old draft/);
  d.dispatchEvent(new w.CustomEvent('ctm:store-clear',{detail:{course:'different'}}));
  assert.ok(d.getElementById('ctm-export-view'));
  w.CTMStore[action]();
  assert.equal(d.getElementById('ctm-export-view'),null);
 }
 w.close();
});

test('a successful write after quota failure distinguishes remaining drafts and full recovery',async()=>{
 const w=await page(),d=w.document,store=w.CTMStore,summary=d.querySelector('.ctm-save-summary');
 const original=w.Storage.prototype.setItem;
 let full=true;
 w.Storage.prototype.setItem=function(key,value){
  if(full)throw new w.DOMException('Full','QuotaExceededError');
  return original.call(this,key,value);
 };
 const editor=id=>store.register({component:'code',id,read:()=>({answer:id}),write(){}});
 const first=editor('one'),second=editor('two');
 assert.equal(first.flush(),false);
 assert.equal(summary.textContent,catalogue.en.storageUnavailable);
 full=false;
 assert.equal(second.flush(),true);
 assert.equal(summary.textContent,catalogue.en.unsavedDraft);
 assert.equal(d.querySelector('.ctm-save-status').textContent,'');
 assert.equal(w.localStorage.getItem(store.key('one')),null);
 assert.equal(first.flush(),true);
 assert.equal(summary.textContent,catalogue.en.savedLocal);
 w.close();
});
