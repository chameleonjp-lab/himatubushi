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
 const browser=await(engine===webkit?webkit.launch():chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']}));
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
  await c.close();
  console.log('PASS '+(engine===webkit?'WebKit':'Chromium')+': LocalStorage denial and import failure recover the exact IndexedDB start once across two tabs.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1;});
