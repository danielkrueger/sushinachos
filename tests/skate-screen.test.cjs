const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {SkateRules,solve,play}=require('./helpers/skate.cjs');
const main=fs.readFileSync('js/main.js','utf8').replaceAll('\r\n','\n');
const piece=name=>main.match(new RegExp(`    function ${name}\\([\\s\\S]*?\\n    \\}`))[0];

// The real loop, hold and input functions of main.js around the real rules, with a clock moved by hand.
function screen(seed,moves){
 const frames=new Map(),timers=new Map(),log=[];let id=0,now=0;
 const element=()=>({textContent:'',classList:{toggle(){},contains:()=>false}}),elements={};
 const document={getElementById:n=>elements[n]??=element()};
 const scope=vm.createContext({Math,document,performance:{now:()=>now},
  window:{ChefJohnAudio:{pause:()=>log.push('pause'),unlock:()=>log.push('unlock')}},
  requestAnimationFrame:f=>{frames.set(++id,f);return id;},cancelAnimationFrame:n=>frames.delete(n),
  setTimeout:f=>{timers.set(++id,f);return id;},clearTimeout:n=>timers.delete(n)});
 vm.runInContext(`let currentGame,currentGameType='skate',finished=false,tutorial=false,isPaused=false,held=false,hasMusic=false,waitingSeed=false,lastTime=0,playElapsed=0,animationFrameId=null,releaseTimer=null,trackedDeliveryStage=-1,cachedCanvasRect={left:0,top:0};
 const upright={matches:false},RELEASE=800,is3D=()=>true;
 const updateRunnerTurboUI=()=>{},updateCanvasRect=()=>{},getCanvasCoords=(x,y)=>({x,y});
 ${['checkOrientation','release','gameLoop','touchOf','handleTouchStart','handlePointerStart','handleKeyDown'].map(piece).join('\n')}
 this.api={set game(g){currentGame=g},turn(v){upright.matches=v;checkOrientation()},begin(){animationFrameId=requestAnimationFrame(gameLoop)},tap(){handleTouchStart({preventDefault(){},touches:[{clientX:1,clientY:1}]});handlePointerStart(1,1);handleKeyDown({key:' ',preventDefault(){}})},get elapsed(){return playElapsed}}`,scope);
 const run=new SkateRules(1,1,()=>{},seed);run.render=()=>{};let next=0;const update=run.update;
 run.update=dt=>{while(moves[next]?.[0]===run.tick)run.act(moves[next++][1]);update.call(run,dt);};
 scope.api.game=run;
 return {run,log,api:scope.api,frame(ms=1000/60){now+=ms;const list=[...frames.values()];frames.clear();list.forEach(f=>f(now));},wait(){now+=800;const list=[...timers.values()];timers.clear();list.forEach(f=>f());}};
}
test('turning the phone in the middle of a play loses nothing',()=>{
 const {moves}=solve(5),whole=play(5,moves),s=screen(5,moves),{run}=s;
 s.api.begin();
 for(let turn=0;run.state!=='ended';turn++){
  for(let i=0;i<97&&run.state!=='ended';i++)s.frame();
  if(run.state==='ended')break;
  const before=JSON.stringify([run.x,run.height,run.velocity,run.tick,run.clock,run.score,run.actions,s.api.elapsed]);
  const same=()=>assert.equal(JSON.stringify([run.x,run.height,run.velocity,run.tick,run.clock,run.score,run.actions,s.api.elapsed]),before);
  s.log.length=0;s.api.turn(true);for(let i=0;i<20;i++){s.frame(400);s.api.tap();}
  same();assert.deepEqual(s.log,['pause']);
  // Back to lying down: a moment to hold the phone, still frozen, then it goes on.
  s.api.turn(false);s.frame();s.api.tap();same();s.wait();same();assert.deepEqual(s.log,['pause','unlock']);
 }
 assert.deepEqual([run.score,run.actions,run.tick],[whole.score,whole.actions,whole.tick]);
});
test('the 3D skate only draws: it inherits the rules and overrides none of them',()=>{
 const body=fs.readFileSync('js/3d/skate.js','utf8').split('class Skate3D extends SkateRules')[1];
 const methods=[...body.matchAll(/^    (\w+)\(.*\{/gm)].map(m=>m[1]).sort();
 assert.deepEqual(methods,['advance','brakeTime','constructor','detail','onCoin','preview','render','resize']);
});
