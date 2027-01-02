const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {registerHooks}=require('node:module');
const {load}=require('./helpers/ninja.cjs');

// O Node não lê o importmap do index.html: resolve aqui os mesmos endereços.
const vendor=pathToFileURL(path.resolve('js/3d/vendor/three-0.185.0')).href;
registerHooks({resolve(name,context,next){
 if(name==='three')return {url:`${vendor}/three.module.min.js`,format:'module',shortCircuit:true};
 if(name.startsWith('three/addons/'))return {url:name.replace('three/addons',`${vendor}/addons`),format:'module',shortCircuit:true};
 return next(name,context);
}});
const modules=async()=>{
 globalThis.window??={};
 globalThis.NinjaRules??=vm.runInThisContext(`(()=>{${fs.readFileSync('js/pizza-ninja.js','utf8')};return NinjaRules})()`);
 const [THREE,ninja,food,sounds]=await Promise.all([import('three'),import('../js/3d/ninja.js'),import('../js/3d/ninja-food.js'),import('../js/3d/ninja-sounds.js')]);
 return {THREE,...ninja,...food,...sounds};
};
const SCREENS=[[390,844],[844,390],[1000,900],[1920,1080]];

test('an item is drawn exactly where the rules cut it, upright, sideways and on wide screens',async()=>{
 const {THREE,fitPlane,Ninja3D}=await modules();
 for(const [w,h] of SCREENS)for(const [tilt,turn,x] of [[.085,0,0],[.06,.011,.1],[-.1,-.13,-.1]]){
  const camera=new THREE.PerspectiveCamera(),plane=new THREE.Group(),at=new THREE.Vector3(),game=new Ninja3D(null,w,h,null);
  camera.add(plane);camera.position.set(x,2.25,7.2);camera.quaternion.setFromEuler(new THREE.Euler(tilt,turn,0,'YXZ'));fitPlane(camera,plane,w,h);camera.updateMatrixWorld(true);
  for(const fx of [0,.15,.5,.85,1])for(const fy of [.05,.4,.95]){
   // Mesma conta de drawItems: regras -> plano -> tela.
   const ix=game.w*fx,iy=h*fy;at.set(ix+game.shift-w/2,h/2-iy,0).applyMatrix4(plane.matrixWorld).project(camera);
   assert.ok(Math.abs((at.x+1)/2*w-(ix+game.shift))<1e-3&&Math.abs((1-at.y)/2*h-iy)<1e-3,`${w}x${h} ${fx} ${fy}`);
  }
 }
});
test('touches on the screen reach the rules at the drawn place, and the cut area has not changed',async()=>{
 const {Ninja3D}=await modules(),calls=[],stage={resize(){},draw(){},cut:(item,pts)=>calls.push([item.id,pts]),combo(){},missed(){},over(){},broke(){}};
 for(const [w,h] of SCREENS)for(const [far,hit] of [[.6,true],[.64,true],[.66,false],[.9,false]]){
  const game=new Ninja3D(stage,w,h,null);calls.length=0;
  const item={...game.itemTypes[0],x:game.w*.3,y:h*.5,vx:0,vy:0,gravity:1,size:50,rot:0,rotSpeed:0,lifeTime:0};game.items.push(item);
  const sx=item.x+game.shift,y=item.y+far*item.size;
  game.onTouchStart(sx-80,y);game.onTouchMove(sx+80,y);game.onTouchEnd(sx+80,y);
  assert.equal(calls.length,hit?1:0,`${w}x${h} ${far}`);assert.equal(game.score,hit?3:0);
 }
});
test('the 3D game plays the very same match as the rules',async()=>{
 const {Ninja3D}=await modules(),stage={resize(){},draw(){},cut(){},combo(){},missed(){},over(){},broke(){},levelUp(){}},real=Math.random,{seeded}=require('./helpers/ninja.cjs');
 const run=Game=>{Math.random=seeded(99);const g=new Game(stage);const log=[];for(let f=0;f<60*40&&!g.isGameOver;f++){g.advance?g.advance(1/60):g.update(1/60);const i=g.items.find(i=>!i.bad&&i.y<500);if(i&&f%7===0){g.onTouchStart(i.x-30,i.y);g.onTouchMove(i.x+30,i.y);g.onTouchEnd(0,0);}log.push([g.score,g.lives,g.level,g.items.length].join());}return log;};
 globalThis.requestAnimationFrame??=()=>0;globalThis.cancelAnimationFrame??=()=>{};
 try{assert.deepEqual(run(class extends Ninja3D{constructor(s){super(s,390,844,null);}}),run(class extends NinjaRules{constructor(){super(390,844,null);}}));}finally{Math.random=real;}
});
test('the 3D game only draws: no rule is rewritten',()=>{
 const body=fs.readFileSync('js/3d/ninja.js','utf8').split('class Ninja3D extends NinjaRules')[1];
 for(const name of ['start','update','spawnWave','sliceItem','checkCollisions','gameOver'])assert.doesNotMatch(body,new RegExp(`^    ${name}\\(`,'m'),name);
 assert.doesNotMatch(body,/this\.(score|lives|level|combo|waveInterval)\s*[-+]?=[^=]/);
});

