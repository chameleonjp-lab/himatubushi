const assert=require('node:assert/strict');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require("node:fs");
const html=fs.readFileSync(require("node:path").join(__dirname,"..","index.html"),"utf8");
const begin=html.indexOf("function makeHimaStartHandoff");
const end=html.indexOf("const himaHandoff=",begin);
assert.ok(begin>=0&&end>begin);
const src=html.slice(begin,end);

const origin='https://chameleonjp-lab.github.io',url=origin+'/himatubushi/';
(async()=>{
 const engine=process.env.BROWSER_ENGINE==='webkit'?webkit:chromium;
 const browser=await(engine===webkit?webkit.launch({executablePath:process.env.WEBKIT_PATH}):chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}));
 try {
  const ctx=await browser.newContext();
  await ctx.route('**/*',route=>route.request().url()===url?route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'}):route.abort());
  const a=await ctx.newPage(), b=await ctx.newPage();
  await Promise.all([a.goto(url),b.goto(url)]);
  const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
  const prefix='hima-start-handoff:v1:', first=Date.parse('2026-12-09T14:59:59Z');
  await a.evaluate(({prefix,first})=>{
   for(let n=0;n<=31;n++){
    const id='00000000-0000-4000-8000-'+String(n).padStart(12,'0');
    localStorage.setItem(prefix+id,JSON.stringify({id,startedAt:first+n*1000,legacyOwned:true}));
   }
  },{prefix,first});
  await a.addScriptTag({content:src});
  const snap=await a.evaluate(async({rewrite,valid1,valid2,prefix})=>{
   const now=Date.now(); let offset=0; Date.now=()=>now+offset;
   const waits=[],observed=[];
   const rec=()=>{throw Error('unexpected legacy call')};
   rec.durable=async(slug,item)=>{
    observed.push({slug,...item});
    if(item.id===rewrite)return new Promise(resolve=>waits.push(resolve));
    if(item.id===valid1||item.id===valid2)return true;
    if(item.id.endsWith('000000000000'))throw Error('isolated');
    return false;
   };
   const q=makeHimaStartHandoff(window,async()=>({PLAY_START_DURABLE_HANDOFF:1,recordPlayStart:rec}));
   window.probe={waits,observed,q,next:()=>offset+=31000};
   await q.pump();
   return observed.length;
  },{prefix,rewrite:id(30),valid1:id(29),valid2:id(31)});
  assert.equal(snap,30);
  await a.evaluate(()=>{probe.next();probe.pending=probe.q.pump();});
  await a.waitForFunction(()=>probe.waits.length===1);
  await b.evaluate(({key})=>{const r=JSON.parse(localStorage.getItem(key));r.startedAt+=60000;localStorage.setItem(key,JSON.stringify(r));},{key:prefix+id(30)});
  await a.waitForFunction(({key,at})=>JSON.parse(localStorage.getItem(key))?.startedAt===at,{key:prefix+id(30),at:first+90000},{polling:50,timeout:5000});
  const r=await a.evaluate(async()=>{probe.waits[0](true);await probe.pending;return probe.observed});
  assert.deepEqual(r.find(x=>x.id===id(31)),{slug:'nayuta_no_himatsubushi',id:id(31),startedAt:first+31000,mode:'default',legacyOwned:true});
  const rows=await b.evaluate(({prefix,id29,id30,id31})=>({total:localStorage.length,accepted:localStorage.getItem(prefix+id29),replacement:JSON.parse(localStorage.getItem(prefix+id30)),last:localStorage.getItem(prefix+id31)}),{prefix,id29:id(29),id30:id(30),id31:id(31)});
  assert.equal(rows.total,30); assert.equal(rows.accepted,null); assert.equal(rows.last,null);
  assert.equal(rows.replacement.startedAt,first+90000);
  console.log('PASS real browser two tabs: bounded 30, later receipts across JST midnight, replacement preserved; all network intercepted');

  const c=await browser.newContext();
  await c.route('**/*',route=>route.request().url()===url?route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'}):route.abort());
  const open=async()=>{
   const p=await c.newPage();await p.goto(url);await p.addScriptTag({content:src});
   await p.evaluate(()=>{
    const host={
     location,navigator,indexedDB,
     get localStorage(){throw new DOMException('fixture denies LocalStorage','SecurityError');},
     addEventListener:addEventListener.bind(window),dispatchEvent:dispatchEvent.bind(window),CustomEvent,
     setTimeout(){return 1;},clearTimeout(){},
    };
    window.track={sent:[],imports:0};
    window.fixture=(kind)=>makeHimaStartHandoff(host,async()=>{
      track.imports++;
      if(kind==='failed')throw Error('isolated first import 503');
      if(kind==='late')await new Promise(resolve=>{track.release=resolve;});
      const send=()=>{throw Error('durable receiver required');};
      send.durable=async(slug,row)=>{track.sent.push({slug,...row});return true;};
      return {PLAY_START_DURABLE_HANDOFF:1,recordPlayStart:send};
    });
   });
   return p;
  };
  const original=await open(), receipt=id(40);
  await original.evaluate(async([id,at])=>{const q=fixture('failed');q.record(id,at,true);await q.pump();},[receipt,first]);
  assert.deepEqual(await original.evaluate(()=>({imports:track.imports,sent:track.sent})),{imports:1,sent:[]});
  await original.close();
  const slow=await open(), fast=await open();
  await slow.evaluate(()=>{window.queue=fixture('late');});
  await slow.waitForFunction(()=>typeof track.release==='function');
  assert.deepEqual(await fast.evaluate(async()=>{const q=fixture('fast');await q.pump();return track.sent;}),[
   {slug:'nayuta_no_himatsubushi',mode:'default',id:receipt,startedAt:first,legacyOwned:true},
  ]);
  assert.deepEqual(await slow.evaluate(async()=>{track.release();await queue.pump();return track.sent;}),[]);
  const d=await browser.newContext();
  await d.route('**/*',route=>route.request().url()===url?route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8>'}):route.abort());
  const fault=await d.newPage();
  await fault.goto(url);
  await fault.addScriptTag({content:src});
  const recovery=await fault.evaluate(async ({prefix,at,id,cleanId})=>{
   const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('chameleonjp-lab:pre-client-start-backup:v1:hima');
    request.onupgradeneeded=()=>request.result.createObjectStore('receipts');
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
   });
   const earlier=JSON.stringify({id,startedAt:at,legacyOwned:true});
   await new Promise((resolve,reject)=>{
    const tx=db.transaction('receipts','readwrite');
    tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    tx.objectStore('receipts').put(earlier,prefix+id);
   });
   const later=JSON.stringify({id,startedAt:at+60000,legacyOwned:true});
   const independent=JSON.stringify({id:cleanId,startedAt:at+70000,legacyOwned:true});
   localStorage.setItem(prefix+id,later);
   localStorage.setItem(prefix+cleanId,independent);
   const sent=[], delays=[];let ready=false,age=0;const now=Date.now(); const factory=indexedDB;
   Date.now=()=>now+age;
   const host={
    location,navigator,localStorage,CustomEvent,
    get indexedDB(){if(!ready)throw new DOMException('temporary IndexedDB property denial','SecurityError');return factory;},
    addEventListener:addEventListener.bind(window),dispatchEvent:dispatchEvent.bind(window),
    setTimeout(fn,delay){delays.push(delay);return 1;},clearTimeout(){},
   };
   const accept=async (slug,row)=>{sent.push({slug,...row});return true;};accept.durable=accept;
   const q=makeHimaStartHandoff(host,async()=>({PLAY_START_DURABLE_HANDOFF:1,recordPlayStart:accept}));
   await q.pump();
   const blocked=sent.slice(), firstDelay=delays[0];
   age=29999;ready=true;await q.pump();
   const early=sent.slice();
   age=31000;await q.pump();
   const stored=await new Promise(resolve=>{
    const read=db.transaction('receipts').objectStore('receipts').get(prefix+id);
    read.onsuccess=()=>resolve(read.result);
   });
   db.close();
   return {blocked,early,firstDelay,sent,stored,earlier,later,local:localStorage.getItem(prefix+id)};
  },{prefix,id:id(50),cleanId:id(51),at:first});
  assert.deepEqual(recovery.blocked,[],'an unreadable IndexedDB property must not be mistaken for no backup API');
  assert.ok(recovery.firstDelay>=29000&&recovery.firstDelay<=30000);
  assert.deepEqual(recovery.early,[],'recovery must honor the local retry delay');
  assert.deepEqual(recovery.sent,[{slug:'nayuta_no_himatsubushi',id:id(51),mode:'default',startedAt:first+70000,legacyOwned:true}]);
  assert.equal(recovery.stored,recovery.earlier);
  assert.equal(recovery.local,recovery.later);
  const partial=await fault.evaluate(async({prefix,id})=>{
   const native=localStorage;let blocked=true,age=0;const now=Date.now();
   Date.now=()=>now+age;
   const view={
    get length(){return native.length;},
    key:native.key.bind(native),
    getItem(key){
     if(blocked&&key===prefix+id)throw new DOMException('temporary key denial','SecurityError');
     return native.getItem(key);
    },
    removeItem:native.removeItem.bind(native),
   };
   const sent=[];
   const accept=async(slug,row)=>{sent.push({slug,...row});return true;};accept.durable=accept;
   const host={location,navigator,indexedDB,localStorage:view,CustomEvent,
    addEventListener:addEventListener.bind(window),dispatchEvent:dispatchEvent.bind(window),
    setTimeout(){return 1;},clearTimeout(){},
   };
   const q=makeHimaStartHandoff(host,async()=>({PLAY_START_DURABLE_HANDOFF:1,recordPlayStart:accept}));
   await q.pump();
   const first=sent.slice();
   blocked=false;age=31000;await q.pump();
   const stored=await new Promise((resolve,reject)=>{
    const open=indexedDB.open('chameleonjp-lab:pre-client-start-backup:v1:hima');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
     const db=open.result,read=db.transaction('receipts').objectStore('receipts').get(prefix+id);
     read.onsuccess=()=>{resolve(read.result);db.close();};
    };
   });
   return {first,sent,stored,local:native.getItem(prefix+id)};
  },{prefix,id:id(50)});
  assert.deepEqual(partial.first,[],'a readable store with a blocked key may contain a conflicting copy');
  assert.deepEqual(partial.sent,[]);
  assert.equal(partial.stored,recovery.earlier);
  assert.equal(partial.local,recovery.later);
  await d.close();
  const repaired=await c.newPage();await repaired.goto(url);await repaired.addScriptTag({content:src});
  const result=await repaired.evaluate(({key,id,time})=>{
   const wake=new Map();let available=false,n=0,imports=0;
   const host={location,navigator:{onLine:false},indexedDB:{open(){return {};}},
    get localStorage(){if(!available)throw Error('temporarily denied');return window.localStorage;},
    addEventListener(){},setTimeout(fn){wake.set(++n,fn);return n;},clearTimeout(i){wake.delete(i);}};
   const q=makeHimaStartHandoff(host,async()=>{imports++;throw Error('offline');});
   q.record(id,time,true);const before=localStorage.getItem(key);
   if(wake.size!==1)throw Error('independent storage retry not armed');
   available=true;for(const [i,fn] of [...wake]){wake.delete(i);fn();}
   return {before,saved:JSON.parse(localStorage.getItem(key)),imports,pending:wake.size};
  },{key:prefix+id(52),id:id(52),time:first+981});
  assert.deepEqual(result,{before:null,saved:{id:id(52),startedAt:first+981,legacyOwned:true},imports:0,pending:0});
  await repaired.close();
  const reopened=await c.newPage();await reopened.goto(url);
  assert.deepEqual(await reopened.evaluate(key=>JSON.parse(localStorage.getItem(key)),prefix+id(52)),result.saved);
  await reopened.close();
  await c.close();
  console.log('PASS '+(engine===webkit?'WebKit':'Chromium')+': LocalStorage denial and import failure recover the exact IndexedDB start once across two tabs.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1;});
