const {test}=require('node:test');
const assert=require('node:assert/strict');
const {source}=require('./helpers/skate.cjs');
const load=()=>new Function(source+'\nreturn SkateRules;')();
const SkateRules=load(),{STEP}=SkateRules;
const start=(seed=1,done=()=>{})=>new SkateRules(1,1,done,seed);
const floor=(x,width,extra)=>({x,width,gap:0,obstacle:null,coin:null,ramp:false,...extra});
// Empty road with only the given platforms, and nothing new laid.
function lay(...platforms){const r=start();r.platforms=platforms.length?platforms:[floor(-800,1e6)];r.fillCourse=()=>{};return r;}
const run=(r,seconds,each)=>{for(let i=0;i<seconds/STEP&&r.state!=='ended';i++){each?.(r);r.update(STEP);}return r;};

test('rolls on its own, jumps twice in the air and recharges on landing',()=>{
 const r=lay();run(r,.5);assert.ok(r.x>100&&r.grounded);
 r.act('J');let peak=0;run(r,.35,q=>{peak=Math.max(peak,q.height);});assert.equal(r.jumps,1);
 r.act('J');assert.equal(r.jumps,2);r.act('J');assert.equal(r.actions.match(/J/g).length,2);
 run(r,.45,q=>{peak=Math.max(peak,q.height);});assert.ok(peak>150&&peak<170,String(peak));
 run(r,1);assert.ok(r.grounded);assert.equal(r.jumps,0);r.act('J');assert.equal(r.jumps,1);
});
test('a single jump stays near 84 units, as in the original',()=>{
 const r=lay();r.act('J');let peak=0;run(r,1,q=>{peak=Math.max(peak,q.height);});assert.ok(Math.abs(peak-84)<3);
});
test('space, up arrow, W, touch and click all jump; other keys do nothing',()=>{
 for(const key of [' ','ArrowUp','w','W']){const r=lay();r.onKeyDown(key);assert.equal(r.jumps,1,key);}
 const r=lay();r.onKeyDown('a');assert.equal(r.jumps,0);r.onTouchStart(3,4);assert.equal(r.jumps,1);
});
test('rolling off an edge leaves one air jump, and falling ends the play once',()=>{
 let ended=0;const r=lay(floor(-800,820));r.onGameOver=()=>{ended++;};
 run(r,.2);assert.equal(r.grounded,false);assert.equal(r.jumps,1);r.act('J');assert.equal(r.jumps,2);
 run(r,5);assert.equal(r.hitObject.kind,'gap');assert.equal(ended,1);assert.equal(r.state,'ended');run(r,1);assert.equal(ended,1);
});
test('the side of the next floor stops who falls short',()=>{
 const r=lay(floor(-800,820),floor(60,900));run(r,.6);assert.equal(r.hitObject.kind,'wall');
});
test('every obstacle crashes who stays on the ground and lets a single jump pass',()=>{
 for(const kind of Object.keys(SkateRules.SIZES).filter(k=>!SkateRules.SIZES[k][1])){
  for(const speed of [220,300]){
   const road=()=>{const r=lay(floor(-800,1e6,{obstacle:{kind,x:400}}));r.speed=speed;r.passes=speed>220?80:0;return r;};
   const r=run(road(),3);assert.equal(r.hitObject.kind,kind);
   const jumped=run(road(),2.5,q=>{if(400-q.x<speed*.4)q.jumps===0&&q.x<400&&q.act('J');});assert.equal(jumped.state,'playing',`${kind} a ${speed}`);
  }
 }
});
test('what hangs over the way crashes who stands or jumps, and lets a ducked mascot pass',()=>{
 for(const kind of SkateRules.HANGING)for(const speed of [220,300]){
  const road=()=>{const r=lay(floor(-800,1e6,{obstacle:{kind,x:400}}));r.speed=speed;r.passes=speed>220?80:0;return r;};
  assert.equal(run(road(),3).hitObject.kind,kind);
  for(const far of [.2,.3,.4,.5,.6,.7])assert.equal(run(road(),2.5,q=>{if(400-q.x<speed*far&&q.x<400&&q.jumps<2&&q.velocity<20)q.act('J');}).hitObject?.kind,kind,`salto duplo a ${far} s`);
  for(const far of [.2,.3,.4])assert.equal(run(road(),2.5,q=>{if(!q.duck&&400-q.x<speed*far&&q.x<400)q.act('D');}).state,'playing',`${kind} a ${speed}, ${far} s antes`);
 }
});
test('the gull lets who stays on the ground pass and hits who jumps in front of it',()=>{
 for(const speed of [220,300]){
  const road=()=>{const r=lay(floor(-800,1e6,{obstacle:{kind:'gull',x:400}}));r.speed=speed;r.passes=speed>220?80:0;return r;};
  assert.equal(run(road(),3).state,'playing');
  for(const far of [.2,.35,.5])assert.equal(run(road(),2.5,q=>{if(!q.jumps&&400-q.x<speed*far&&q.x<400)q.act('J');}).hitObject?.kind,'gull',`salto a ${far} s`);
 }
});
test('a puddle only makes who rolls through it slide faster for a moment',()=>{
 const road=()=>lay(floor(-800,1e6,{obstacle:{kind:'puddle',x:400}})),heard=[];
 const r=road();r.sound=name=>heard.push(name);let top=0;run(r,3,q=>{top=Math.max(top,q.gain);});assert.equal(r.state,'playing');assert.equal(top,.7);assert.equal(r.gain,0);assert.deepEqual(heard,['splash']);
 top=0;run(road(),3,q=>{top=Math.max(top,q.gain);if(!q.jumps&&q.x>325&&q.x<400)q.act('J');});assert.equal(top,0);
});
test('each stage shows its new dangers first, and no stage shows one before its time',()=>{
 const size=SkateRules.STAGE*20,known=new Set();
 const allowed=SkateRules.STAGES.map(s=>s.kinds);
 for(const {fresh,kinds} of SkateRules.STAGES){for(const k of fresh){assert.ok(kinds.includes(k),k);assert.ok(!known.has(k),k);}kinds.forEach(k=>known.add(k));}
 for(let seed=1;seed<=40;seed++){
  const Rules=load();Rules.LOOKAHEAD=1e5;const r=new Rules(1,1,null,seed),met=new Set();
  const list=r.platforms.slice(1).filter(p=>p.obstacle).map(p=>({kind:p.obstacle.kind,stage:r.stageAt(p.x-p.gap)}));
  for(const {kind,stage} of list)assert.ok(allowed[stage].includes(kind),`${kind} na fase ${stage+1}`);
  SkateRules.STAGES.forEach(({fresh},stage)=>{const first=[...new Set(list.filter(o=>o.stage===stage&&fresh.includes(o.kind)).map(o=>o.kind))];assert.deepEqual(first.slice(0,fresh.length),fresh,`semente ${seed}, fase ${stage+1}`);});
 }
 const r=lay();r.x=size-5;run(r,.1);assert.equal(r.stage,1);r.x=size*3+5;run(r,.02);assert.equal(r.stage,3);
});
test('ducking lasts 0.7 s on the ground, pulls down who is in the air and is undone by a jump',()=>{
 const r=lay();r.act('D');assert.equal(r.tall,50);run(r,.65);assert.ok(r.duck>0);run(r,.1);assert.ok(r.duck<=0);assert.equal(r.tall,82);
 r.act('J');run(r,.1);assert.ok(r.height>30);r.act('D');assert.equal(r.duck,.7);run(r,.1);assert.ok(r.grounded&&r.duck>.6);
 r.act('J');assert.equal(r.duck,0);assert.match(r.actions,/^0D\d+J\d+D\d+J$/);
});
test('down arrow, S and a swipe down duck; a tap jumps when lifted or after 70 ms',()=>{
 for(const key of ['ArrowDown','s','S']){const r=lay();r.onKeyDown(key);assert.equal(r.actions,'0D',key);}
 const swipe=lay();swipe.onTouchStart(9,50,{});swipe.onTouchMove(9,57);assert.equal(swipe.actions,'');swipe.onTouchMove(9,64);swipe.onTouchEnd(9,90,{});swipe.advance(.2);assert.equal(swipe.actions,'0D');
 const tap=lay();tap.onTouchStart(9,50,{});tap.onTouchEnd(9,50,{});tap.advance(.2);assert.equal(tap.actions,'0J');
 const gone=lay();gone.onTouchStart(9,50,{});gone.onTouchEnd(0,0);gone.advance(.2);assert.equal(gone.actions,'');
 const hold=lay();hold.onTouchStart(9,50,{});hold.advance(.04);assert.equal(hold.actions,'');hold.advance(.04);assert.match(hold.actions,/^\dJ$/);hold.onTouchMove(9,70);hold.onTouchEnd(9,70,{});assert.match(hold.actions,/^\dJ$/);
 const slow=lay();slow.onTouchStart(9,50,{});slow.advance(.1);slow.onTouchMove(9,80);slow.onTouchEnd(9,90,{});assert.match(slow.actions,/^\d+J\d+D$/);slow.advance(.1);assert.ok(slow.grounded&&slow.duck>0);
});
test('each move has its sound, and the landing is heard once',()=>{
 const r=lay(),heard=[];r.sound=name=>heard.push(name);r.act('J');run(r,.2);r.act('J');run(r,2);r.act('D');assert.deepEqual(heard,['pop','flip','land','duck']);
});
test('the turbo takes two kicks on the ground, runs 35% faster, ends by itself and waits 8 s',()=>{
 const r=lay(),heard=[];r.sound=name=>heard.push(name);r.speed=220;r.act('J');r.act('T');assert.equal(r.actions,'0J');run(r,1.5);heard.length=0;
 r.onKeyDown('Shift');assert.match(r.actions,/^0J\d+T$/);assert.equal(r.pace,r.speed);run(r,.35);assert.ok(r.gain===.5,String(r.gain));run(r,.5);assert.equal(r.gain,1);assert.ok(Math.abs(r.pace/r.speed-1.35)<1e-9);
 assert.deepEqual(heard,['kick','boost']);r.act('T');assert.equal(heard.length,2);run(r,2.3);assert.equal(r.gain,1);run(r,1);assert.equal(r.gain,0);assert.equal(r.pace,r.speed);
 r.act('T');assert.equal(r.boost,0);run(r,4);r.onKeyDown('Turbo');assert.ok(r.boost>0);
 const air=lay();air.act('J');air.onKeyDown('T');air.advance(.2);assert.equal(air.actions,'0J');air.advance(1);assert.match(air.actions,/^0J\d+T$/);assert.ok(air.boost>0);
});
test('a coin is collected only once, and the high one asks for a double jump',()=>{
 for(const [height,taps,want] of [[105,0,0],[105,1,10],[220,1,0],[220,2,10]]){
  const r=lay(floor(-800,1e6,{coin:{x:300,height,taken:false}}));let hooks=0;r.onCoin=()=>{hooks++;};
  run(r,3,q=>{if(taps>0&&q.jumps===0&&q.x>=300-q.speed*(taps>1?.72:.39)&&q.x<300)q.act('J');if(taps>1&&q.jumps===1&&q.velocity<20)q.act('J');});
  assert.equal(r.coins,want,`${height} com ${taps}`);assert.equal(hooks,want/10);assert.equal(r.score,r.coins+Math.floor(r.distance/10)*5);
 }
});
test('five points every ten meters, twenty units per meter',()=>{
 const r=lay();run(r,10);assert.equal(r.score,Math.floor(r.x/200)*5);assert.ok(r.score>=50);
});
test('a ramp throws the mascot up and keeps one jump, enough for the wide gap after it',()=>{
 for(const speed of [220,260,300])for(const ratio of [1.02,1.1]){
  const road=()=>{const r=lay(floor(-800,1200,{ramp:true}),floor(400+speed*ratio,5000));r.speed=speed;r.level=()=>(speed-220)/8;return r;};
  const idle=run(road(),5);assert.ok(['gap','wall'].includes(idle.hitObject?.kind));
  const r=run(road(),4,q=>{if(q.x>400&&q.jumps===1&&q.velocity<0)q.act('J');});assert.equal(r.state,'playing',`${speed} ${ratio}`);assert.equal(r.actions.length>0,true);
 }
});
test('the course has short, medium and long floors, wide gaps, ramps, every obstacle and high coins',()=>{
 const seen=new Set();
 for(let seed=1;seed<=40;seed++){
  const Rules=load();Rules.LOOKAHEAD=1e5;const r=new Rules(1,1,null,seed);
  const course=r.platforms;
  course.forEach((p,i)=>{seen.add(p.kind);if(p.ramp){seen.add('ramp');assert.equal(p.obstacle,null);assert.ok(course[i+1].wide);}if(p.obstacle)seen.add(p.obstacle.kind);if(p.coin)seen.add(p.coin.height);
   if(i)assert.ok(Math.abs(p.x-p.gap-course[i-1].x-course[i-1].width)<1e-6);if(p.wide)assert.equal(p.obstacle,null);});
  assert.ok(course.at(-1).home);assert.ok(course.at(-1).x+course.at(-1).width>r.finish()+2000);
 }
 for(const k of ['deck','walk','ramp','puddle',...Object.keys(SkateRules.SIZES),105,220])assert.ok(seen.has(k),String(k));
});
test('speed eases up to the level limit and stops at 300',()=>{
 const r=lay();r.passes=8;run(r,1);assert.ok(r.speed>223&&r.speed<225);run(r,2);assert.equal(r.speed,228);r.passes=500;assert.equal(r.topSpeed(),300);
});
test('the rules use only what gives the same result in every browser',()=>{
 const code=source.replace(/\/\/.*$/gm,'').replace('Math.floor(Math.random()*2**32)','0');
 for(const word of code.match(/Math\.\w+/g))assert.ok(['Math.floor','Math.min','Math.max','Math.abs','Math.imul'].includes(word),word);
 assert.doesNotMatch(code,/Date|performance|window|document/);
});
