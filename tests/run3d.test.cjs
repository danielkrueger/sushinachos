const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const own=fs.readdirSync('js/3d').filter(f=>f.endsWith('.js')).map(f=>path.join('js/3d',f));

function boot(search,{webgl=true,importmap=true}={}){
 const classes=new Set(),listeners={};
 vm.runInNewContext(fs.readFileSync('js/3d/boot.js','utf8'),{URLSearchParams,console,location:{search},HTMLScriptElement:{supports:()=>importmap},
  document:{documentElement:{classList:{add:c=>classes.add(c),remove:c=>classes.delete(c)}},head:{appendChild(){}},createElement:()=>({getContext:()=>webgl?{}:null}),addEventListener:(name,fn)=>{listeners[name]=fn;}}});
 return {active:classes.has('mode-3d'),waiting:!!listeners.DOMContentLoaded};
}
test('3D mode only starts at /?3d=1 and needs WebGL2 and import maps',()=>{
 assert.deepEqual(boot('?3d=1'),{active:true,waiting:true});
 for(const result of [boot(''),boot('?3d=0'),boot('?3d=1',{webgl:false}),boot('?3d=1',{importmap:false})])assert.deepEqual(result,{active:false,waiting:false});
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