// Volume fechado por triângulos: só dá certo se o corte não deixar buraco nem face ao contrário.
const volume=solids=>solids.reduce((sum,{p})=>{for(let i=0;i<p.length;i+=9)sum+=(p[i]*(p[i+4]*p[i+8]-p[i+5]*p[i+7])-p[i+1]*(p[i+3]*p[i+8]-p[i+5]*p[i+6])+p[i+2]*(p[i+3]*p[i+7]-p[i+4]*p[i+6]))/6;return sum;},0);
test('cutting splits solids into two closed halves that show the filling',async()=>{
 const {THREE,splitSolids}=await modules(),shapes={caixa:new THREE.BoxGeometry(1,.6,.4,3,3,3),bola:new THREE.SphereGeometry(.5,20,14),rosca:new THREE.TorusGeometry(.5,.12,10,24),cone:new THREE.CylinderGeometry(.35,.05,.9,20)};
 for(const [name,geometry] of Object.entries(shapes))for(const way of [[1,0,0],[0,1,0],[.6,.7,.2],[-.3,.5,.8]])for(const offset of [0,.07]){
  const g=geometry.index?geometry.toNonIndexed():geometry,solid={p:g.attributes.position.array,n:g.attributes.normal.array,t:g.attributes.uv.array,material:'fora',inside:'dentro',layer:0};
  const whole=volume([solid]),[a,b]=splitSolids([solid],new THREE.Vector3(...way).normalize(),offset),label=`${name} ${way} ${offset}`;
  assert.ok(volume(a)>0&&volume(b)>0,label);assert.ok(Math.abs(volume(a)+volume(b)-whole)<whole*.01,`${label}: ${volume(a)} + ${volume(b)} = ${whole}`);
  // Cada metade fechada sozinha: a soma das áreas orientadas é zero.
  for(const half of [a,b]){const s=new THREE.Vector3(),u=new THREE.Vector3(),v=new THREE.Vector3(),o=new THREE.Vector3();for(const {p} of half)for(let i=0;i<p.length;i+=9){o.fromArray(p,i);u.fromArray(p,i+3).sub(o);v.fromArray(p,i+6).sub(o);s.add(u.cross(v));}assert.ok(s.length()<1e-3,`${label} aberta: ${s.length()}`);}
  for(const half of [a,b])assert.ok(half.some(s=>s.material==='dentro'),label);
 }
});

test('every sound effect runs with the tools the audio hands over, and the combo climbs in pitch',async()=>{
 const {effects}=await modules(),tones=[],param={setValueAtTime(){},exponentialRampToValueAtTime(){}},node=()=>({gain:param,frequency:param,Q:{},connect:n=>n,start(){},stop(){}});
 const kit={ctx:{currentTime:0,sampleRate:100,createBuffer:()=>({sampleRate:100,getChannelData:()=>new Float32Array(100)}),createBufferSource:node,createBiquadFilter:node,createGain:node},out:{},tone:f=>tones.push(f),vibrate(){}};
 for(const name of Object.keys(effects))assert.doesNotThrow(()=>effects[name](kit),name);
 const first=n=>{tones.length=0;effects['ninja-slice'](kit,n);return tones[0];};let last=0;
 for(let n=1;n<=8;n++){const f=first(n);assert.ok(f>last,`${n}`);last=f;}
 const used=[...fs.readFileSync('js/3d/ninja.js','utf8').matchAll(/'(ninja-[a-z]+)'/g)].map(m=>m[1]).filter(n=>effects[n]||!fs.existsSync(`js/3d/${n}.js`));
 for(const name of used)assert.ok(effects[name],name);
});

