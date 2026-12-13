const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const cut=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return html.slice(i,j)};
const source=[cut('const CONFIG={blockCount','function setViewportSize('),cut('function clearGameCache()','const HIMA_DURABLE_START_HANDOFF'),
  cut('let himaCommittedGeneration','function update(delta)'),cut('function shuffle(array)','\n'),
  cut('finishButton.addEventListener("click",()=>{clearGameCache()', '\n')].join('\n');
for(const deny of ['sessionStorage','localStorage','both','remove','neither'])test('can launch, replay and return with storage '+deny,()=>{
  const starts=[],removed=[],noop=()=>{},overlay={classList:{add:noop,remove:noop}};
  let home,tick,frame;
  const ctx={crypto:require('node:crypto'),playGeneration:0,HIMA_DURABLE_START_HANDOFF:false,
    himaHandoff:{record:(...args)=>starts.push(args)},pauseOverlay:overlay,countdownOverlay:overlay,
    pauseButton:{},countdownNumber:{},finishButton:{addEventListener:(k,f)=>home=f},translator:{t:noop,format:String},
    clearInterval:noop,setInterval:f=>{tick=f;return 1},requestAnimationFrame:f=>{frame=f;return 1},cancelAnimationFrame:noop,
    update:noop,performance:{now:()=>0},resetRankingState:noop,draw:noop,resizeCanvas:noop,playEffect:noop,updateHud:noop};
  vm.runInNewContext(`function showScreen(s){view=s}\n`+source+'\nthis.inspect=()=>[view,gameState,blocks.length]',ctx);
  for(const k of ['sessionStorage','localStorage'])Object.defineProperty(ctx,k,{get(){
    if(deny===k||deny==='both')throw Error('denied');
    return {removeItem(key){if(deny==='remove')throw Error('read only');removed.push(k+':'+key);}};
  }});
  for(let n=0;n<2;n++){
    ctx.startNewGame();tick();tick();tick();assert.equal(starts.length,n);
    frame(16);frame(32);assert.equal(starts.length,n+1);assert.equal(starts[n][2],true);
    assert.deepEqual([...ctx.inspect()],['game','playing',200]);
    home();assert.deepEqual([...ctx.inspect()],['home','idle',200]);
  }
  assert.notEqual(starts[0][0],starts[1][0]);
  for(const k of ['sessionStorage','localStorage'])assert.equal(removed.filter(v=>v===k+':hima-tsu-bushi-current-game').length,
    [k,'both','remove'].includes(deny)?0:4);
});
