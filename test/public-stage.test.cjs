'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const bytes=fs.readFileSync(path.join(root,'index.html'));
const html=bytes.toString('utf8');
const manifest=JSON.parse(fs.readFileSync(path.join(root,'publish-manifest.json'),'utf8'));
const scripts=[...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
test('the public candidate preserves the reviewed runtime bytes',()=>{
  assert.deepEqual(manifest.runtimeFiles,['index.html','social-card.jpg']);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),manifest.runtimeSHA256);
  assert.equal(manifest.runtimeSHA256,'b7fb34e1948ea3bb3c96e12301f5634aa2c370c419dddb1a77b9afc544f99af9');
});
test('standalone editable sources match the scripts actually included in the page',()=>{
  for(const [id,file] of Object.entries(manifest.inlineSources)){
    const entries=scripts.filter(entry=>entry[1].includes('id="'+id+'"'));
    assert.equal(entries.length,1,id);
    const source=fs.readFileSync(path.join(root,file),'utf8');
    if(id==='hima-catalog')assert.deepEqual(JSON.parse(entries[0][2]),JSON.parse(source));
    else assert.equal(entries[0][2].trim(),source.trim(),id);
  }
});
test('scripts compile without executing the game or external library',()=>{
  for(const entry of scripts){
    if(/\bsrc=/.test(entry[1])||/application\/json/.test(entry[1]))continue;
    new vm.Script(entry[2]);
  }
  const sources=scripts.map(entry=>/\bsrc="([^"]+)"/.exec(entry[1])?.[1]).filter(Boolean);
  assert.deepEqual(sources,manifest.externalRuntime);
});
test('15 catalogs of 77 keys and unchanged game identity are explicit',()=>{
  const catalog=JSON.parse(fs.readFileSync(path.join(root,'locales.json'),'utf8'));
  assert.deepEqual(Object.keys(catalog).sort(),['ja','en','es','pt-BR','zh-Hans','fr','de','ko','ru','it','zh-Hant','id','tr','vi','th'].sort());
  const keys=Object.keys(catalog.en).sort();assert.equal(keys.length,77);
  for(const locale of Object.keys(catalog))assert.deepEqual(Object.keys(catalog[locale]).sort(),keys,locale);
  assert.ok(html.includes('const GAME_SLUG="nayuta_no_himatsubushi";'));
  assert.ok(html.includes(manifest.canonicalURL));
  assert.ok(html.includes('ranking.html?game=nayuta_no_himatsubushi'));
  assert.equal(manifest.title,'暇をつぶそう');
  assert.ok(html.includes('<title>🦈暇をつぶそう🫧</title>'));
});
test('canonical share page declares its exact versioned publication asset for OG and X',()=>{
  const canonical='https://chameleonjp-lab.github.io/himatubushi/';
  const image=canonical+'social-card.jpg';
  assert.equal(manifest.canonicalURL,canonical);
  assert.equal(manifest.thumbnail.status,'prepared-pending-publication');
  const entries=[
    ['rel','canonical','href',canonical],
    ['property','og:url','content',canonical],
    ['property','og:image','content',image],
    ['name','twitter:image','content',image],
    ['name','twitter:card','content','summary_large_image'],
    ['property','og:image:type','content','image/jpeg'],
    ['property','og:image:width','content','1200'],
    ['property','og:image:height','content','630']
  ];
  for(const [a,k,b,v] of entries){
    assert.equal(html.split(a+'="'+k+'" '+b+'="'+v+'"').length,2,k);
  }
  assert.equal(require('../client-core.cjs').publicUrl,canonical);
  assert.ok(html.includes('const PUBLIC_URL="'+canonical+'";'));
  const imageBytes=fs.readFileSync(path.join(root,'social-card.jpg'));
  const baseline=Buffer.from([255,192,0,17,8,2,118,4,176,3]);
  assert.ok(imageBytes.includes(baseline),'1200 by 630 baseline JPEG');
  assert.equal(crypto.createHash('sha256').update(imageBytes).digest('hex'),manifest.thumbnail.sha256);
});
test('home and score expose native links to the established experiment leaderboard',()=>{
  const href='https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html?game=nayuta_no_himatsubushi';
  const sections=[
    ['homeScreen','nameScreen','homeRankingLink'],
    ['scoreScreen','toast','scoreRankingLink']
  ];
  for(const [start,end,id] of sections){
    const i=html.indexOf('id="'+start+'"');
    assert.ok(i>=0,start);
    let j=html.indexOf('id="'+end+'"',i+1);
    if(j<0)j=html.indexOf('</main>',i+1);
    assert.ok(j>i,end);
    const view=html.slice(i,j);
    const matches=[...view.matchAll(/<a\b[^>]*><\/a>|<a\b[^>]*>[^<]+<\/a>/g)];
    const links=matches.map(x=>x[0]).filter(x=>x.includes('id="'+id+'"'));
    assert.equal(links.length,1,id);
    assert.ok(links[0].includes('href="'+href+'"'));
    assert.ok(links[0].includes('data-i18n="ranking"'));
    assert.ok(links[0].endsWith('>ランキング</a>'));
    assert.ok(links[0].includes('target="_blank" rel="noopener noreferrer"'));
    assert.ok(!/\b(?:onclick|hidden|aria-disabled|tabindex)=/.test(links[0]));
    if(start==='scoreScreen')assert.ok(view.indexOf(links[0])>view.indexOf('id="finishButton"')&&view.indexOf(links[0])<view.indexOf('id="scoreSyncCard"'));
  }
  const catalog=JSON.parse(fs.readFileSync(path.join(root,'locales.json'),'utf8'));
  assert.equal(Object.keys(catalog).length,15);
  assert.ok(Object.values(catalog).every(row=>typeof row.ranking==='string'&&row.ranking.trim()));
  assert.match(html,/\.ranking-detail-link:focus-visible\s*\{/);
});

test('unsent play survives first module failure and keeps its original time and route',async()=>{
  const source=html.slice(html.indexOf('const HIMA_DURABLE_START_HANDOFF='),
    html.indexOf('    function startNewGame()'));
  const storage=new Map(), events=new Map(), sent=[];
  const start=Date.UTC(2026,11,7,14,59,58);
  let now=start, unavailable=true;
  const uuid='12345678-1234-4abc-8def-123456789abc';
  const key='hima-start-handoff:v1:'+uuid;
  const win={
    location:{origin:'https://chameleonjp-lab.github.io',pathname:'/himatubushi/'},
    localStorage:{get length(){return storage.size},key:i=>[...storage.keys()][i],
      getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    navigator:{onLine:true},addEventListener:(type,fn)=>events.set(type,fn),
    setTimeout:()=>1,clearTimeout:()=>{},dispatchEvent:()=>{},CustomEvent:class{},
    crypto:{randomUUID:()=>uuid}
  };
  const fixture=async()=>{
    if(unavailable)throw new Error('isolated first import failure');
    const legacy=()=>{throw new Error('durable acknowledgement preferred')};
    legacy.durable=async (slug,request)=>{sent.push({slug,request});return true;};
    return {PLAY_START_DURABLE_HANDOFF:1,recordPlayStart:legacy};
  };
  const boot=()=>{
    const code='const playGeneration=9, gameState="playing", view="game";\n'+
      source.replaceAll('import(/* @vite-ignore */','fixture(')+
      '\nreturn {commit:recordHimaCommittedStart,pump:himaHandoff.pump};';
    return new Function('window','globalThis','Date','fixture',code)(win,win,{now:()=>now},fixture);
  };
  const first=boot();first.commit(9);first.commit(9);await first.pump();
  assert.deepEqual(JSON.parse(storage.get(key)),{id:uuid,startedAt:start,legacyOwned:true});
  assert.equal(sent.length,0);

  unavailable=false;now+=180000;
  const reopened=boot();await reopened.pump();
  assert.deepEqual(sent,[{slug:'nayuta_no_himatsubushi',
    request:{id:uuid,mode:'default',startedAt:start,legacyOwned:true}}]);
  assert.equal(storage.has(key),false);
});
