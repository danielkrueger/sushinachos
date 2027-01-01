const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const own=fs.readdirSync('js/3d').filter(f=>f.endsWith('.js')).map(f=>path.join('js/3d',f));

function boot({search='',webgl=true,importmap=true,saved={}}={}){
 const window={},store=new Map(Object.entries(saved));
 vm.runInNewContext(fs.readFileSync('js/3d/boot.js','utf8'),{window,URLSearchParams,console,location:{search},HTMLScriptElement:{supports:()=>importmap},
  localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
  document:{createElement:()=>({getContext:()=>webgl?{getExtension:()=>null}:null})}});
 return {run:window.SushinachosRun3D,store};
}
test('3D is the default only with WebGL2 and import maps, and 2D stays available',()=>{
 assert.equal(boot().run.wanted(),true);
 for(const options of [{webgl:false},{importmap:false},{search:'?3d=0'},{saved:{sushinachosRunnerGraphics:'2d'}},{saved:{sushinachosRunnerSlow:'1'}}])assert.equal(boot(options).run.wanted(),false,JSON.stringify(options));
});
test('choosing a quality is remembered and clears the slow device mark',()=>{
 const {run,store}=boot({saved:{sushinachosRunnerSlow:'1'}});
 assert.equal(run.choice(),'2d');run.choose('baixa');
 assert.equal(run.wanted(),true);assert.equal(store.get('sushinachosRunnerGraphics'),'baixa');assert.equal(store.has('sushinachosRunnerSlow'),false);
 run.choose('auto');assert.equal(store.has('sushinachosRunnerGraphics'),false);
});
test('the 3D runner only draws: it inherits the 2D rules and overrides none of them',()=>{
 const body=fs.readFileSync('js/3d/game.js','utf8').split('class Runner3D extends RunnerRules')[1];
 assert.ok(body);
 const methods=[...body.matchAll(/^    (\w+)\(.*\{/gm)].map(m=>m[1]).sort();
 assert.deepEqual(methods,['constructor','onCoin','preview','render','resize','update']);
});
test('a live 3D run can move to the 2D runner with its state',()=>{
 const main=fs.readFileSync('js/main.js','utf8');
 const skipped=JSON.parse(main.match(/Object\.keys\(new RunnerRules\(1, 1, null\)\)\) if \(!(\[.*?\])/)[1].replaceAll("'",'"'));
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
 for(const target of Object.values(imports)){assert.match(target,/^\.\/js\/3d\/vendor\/three-\d+\.\d+\.\d+\//);assert.ok(fs.existsSync(target));}
 for(const file of own)assert.doesNotMatch(fs.readFileSync(file,'utf8'),/https?:\/\//,file);
});
test('the 3D canvas leaves its visibility to the stylesheet, so it never covers the other games',()=>{
 assert.match(fs.readFileSync('js/3d/game.js','utf8'),/canvas\.style\.display = ''/);
 assert.match(fs.readFileSync('css/3d.css','utf8'),/^\.r3-canvas, \.r3-hud \{ display: none; \}/m);
});