// ---- Ligação com a página ----
const main=fs.readFileSync('js/main.js','utf8');
test('the menu opens the 3D game, and a failure keeps this match in 2D',()=>{
 const is3D=flat=>vm.runInNewContext(`${main.match(/const is3D = .*;/)[0]}is3D`,{flat});
 assert.equal(is3D(false)('ninja'),true);assert.equal(is3D(true)('ninja'),false);
 assert.equal(is3D(false)('runner'),true);assert.equal(is3D(false)('catcher'),false);
 assert.match(main,/get\('ninja'\) === '3d'\) startGame\('ninja'\)/);
});
test('the end of a match reports the graphics level and the frame rate',async()=>{
 const {Ninja3D}=await modules(),{createTally}=await import('../js/3d/pace.js'),game=new Ninja3D(null,390,844,null);
 assert.equal(game.detail(),undefined);game.tally=createTally('media');for(let i=0;i<120;i++)game.tally.frame(1/60);game.tally.change('baixa');
 assert.deepEqual(game.detail(),{detail_start:'media',detail_end:'baixa',detail_changes:1,fps:60});
});
test('the cover and the tutorial pictures are in the repository',()=>{
 assert.match(fs.readFileSync('js/covers.js','utf8'),/assets\/ninja-3d-cover\.jpg/);assert.match(fs.readFileSync('css/ninja-3d.css','utf8'),/assets\/ninja-3d-guide\.webp/);
 for(const file of ['ninja-3d-open-tall.jpg','ninja-3d-open-mid.jpg','ninja-3d-open-wide.jpg','ninja-3d-cover.jpg','ninja-3d-guide.webp'])assert.ok(fs.existsSync(`assets/${file}`),file);
});
test('when 3D fails in the middle, the 2D game goes on from the same point, paused and without music',()=>{
 const source=main.match(/function playFlat\(old\) \{[\s\S]*?\r?\n    \}/)[0],calls=[],{Game}=load(5),Rules=load(5,'NinjaRules').Game;
 const old=new Rules(390,844,()=>calls.push('fim antigo'));Object.assign(old,{score:57,lives:1,level:4,levelTimer:6,waveInterval:.92});old.items=[{id:'sushi',x:1}];old.detail=()=>({detail_start:'media',detail_end:'baixa',detail_changes:1,fps:31});
 const scope={flat:false,tutorial:false,hasMusic:true,currentGame:null,NinjaRules:Rules,PizzaNinjaGame:Game,canvas:{getContext:()=>({})},screens:{game:{classList:{remove:c=>calls.push(`sem ${c}`)}}},window:{ChefJohnAudio:{prepareMusic:on=>calls.push(`música ${on}`)}},
  useNotch(){},actuallyStartGame:()=>calls.push('do começo'),getCanvasLogicalSize:()=>({width:844,height:390}),handleGameOver:score=>calls.push(`fim ${score}`),resizeCanvas:()=>calls.push('desenha')};
 vm.runInNewContext(`${source}playFlat(old);`,Object.assign(scope,{old}));
 const game=scope.currentGame;assert.ok(game instanceof Game);assert.deepEqual([game.score,game.lives,game.level,game.levelTimer,game.waveInterval,game.items.length,game.w,game.h],[57,1,4,6,.92,1,844,390]);
 assert.deepEqual(calls,['música false','sem is-3d','desenha']);assert.equal(scope.flat,true);assert.equal(scope.hasMusic,false);
 assert.deepEqual({...game.detail()},{detail_start:'media',detail_end:'2d',detail_changes:1,fps:31});
 game.items=[];game.gameOver();game.update(1);assert.equal(calls.at(-1),'fim 57');
 calls.length=0;vm.runInNewContext(`${source}playFlat();`,scope);assert.deepEqual(calls,['do começo']);
});
test('only one scene stays mounted: asking for the other game undoes the first',async()=>{
 const source=fs.readFileSync('js/3d/boot.js','utf8').replaceAll(/import\('(.*?)'\)/g,"fake('$1')"),calls=[],window={};
 const fake=async file=>({createStage:async()=>({file,dispose:()=>calls.push(`desfaz ${file}`)})});
 vm.runInNewContext(source,{window,fake,console,URLSearchParams,setTimeout:()=>0,location:{search:''},HTMLScriptElement:{supports:()=>true},document:{}});
 const run=window.SushinachosRun3D,a=await run.load(null,()=>{},'ninja');assert.equal(a.file,'./ninja.js');assert.equal(await run.load(null,()=>{},'ninja'),a);
 assert.equal((await run.load(null,()=>{})).file,'./game.js');assert.deepEqual(calls,['desfaz ./ninja.js']);
});
