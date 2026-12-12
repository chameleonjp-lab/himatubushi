const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require("node:fs");
const html=fs.readFileSync(require("node:path").join(__dirname,"..","index.html"),"utf8");
const begin=html.indexOf("function makeHimaStartHandoff");
const end=html.indexOf("const himaHandoff=",begin);
assert.ok(begin>=0&&end>begin);
const src=html.slice(begin,end);
const make=require("node:vm").runInNewContext(src+"\nmakeHimaStartHandoff",{Date});
const prefix='hima-start-handoff:v1:';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(N,accept,{legacyOwned=false}={}){
 const rows=new Map(Array.from({length:N},(_,i)=>[prefix+id(i),JSON.stringify({id:id(i),startedAt:i,...legacyOwned&&{legacyOwned}})]));
 const observed=[];
 const mod={PLAY_START_DURABLE_HANDOFF:1,recordPlayStart:()=>{throw Error('not durable');}};
 mod.recordPlayStart.durable=async(slug,r)=>{assert.equal(slug,'nayuta_no_himatsubushi');observed.push(r);return accept(r,rows);};
 const win={navigator:{onLine:true},location:{origin:'https://chameleonjp-lab.github.io',pathname:'/himatubushi/'},localStorage:{get length(){return rows.size},key:i=>Array.from(rows.keys())[i],getItem:k=>rows.get(k)??null,removeItem:k=>rows.delete(k)},addEventListener(){},dispatchEvent(){},CustomEvent:class{},setTimeout(){return 1},clearTimeout(){}};
 const queue=make(win,async()=>mod);
 return {rows,observed,queue};
}
test('a thrown handoff retains the record but does not block a valid newer start',async()=>{
 const f=fixture(2,r=>{if(r.id===id(0))throw Error('temporary');return true;},{legacyOwned:true});
 await f.queue.pump();
 assert.deepEqual(f.observed.map(r=>[r.id,r.startedAt,r.legacyOwned]),[[id(0),0,true],[id(1),1,true]]);
 assert.ok(f.rows.has(prefix+id(0))); assert.ok(!f.rows.has(prefix+id(1)));
});
test('a full page of deferred entries cannot starve the next valid entry',async t=>{
 let now=100000;
 t.mock.method(Date,'now',()=>now);
 const f=fixture(31,r=>r.id===id(30));
 await f.queue.pump(); assert.equal(f.observed.length,30);
 now+=31000;
 await f.queue.pump();
 assert.ok(f.observed.some(r=>r.id===id(30)));
 assert.equal(f.rows.size,30);
});
test('an acknowledged older copy cannot erase the replacement written by another tab',async()=>{
 const f=fixture(1,(r,rows)=>{rows.set(prefix+r.id,JSON.stringify({...r,startedAt:60}));return true;});
 await f.queue.pump();
 assert.equal(JSON.parse(f.rows.get(prefix+id(0))).startedAt,60);
});

test('cursor wraps, successful retries clear only the originally queued receipts',async t=>{
 let now=100000, restored=false;
 t.mock.method(Date,'now',()=>now);
 const f=fixture(31,r=>restored||r.id===id(30));
 await f.queue.pump();
 now+=31000;
 await f.queue.pump();
 assert.equal(f.rows.size,30);
 assert.ok(!f.rows.has(prefix+id(30)));
 restored=true;
 now+=31000;
 await f.queue.pump();
 assert.equal(f.rows.size,0);
});

for(const scenario of ['timer','pagehide','backup pending','same ID conflict'])test('offline starts preserve the original date via '+scenario,()=>{
 const events=new Map(), timers=new Map(), rows=new Map();
 let available=false, serial=0, loads=0;
 const startedAt=Date.parse("2026-12-09T14:59:59.981Z"), receipt=id(42);
 const win={navigator:{onLine:false},location:{origin:'https://chameleonjp-lab.github.io',pathname:'/himatubushi/'},
  ...(scenario==='backup pending'?{indexedDB:{open:()=>({})}}:{}),
  get localStorage(){if(!available)throw Error('denied');return {get length(){return rows.size;},key:i=>[...rows.keys()][i],getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,v)};},
  addEventListener:(key,fn)=>events.set(key,fn),dispatchEvent(){},CustomEvent:class{},
  setTimeout(fn){timers.set(++serial,fn);return serial;},clearTimeout:n=>timers.delete(n)};
 const q=make(win,async()=>{loads++;throw Error('offline loader');});
 assert.equal(q.record(receipt,startedAt,true),false);assert.equal(rows.size,0);
 available=true;
 const expected=startedAt+(scenario==='same ID conflict'?2000:0);
 if(scenario==='same ID conflict')rows.set(prefix+receipt,JSON.stringify({id:receipt,startedAt:expected,legacyOwned:true}));
 if(scenario==='pagehide')events.get('pagehide')();
 else for(const [n,fn] of [...timers]){timers.delete(n);fn();}
 assert.equal(rows.size,1);
 assert.deepEqual(JSON.parse(rows.get(prefix+receipt)),{id:receipt,startedAt:expected,legacyOwned:true});
 assert.equal(timers.size,0);assert.equal(loads,0);
});
