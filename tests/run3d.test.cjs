const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const own=fs.readdirSync('js/3d').filter(f=>f.endsWith('.js')).map(f=>path.join('js/3d',f));

function boot({webgl=true,importmap=true}={}){
 const window={};
 vm.runInNewContext(fs.readFileSync('js/3d/boot.js','utf8'),{window,console,URLSearchParams,location:{search:''},HTMLScriptElement:{supports:()=>importmap},
  document:{createElement:()=>({getContext:()=>webgl?{getExtension:()=>null}:null})}});
 return {run:window.SushinachosRun3D};
}
test('the runner opens only with WebGL2 and import maps',()=>{
 assert.equal(boot().run.supported(),true);
 for(const options of [{webgl:false},{importmap:false}])assert.equal(boot(options).run.supported(),false,JSON.stringify(options));
});
test('the opening screen has a loading and no graphics choice',()=>{
 const html=fs.readFileSync('index.html','utf8');assert.match(html,/class="runner-loading"/);assert.doesNotMatch(html,/data-graphics/);
});
test('the 3D runner only draws: it inherits the rules and overrides none of them',()=>{
 const body=fs.readFileSync('js/3d/game.js','utf8').split('class Runner3D extends RunnerRules')[1];
 assert.ok(body);
 const methods=[...body.matchAll(/^    (\w+)\(.*\{/gm)].map(m=>m[1]).sort();
 assert.deepEqual(methods,['advance','constructor','detail','onCoin','preview','render','resize']);
});
test('a live run can move to a rebuilt scene with its state',()=>{
 const main=fs.readFileSync('js/main.js','utf8');
 const skipped=JSON.parse(main.match(/Object\.keys\(new Rules\(1, 1, null\)\)\) if \(!(\[.*?\])/)[1].replaceAll("'",'"'));
 const scope={Math};vm.createContext(scope);vm.runInContext(fs.readFileSync('js/pizza-runner.js','utf8')+';this.Rules=RunnerRules',scope);
 const keys=Object.keys(new scope.Rules(1,1,null));
 for(const key of skipped)assert.ok(keys.includes(key),key);
 for(const key of ['score','distance','stage','lane','objects','state'])assert.ok(keys.includes(key)&&!skipped.includes(key),key);
});
test('3D code never talks to the API or to ranking and campaigns',()=>{
 for(const file of own)assert.doesNotMatch(fs.readFileSync(file,'utf8'),/fetch\(|XMLHttpRequest|sendBeacon|\/api\/|ChefJohnCampaigns|ChefJohnRanking/,file);
});
test('runner rules run without a canvas and the first stretch lasts about a minute',()=>{
 const scope={Math};vm.createContext(scope);vm.runInContext(fs.readFileSync('js/pizza-runner.js','utf8')+';this.Rules=RunnerRules',scope);
 const r=new scope.Rules(390,844,null);let time=0;
 while(r.state==='playing'&&time<120){r.objects=[];r.update(1/60);time+=1/60;}
 assert.equal(r.state,'arriving');assert.ok(time>55&&time<75,`${time} s`);
 while(r.state==='arriving')r.update(1/60);assert.equal(r.state,'delivery');
});
test('Three.js is vendored at a fixed version, without a CDN',()=>{
 const html=fs.readFileSync('index.html','utf8'),imports=JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/)[1]).imports;
 for(const target of [imports.three,imports['three/addons/']]){assert.match(target,/^\.\/js\/3d\/vendor\/three-\d+\.\d+\.\d+\//);assert.ok(fs.existsSync(target));}
 for(const file of own)assert.doesNotMatch(fs.readFileSync(file,'utf8'),/https?:\/\//,file);
});
test('the 3D canvas leaves its visibility to the stylesheet, so it never covers the other games',()=>{
 assert.match(fs.readFileSync('js/3d/view.js','utf8'),/canvas\.style\.display = ''/);
 assert.match(fs.readFileSync('css/3d.css','utf8'),/^\.r3-canvas, \.r3-hud \{ display: none; \}/m);
});
async function guided(objects,change={}){
 const {createGuide}=await import('../js/3d/hints.js');
 const scope={Math};vm.createContext(scope);vm.runInContext(fs.readFileSync('js/pizza-runner.js','utf8')+';this.Rules=RunnerRules',scope);
 const rules=new scope.Rules(390,844,null);Object.assign(rules,{spawnTimer:99,objects:objects.map(o=>({lane:1,checked:false,...o}))},change);
 return {rules,guide:createGuide()};
}
test('following the gesture when it moves clears every kind of obstacle, and each kind is taught once',async()=>{
 const act={up:r=>r.leap(),down:r=>r.duck(),left:r=>r.setLane(r.targetLane-1),right:r=>r.setLane(r.targetLane+1)};
 const ways={barrier:'up',hole:'up',cactus:'up',arch:'down',van:'left'};
 for(const turbo of [0,3.25])for(const kind of Object.keys(ways))for(const reaction of [.25,.6]){
  const {rules,guide}=await guided([{z:75,kind},...(kind==='van'?[{z:75,lane:2,kind}]:[])],{turboTime:turbo,distance:turbo?6000:0,stageStart:turbo?6000:0});
  const label=`${kind} turbo ${turbo} reação ${reaction}`;let moving=0,done=false,still=false;
  while(rules.objects.length){
   const hint=guide(rules);
   if(hint){assert.equal(hint.way,ways[kind],label);if(!hint.now)still=true;else{moving+=1/60;if(!done&&moving>=reaction){act[hint.way](rules);done=true;}}}
   rules.update(1/60);assert.equal(rules.state,'playing',label);
  }
  assert.ok(done,label);assert.equal(still,kind!=='van',label);
  guide(rules);rules.setLane(1);rules.objects=[{z:20,lane:1,kind,checked:false}];assert.equal(guide(rules),null,label);
 }
});
test('a gesture comes back after a crash and ignores obstacles outside the lane',async()=>{
 const {rules,guide}=await guided([{z:20,kind:'hole'}]);
 assert.equal(guide(rules).way,'up');while(rules.state==='playing')rules.update(1/60);assert.equal(guide(rules),null);
 rules.start();rules.objects=[{z:20,lane:1,kind:'hole',checked:false}];rules.update(1/60);assert.equal(guide(rules).way,'up');
 rules.objects=[{z:20,lane:0,kind:'arch',checked:false}];assert.equal(guide(rules),null);
});
test('the mascot looks back only on a clear road and turns forward when the player acts',async()=>{
 const {createGlance}=await import('../js/3d/glance.js');
 const {rules}=await guided([]),glance=createGlance(()=>0),step=()=>glance(rules,1/60);
 const run=seconds=>{let peak=0;for(let t=0;t<seconds;t+=1/60)peak=Math.max(peak,step());return peak;};
 rules.speed=20;assert.equal(run(6.9),0);
 rules.objects=[{z:20,lane:0,kind:'van',checked:false}];assert.equal(run(2),0);
 rules.objects=[{z:20,lane:0,kind:'coin',checked:false}];assert.equal(run(.6),1);
 rules.slide=.8;run(.15);assert.equal(step(),0);
 rules.slide=0;assert.equal(run(13),0);assert.equal(run(3),1);run(1.5);assert.equal(step(),0);
});
test('every 3D module has the same version in the import map, so the browser cache never mixes old and new',()=>{
 const imports=JSON.parse(fs.readFileSync('index.html','utf8').match(/<script type="importmap">(.*?)<\/script>/)[1]).imports,versions=new Set();
 for(const file of own.map(f=>path.basename(f)).filter(f=>f!=='boot.js')){const [target,version]=(imports[`./js/3d/${file}`]||'').split('?v=');assert.equal(target,`./js/3d/${file}`);versions.add(version);}
 assert.equal(versions.size,1);assert.ok([...versions][0]);
});
test('quality drops only when slowness lasts, and each lost level is tried again once',async()=>{
 const {createPace}=await import('../js/3d/pace.js');const p=createPace('alta');
 assert.equal(p.better(),null);assert.equal(p.measure(40),null);assert.equal(p.measure(60),null);assert.equal(p.measure(40),null);assert.equal(p.measure(40),'media');
 assert.equal(p.measure(20),'baixa');assert.equal(p.measure(10),null);
 assert.equal(p.better(),'media');assert.equal(p.better(),'alta');assert.equal(p.better(),null);
 assert.equal(p.measure(20),'media');assert.equal(p.better(),null);
 const phone=createPace('media');assert.equal(phone.better(),null);assert.equal(phone.measure(25),'baixa');assert.equal(phone.better(),'media');
});
test('the end of a run reports the graphics level, its changes and the average frame rate',async()=>{
 const {createTally}=await import('../js/3d/pace.js');const t=createTally('alta');
 assert.deepEqual(t.report(),{detail_start:'alta',detail_end:'alta',detail_changes:0});
 for(let i=0;i<60;i++)t.frame(1/60);t.change('media');for(let i=0;i<30;i++)t.frame(1/30);
 assert.deepEqual(t.report(),{detail_start:'alta',detail_end:'media',detail_changes:1,fps:45});
});
test('game over and quit events carry the run report, and games without one still report',()=>{
 const main=fs.readFileSync('js/main.js','utf8'),body=['playStats','endStats','trackQuit'].map(n=>main.match(new RegExp(`function ${n}\\([\\s\\S]*?\\r?\\n    \\}`))[0]).join(';');
 const run=(type,game)=>{const sent=[],s={isReplayed:g=>g==='runner'||g==='skate',currentGameType:type,currentGame:game,playElapsed:12.34,finished:false,tutorial:false,quitTracked:false,track:(n,d)=>sent.push([n,JSON.parse(JSON.stringify(d))])};
  vm.createContext(s);vm.runInContext(body+";trackQuit('menu')",s);return sent[0];};
 assert.deepEqual(run('runner',{score:80,stage:1,detail:()=>({detail_start:'media',detail_end:'baixa',detail_changes:1,fps:31})}),
  ['game_quit',{game:'runner',score:80,duration:12.3,stage:2,detail_start:'media',detail_end:'baixa',detail_changes:1,fps:31,reason:'menu'}]);
 assert.deepEqual(run('skate',{score:60,stage:2,detail:()=>({detail_start:'alta',detail_end:'alta',detail_changes:0,fps:60})}),
  ['game_quit',{game:'skate',score:60,duration:12.3,stage:3,detail_start:'alta',detail_end:'alta',detail_changes:0,fps:60,reason:'menu'}]);
 assert.deepEqual(run('ninja',{score:7}),['game_quit',{game:'ninja',score:7,duration:12.3,reason:'menu'}]);
 assert.match(main,/track\('game_over', endStats\(score\)\)/);
});
test('every image the 3D scene loads is in the repository',()=>{
 const fs=require('node:fs'),path=require('node:path'),dir=path.join(__dirname,'..','js','3d');
 const used=fs.readdirSync(dir).filter(f=>f.endsWith('.js')).flatMap(f=>fs.readFileSync(path.join(dir,f),'utf8').match(/assets\/[\w./-]+\.(?:jpg|png|webp)/g)||[]);
 assert.ok(used.includes('assets/fachada-letreiro.jpg'));
 for(const f of used)assert.ok(fs.existsSync(path.join(__dirname,'..',f)),f);
});
test('no street object sits exactly on the limit of the corner opening, which would make it blink',async()=>{
 const {END,TURN,STREET}=await import('../js/3d/corner.js');
 const scope={Math};vm.createContext(scope);vm.runInContext(fs.readFileSync('js/pizza-runner.js','utf8')+';this.Rules=RunnerRules',scope);
 const source=fs.readFileSync('js/3d/atmosphere.js','utf8'),[,before]=source.match(/-END\.s - ([\d.]+)/).map(Number);
 const [,curb,wire,tower,shop]=source.match(/3\.7 \? ([\d.]+) : anchor\.x < 3\.78 \? ([\d.]+) : anchor\.x > 15\. \? ([\d.]+) : ([\d.]+)/).map(Number);
 // Lugares fixos em cada trecho de 48 m: lojas, vasos, postes, varais, meio-fio e fios.
 const fixed=[4.8,14.4,24,33.6,43.2,9.6,28.8,48,12,36,14,38,...Array.from({length:24},(_,i)=>i*2+1)],length=stage=>scope.Rules.prototype.stageLength.call({stage});
 const stops=[1,3].map(stage=>length(stage)+30);
 for(let stage=0,at=0;stage<24;stage++){at+=length(stage)+30;if(stage%2)stops.push(at);}
 for(const stop of stops)for(const limit of [-END.s-before,curb,wire,tower,shop])for(const z of fixed){const gap=((z-(stop-TURN-STREET+END.s+limit))%48+48)%48;assert.ok(Math.min(gap,48-gap)>.005,`parada ${stop}, limite ${limit}, objeto em ${z}`);}
});
test('the way back turns a full corner after the last obstacle and stops on the side street',async()=>{
 const {cornerAt,END,TURN,STREET}=await import('../js/3d/corner.js');
 assert.ok(Math.abs(END.angle-Math.PI/2)<1e-9);assert.ok(Math.abs(END.x-END.s)<1e-6);
 // As regras não criam obstáculos nos últimos 30 m da etapa, e a parada fica 30 m depois dela.
 assert.ok(TURN+STREET<=60);assert.equal(cornerAt(0).angle,0);
 for(let u=0;u<TURN+STREET;u+=.1){const a=cornerAt(u),b=cornerAt(u+.1);assert.ok(Math.abs(Math.hypot(b.x-a.x,b.s-a.s)-.1)<.002);assert.ok(b.angle>=a.angle&&b.angle-a.angle<.01);}
 const stop=cornerAt(TURN+STREET);assert.equal(stop.s,END.s);assert.ok(Math.abs(stop.x-END.x-STREET)<1e-9);
});

test('the arrival shows only a low bar with the title, the bonus and one button', () => {
    const fs = require('node:fs'), html = fs.readFileSync('index.html', 'utf8');
    const overlay = html.match(/<div id="delivery-overlay"[^\n]*/)[0];
    assert.match(overlay, /class="delivery-bar"/); assert.doesNotMatch(overlay, /overlay-content|slogan/);
    assert.equal(overlay.match(/<button/g).length, 1); assert.equal(overlay.match(/<p>/g).length, 1);
});
