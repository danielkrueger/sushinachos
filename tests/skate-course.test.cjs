const {test}=require('node:test');
const assert=require('node:assert/strict');
const {SkateRules,solve,play}=require('./helpers/skate.cjs');

const LAST=SkateRules.STAGES.length-1;
SkateRules.STAGES.forEach((_,stage)=>{for(const level of [0,5,10])test(`stage ${stage+1} can be finished at level ${level+1}, moving only on a 0.1 s beat`,()=>{
 for(let n=1;n<=4;n++){const seed=n*7919+stage,way=solve(seed,{stage,level,phase:n*3%12});assert.ok(way.done,`semente ${seed} parou em ${way.x}`);}
});});
test('the puddles can be rolled through as well as jumped, at any level',()=>{
 for(const level of [0,5,10])for(const seed of [3,7919]){const way=solve(seed,{stage:LAST,level,phase:5,puddles:'roll'});assert.ok(way.done,`semente ${seed}, nível ${level+1}, parou em ${way.x}`);}
});
for(const level of [0,5,10])test(`the turbo never makes a course impossible at level ${level+1}, wherever it is used`,()=>{
 for(let n=0;n<12;n++){const stage=n%4,seed=(n%3+1)*7919,way=solve(seed,{stage,level,phase:n,boost:300+n*173});assert.ok(way.done,`semente ${seed}, fase ${stage+1}, turbo no passo ${300+n*173}, parou em ${way.x}`);assert.ok(way.moves.some(([,m])=>m==='T'));}
});
test('a good play reaches the restaurant, brakes to a stop and reports once, with the same result at any frame size',()=>{
 for(const [seed,boost] of [[5],[77,900]]){
  const way=solve(seed,{boost});assert.ok(way.done);let ended=0;
  const plays=[1,2,5,13].map(size=>play(seed,way.moves,{size,onGameOver:()=>{ended++;}}));assert.equal(ended,4);
  for(const r of plays){assert.deepEqual([r.score,r.tick,r.actions,r.x],[plays[0].score,plays[0].tick,plays[0].actions,plays[0].x]);}
  const r=plays[0];assert.ok(r.arrivalTime>0);assert.equal(r.x,r.finish());assert.equal(r.score,r.coins+SkateRules.LENGTH/10*5);assert.ok(r.coins>=500,String(r.coins));
 }
});
test('the whole course lasts about four minutes',()=>{
 const way=solve(5),r=play(5,way.moves),time=r.tick*SkateRules.STEP;assert.ok(time>200&&time<260,String(time));
});
