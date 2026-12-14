'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
function cut(a,b){
  const i=html.indexOf(a),j=html.indexOf(b,i+1);
  assert.ok(i>=0&&j>i,a);
  return html.slice(i,j);
}
const source=[
  cut('const CONFIG={blockCount','function setViewportSize('),
  cut('let rankingReadSequence=','function refreshLanguage('),
  cut('function requestGameStart()','function confirmPlayerName('),
  cut('function resetRankingState()','function setRankingError()'),
  cut('async function submitScoreAndLoadRankings()','function wireRankingRetryControl('),
  cut('function showScreen(name)','function makeHimaStartHandoff('),
  cut('let himaCommittedGeneration','function unlockSound()'),
  cut('function updateTotalScore()','function paintScore()'),
  cut('function pauseGame()','function preventBrowserGesture('),
  cut('restartButton.addEventListener("click",startNewGame)','window.addEventListener("orientationchange"'),
  cut('playArea.addEventListener("pointerdown",event=>','playArea.addEventListener("contextmenu"')
].join('\n');

function game([width,height],name=''){
  const times=[],starts=[],painted=[],rpc=[],noop=()=>{},rect={left:0,width,height};
  let timer,raf,random=0,seq=0;
  const element=()=>({style:{},classList:{toggle:noop,add:noop,remove:noop},
    addEventListener(k,f){this[k]=f},getBoundingClientRect:()=>rect});
  const c={
    window:{...element(),setTimeout:f=>times.push(f)},ctx:new Proxy({arc:(x,y)=>painted.push([x,y])},{get:(o,k)=>o[k]||noop}),
    setInterval:f=>{timer=f;return 1},clearInterval:()=>{timer=null},performance:{now:()=>0},
    requestAnimationFrame:f=>{raf=f;return 1},cancelAnimationFrame:()=>{raf=null},
    translator:{format:String,t:String},playerNameInput:{value:name,blur:noop},
    Math:Object.assign(Object.create(Math),{random:()=>++random%97/97}),
    crypto:{randomUUID:()=>String(++seq)},himaHandoff:{record:id=>starts.push({id,ball:c.snap().balls[0],paint:painted.at(-1)})},
    HimaClient:{captureParticipation:displayName=>({displayName,participates:!!displayName})},
    screens:{game:element(),home:element(),score:element()},
    GAME_SLUG:'nayuta_no_himatsubushi',CLIENT_VERSION:'himatsubushi-ranking-v1',
    createSupabaseClient:()=>({rpc:(method,args)=>{rpc.push([method,args]);return {data:{}}}}),
    validateNormalScoreAck8:()=>({ok:true,receipt:{}}),loadRankingsOnly:async()=>true
  };
  for(const key of ['clearResultImage','prepareResultImage','unlockSound','savePlayerName','playEffect',
    'setBestScore','paintScore','setViewportSize','updateRankingRetryControl','setScoreActionsEnabled',
    'paintOnlineStatus','renderScoreSyncResult'])c[key]=noop;
  for(const key of ['playArea','canvas','pauseOverlay','pauseButton','countdownOverlay','countdownNumber',
    'restartButton','finishButton','playerNameError','minusScoreEl','totalScoreEl','scoreSyncCard',
    'scoreSyncDetails','rankingCard','rankingList'])c[key]=element();
  vm.runInNewContext(source+'\nthis.snap=()=>JSON.stringify({view,gameState,paddle,balls,blocks,W,H,totalScore});',c);
  const read=c.snap;
  c.snap=()=>JSON.parse(read());
  c.requestGameStart();
  while(times.length)times.shift()();
  return {c,starts,rpc,draws:()=>random,tick:()=>timer(),frame:(now=16.67)=>raf(now),
    resize:([width,height],notify=true)=>{Object.assign(rect,{width,height});if(notify)c.window.resize()}};
}
const tall=[402,826],wide=[874,354],short=[402,714];
for(const [label,from,to,phase] of [
  ['portrait to landscape',tall,wide,'countdown'],
  ['landscape to portrait',wide,tall,'countdown'],
  ['toolbar',tall,short,'countdown'],
  ['playing before first step',tall,wide,'ready'],
  ['paused before first step',tall,short,'pause'],
  ['layout precedes resize event',tall,wide,'deferred']
])test(label,()=>{
  const g=game(from,'test'),before=g.c.snap(),draws=g.draws();
  g.tick();g.tick();
  if(phase==='countdown')g.resize(to);
  g.tick();
  if(phase==='pause')g.c.pauseGame();
  if(phase!=='countdown')g.resize(to,phase!=='deferred');
  if(phase==='pause'){g.frame();g.c.resumeGame()}
  assert.equal(g.starts.length,0);
  g.frame();
  const after=g.c.snap(),fresh=game(to).c.snap();
  assert.equal(after.gameState,'playing');
  assert.equal(g.starts.length,1);
  assert.equal(g.rpc.length,0);
  assert.deepEqual(g.starts[0].ball,fresh.balls[0]);
  assert.deepEqual(g.starts[0].paint,[fresh.balls[0].x,fresh.balls[0].y]);
  assert.ok(after.balls[0].y<fresh.balls[0].y);
  assert.deepEqual(after.blocks,fresh.blocks);
  assert.deepEqual(after.paddle,fresh.paddle);
  assert.equal(g.draws(),draws);
  assert.equal(after.blocks.length,before.blocks.length);
});
for(const name of ['','test'])test('count, progress, finish and restart: '+(name||'anonymous'),async()=>{
  const g=game(tall,name);
  g.c.playArea.pointerdown({target:{closest:()=>null},clientX:108,preventDefault(){}});
  g.tick();g.tick();g.tick();
  g.frame();
  const first=g.c.snap();
  assert.equal(first.paddle.x,62);
  g.resize([402,820]);
  assert.deepEqual(g.c.snap().balls,first.balls);
  g.frame(33.34);
  assert.equal(g.starts.length,1);
  g.c.finishGame();
  await Promise.resolve();await Promise.resolve();
  assert.equal(g.rpc.length,name?1:0);
  if(name){
    assert.equal(g.rpc[0][0],'submit_score');
    assert.equal(g.rpc[0][1].p_display_name,name);
    assert.equal(g.rpc[0][1].p_score,first.totalScore);
  }
  g.c.restartButton.click();
  g.resize(wide);
  g.tick();g.tick();g.tick();g.frame();
  assert.equal(g.c.snap().gameState,'playing');
  assert.deepEqual(g.starts.map(s=>s.id),['1','2']);
});

test('an ordinary first frame and subsequent resize do not reset physical progress',()=>{
  const g=game(tall);
  g.tick();g.tick();g.tick();
  assert.equal(g.starts.length,0);
  g.frame();
  const started=g.c.snap();
  assert.equal(g.starts.length,1);
  assert.equal(started.gameState,'playing');
  g.resize([410,846]);
  g.frame(33.34);
  const advanced=g.c.snap();
  assert.ok(advanced.balls[0].y<started.balls[0].y);
  assert.ok(advanced.balls[0].x<started.balls[0].x);
  assert.equal(g.starts.length,1);
});
