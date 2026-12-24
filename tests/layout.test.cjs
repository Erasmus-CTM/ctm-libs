const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const test=require('node:test');
const source=fs.readFileSync(path.join(__dirname,'../_extensions/ctm-libs/ui/ctm-layout.js'),'utf8');

function environment(noObserver=false,onSlides=[],pictures=[]){
  const microtasks=[],frames=new Map(),events={},nodes={},mutations=[],observers=[];let next=0;
  const document={readyState:'loading',getElementById:id=>nodes[id]||null,querySelector:()=>onSlides[0]||null,querySelectorAll:selector=>selector.includes('stretch')?pictures:onSlides,addEventListener:(name,fn)=>{events[name]=fn;}};
  const root={queueMicrotask:fn=>microtasks.push(fn),requestAnimationFrame:fn=>{const id=next++;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),
    addEventListener:(name,fn)=>{events[name]=fn;},removeEventListener:(name,fn)=>{if(events[name]===fn)delete events[name];},
    MutationObserver:class{constructor(callback){this.callback=callback;mutations.push(this);}observe(target,options){this.active=true;this.options=options;}disconnect(){this.active=false;}}};
  if(!noObserver)root.ResizeObserver=class{constructor(callback){this.callback=callback;observers.push(this);}observe(target){this.target=target;(this.targets||=[]).push(target);}disconnect(){this.disconnected=true;}};
  vm.runInNewContext(source,{window:root,document});
  return {api:root.CTMLayout,root,document,events,nodes,frames,microtasks,mutations,observers,
    microtask:()=>{while(microtasks.length)microtasks.shift()();},frame:()=>{const pending=[...frames.values()];frames.clear();for(const run of pending)run();},
    mutate:()=>mutations.filter(observer=>observer.active).forEach(observer=>observer.callback())};
}
function editor(){
  const calls=[],handlers={};let height=26;
  const value={getContentHeight:()=>height,layout:dimensions=>calls.push(dimensions),
    onDidContentSizeChange:callback=>{handlers.content=callback;return{dispose:()=>{handlers.content=null;}};},
    onDidDispose:callback=>{handlers.dispose=callback;return{dispose:()=>{handlers.dispose=null;}};}};
  return {value,calls,handlers,setHeight:next=>{height=next;handlers.content?.({contentHeight:next});}};
}
test('shared UI initializes once after complete parsed content and before DOMContentLoaded',()=>{
  const e=environment(),calls=[];e.api.ready(()=>calls.push('store'));e.api.ready(()=>calls.push('progress'));
  assert.equal(e.mutations[0].options.characterData,true,'streamed text may append to an existing parser text node');
  assert.deepEqual(calls,[]);e.nodes['ctm-store-manifest']={textContent:'{'};e.mutate();e.microtask();assert.deepEqual(calls,[]);
  e.nodes['ctm-store-manifest'].textContent='{"v":1}';e.mutate();e.microtask();assert.deepEqual(calls,['store','progress']);
  assert.equal(e.document.readyState,'loading');assert.ok(e.mutations.every(observer=>!observer.active));
  e.events.DOMContentLoaded();e.microtask();assert.deepEqual(calls,['store','progress']);
});
test('reveal-only marker and late or unmarked consumers retain a readiness path',()=>{
  const e=environment();let count=0;e.api.ready(()=>count++);e.nodes['ctm-layout-ready']={};e.mutate();e.microtask();assert.equal(count,1);
  const fallback=environment();fallback.api.ready(()=>count++);fallback.events.DOMContentLoaded();fallback.microtask();assert.equal(count,2);
  fallback.document.readyState='complete';fallback.api.ready(()=>count++);assert.equal(count,3,'late scripts retain their original synchronous initialization');
});
// A deck that counts how often it is laid out.
function deck(ready){
  const handlers={},config={width:1050,height:700,keyboardCondition:null};
  return {handlers,config,layouts:0,isReady:()=>ready,getConfig:()=>config,on:(name,fn)=>{handlers[name]=fn;},layout(){this.layouts++;}};
}
test('reveal.js places a slide again when an exercise on it grows, once per frame and not before it is ready',()=>{
  const e=environment(false,['question','task']);e.root.Reveal=deck(false);
  e.events.DOMContentLoaded();e.microtask();
  assert.equal(e.observers.length,0);e.root.Reveal.handlers.ready();
  const [observer]=e.observers;assert.deepEqual(observer.targets,['question','task']);
  observer.callback([]);observer.callback([]);assert.equal(e.root.Reveal.layouts,0);e.frame();e.frame();assert.equal(e.root.Reveal.layouts,1);
  const page=environment();page.events.DOMContentLoaded();page.microtask();assert.equal(page.observers.length,0,'a page has no slides');
  const early=environment(false,['question']);early.nodes['ctm-layout-ready']={};early.mutate();early.microtask();assert.equal(early.observers.length,0);
  early.root.Reveal=deck(true);early.document.readyState='interactive';early.events.DOMContentLoaded();assert.equal(early.observers.length,1,'the script of reveal.js can stand below the exercises');
});
test('a picture beside a long exercise keeps some room, and one that has it stays as reveal.js made it',()=>{
  const picture=(height,naturalWidth,naturalHeight)=>({style:{height},naturalWidth,naturalHeight});
  const pictures=[picture('0px',800,500),picture('40px',4000,500),picture('300px',800,500),picture('0px')];
  const e=environment(false,['question'],pictures);e.root.Reveal=deck(true);e.events.DOMContentLoaded();e.microtask();
  const sizes=()=>pictures.map(({style})=>[style.width,style.height]),kept=[['224px','140px'],['1050px','131px'],[undefined,'300px'],['1050px','140px']];
  assert.deepEqual(sizes(),kept);
  // reveal.js lays out the slides again, and the answer to that is no change of its own.
  pictures[0].style.height='0px';const observer=e.mutations.at(-1),told=()=>observer.callback(pictures.map(target=>({target})));told();assert.deepEqual(sizes(),kept);
  pictures[1].style=Object.freeze({...pictures[1].style});told();
});
test('keys that an exercise uses do not move the slides, and the others still do',()=>{
  const e=environment(false,['question']);e.root.Reveal=deck(true);const {config}=e.root.Reveal;
  config.keyboardCondition=event=>event.key!=='q';e.events.DOMContentLoaded();e.microtask();
  // The tags and areas around the target of the key.
  const press=(key,around,defaultPrevented=false)=>config.keyboardCondition({key,defaultPrevented,target:{closest:s=>around.some(name=>s.includes(name))||null,matches:s=>around[0]===s}});
  const exercise='[data-ctm-component]';
  assert.deepEqual([press(' ',['button',exercise]),press(' ',['summary','.ctm-reveal']),press('ArrowDown',['select',exercise]),press('ArrowLeft',['li',exercise],true)],[false,false,false,false]);
  assert.deepEqual([press('ArrowRight',['button',exercise]),press(' ',['p',exercise]),press(' ',['button']),press('ArrowLeft',['li'],true)],[true,true,true,true]);
  assert.equal(press('q',['p']),false,'the condition of the course stays');assert.equal(config.keyboardCondition({keyCode:39}),true,'a key that a script presses');
});
test('the initial fit stays synchronous; later notifications coalesce into a rendering frame',()=>{
  const e=environment(),model=editor(),container={style:{height:''}};e.api.fitEditor(model.value,container,{minHeight:80});
  assert.equal(container.style.height,'80px');assert.equal(model.calls.length,1);assert.equal(model.calls[0],undefined);
  const observer=e.observers[0];observer.callback([{target:container,contentRect:{width:400.5,height:78}}]);
  model.setHeight(180);observer.callback([{target:container,contentRect:{width:713.5,height:178}}]);
  assert.equal(e.frames.size,1);assert.equal(model.calls.length,1);assert.equal(container.style.height,'80px');
  e.frame();assert.equal(container.style.height,'180px');assert.equal(model.calls.length,2);
  assert.equal(model.calls[1].width,713.5);assert.equal(model.calls[1].height,178);assert.equal(e.frames.size,0);
  model.setHeight(26);e.frame();assert.equal(container.style.height,'80px');assert.equal(e.frames.size,0);
});
test('zero hidden boxes keep Monaco minimum dimensions and later visible boxes replace them',()=>{
  const e=environment(),model=editor(),container={style:{height:''}};e.api.fitEditor(model.value,container);
  e.observers[0].callback([{target:container,contentRect:{width:0,height:0}}]);e.frame();assert.equal(model.calls[1].width,5);assert.equal(model.calls[1].height,5);
  e.observers[0].callback([{target:container,contentRect:{width:761,height:232}}]);e.frame();assert.equal(model.calls[2].width,761);assert.equal(model.calls[2].height,232);
  assert.equal(e.frames.size,0);
});
test('editor disposal cancels pending work, observation and content subscriptions',()=>{
  const e=environment(),model=editor(),container={style:{height:''}};const binding=e.api.fitEditor(model.value,container);
  model.setHeight(180);assert.equal(e.frames.size,1);model.handlers.dispose();e.frame();assert.equal(model.calls.length,1);assert.equal(container.style.height,'26px');
  assert.equal(e.observers[0].disconnected,true);assert.equal(model.handlers.content,null);binding.request();assert.equal(e.frames.size,0);
  e.observers[0].callback([{target:container,contentRect:{width:400,height:200}}]);assert.equal(e.frames.size,0);
});
test('explicit layout has a window resize fallback when native ResizeObserver is unavailable',()=>{
  const e=environment(true),model=editor(),container={style:{height:''}};const binding=e.api.fitEditor(model.value,container);
  e.frame();assert.equal(container.style.height,'26px');assert.equal(model.calls.length,1);assert.equal(model.calls[0],undefined);
  e.events.resize();e.frame();assert.equal(model.calls.length,2);binding.dispose();assert.equal(e.events.resize,undefined);
});
