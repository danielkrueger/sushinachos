const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {play,load,GAMES}=require('./helpers/ninja.cjs');
const FILE='tests/fixtures/ninja-partidas.json';

// Partidas gravadas com o jogo de antes da versão 3D. Para regravar depois de uma mudança de regra pedida: NINJA_GRAVAR=1 node --test tests/ninja-rules.test.cjs
test('whole games play exactly as they did before the 3D version',()=>{
 const played=GAMES.map(options=>{const {log,sounds,...end}=play(options);return {...options,...end,events:log.length,log:createHash('sha256').update(log.join('\n')).digest('hex'),sounds:createHash('sha256').update(sounds).digest('hex')};});
 if(process.env.NINJA_GRAVAR)fs.writeFileSync(FILE,JSON.stringify(played,null,1)+'\n');
 assert.deepEqual(played,JSON.parse(fs.readFileSync(FILE,'utf8')));
});
function game(change={}){const {Game,sounds}=load(5),ends=[],g=new Game({getContext:()=>({})},400,800,s=>ends.push(s));g.start();Object.assign(g,change);return {g,sounds,ends};}
const item=(o={})=>({id:'sushi',x:200,y:400,vx:0,vy:0,gravity:0,size:50,pts:3,rot:0,rotSpeed:0,bad:false,...o});
test('points, combo up to 4x and the combo reset of every new gesture',()=>{
 const {g,sounds}=game({items:[60,120,180,240,300].map(x=>item({x}))});
 g.onTouchStart(10,400);for(const x of [60,120,180,240,300])g.onTouchMove(x,400);
 assert.equal(g.combo,5);assert.equal(g.score,3*(1+2+3+4+4));assert.deepEqual(sounds,['slice','slice','slice','slice','slice']);
 g.onTouchEnd(0,0);assert.equal(g.combo,0);
 g.items=[item({id:'special',isCoin:true,pts:10})];g.onTouchStart(150,400);g.onTouchMove(250,400);assert.equal(g.score,52);assert.equal(sounds.at(-1),'coin');
});
test('the cutting area is a circle of 65% of the size around the centre of the item',()=>{
 for(const [gap,cut] of [[32.4,true],[32.6,false]]){const {g}=game({items:[item()]});g.onTouchStart(100,400+gap);g.onTouchMove(300,400+gap);assert.equal(g.items.length,cut?0:1,String(gap));}
 const {g}=game({items:[item()]});g.onTouchStart(200,400);assert.equal(g.items.length,1);g.onTouchMove(201,400);assert.equal(g.items.length,1);g.onTouchMove(202,400);assert.equal(g.items.length,0);
});
test('food or coin that falls costs a life, dishes do not, and the third ends the game once',()=>{
 const fall=o=>item({y:901,vy:10,...o}),{g,ends}=game({items:[fall({id:'plate',bad:true,dish:true})]});
 g.update(.01);assert.equal(g.lives,3);assert.equal(g.items.length,0);
 for(const [o,left] of [[{},2],[{id:'special',isCoin:true},1],[{},0]]){g.items=[fall(o)];g.update(.01);assert.equal(g.lives,left);}
 assert.equal(g.isGameOver,true);assert.deepEqual(ends,[]);g.update(.2);assert.deepEqual(ends,[]);g.update(.1);g.update(1);assert.deepEqual(ends,[0]);
});
test('cutting a plate or a glass ends the game at once and spares what was behind it',()=>{
 for(const id of ['plate','glass']){const {g,ends}=game({score:12,lives:3,items:[item(),item({id,bad:true,dish:true})]});g.onTouchStart(100,400);g.onTouchMove(300,400);assert.equal(g.isGameOver,true);assert.equal(g.score,12);assert.equal(g.lives,3);assert.equal(g.items.length,1);g.update(.3);assert.deepEqual(ends,[12]);}
});
test('the level goes up every 15 seconds and brings the waves closer, down to 0.75 s',()=>{
 const {g}=game();const seen=[];g.spawnWave=()=>{};
 for(let t=0;t<120*60;t++){const level=g.level;g.update(1/60);if(g.level!==level)seen.push([g.level,Math.round(t/60),Math.round(g.waveInterval*100)/100]);}
 assert.deepEqual(seen.slice(0,7),[[2,15,1.06],[3,30,.99],[4,45,.92],[5,60,.85],[6,75,.78],[7,90,.75],[8,105,.75]]);
});
test('starting again clears everything',()=>{
 const {g}=game({items:[item()],score:9,lives:1,level:6,combo:3});g.onTouchStart(1,1);g.start();
 assert.deepEqual([g.score,g.lives,g.level,g.combo,g.items.length,g.waveInterval,g.slicing,g.isGameOver],[0,3,1,0,0,1.2,false,false]);
});
