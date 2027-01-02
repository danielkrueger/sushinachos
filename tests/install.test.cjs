const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const UA={iphone:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1',ipad:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/26.0 Safari/605.1.15',
 android:'Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0 Mobile Safari/537.36',instagram:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) Mobile/15E148 Instagram 400.0',pc:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0 Safari/537.36'};
function page(ua,{touch=5,saved={},app=false,menu=true}={}){
 const els={},timers=[],events={},tracked=[];
 const el=id=>els[id]??={id,hidden:true,innerHTML:'',on:{},classList:{contains:()=>state.menu},addEventListener(n,f){this.on[n]=f;}};
 const state={menu,overlay:false,now:1e12};
 const store={...saved};
 vm.runInNewContext(fs.readFileSync('js/install.js','utf8'),{navigator:{userAgent:ua,maxTouchPoints:touch},matchMedia:()=>({matches:app}),localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v);}},
  document:{getElementById:el,querySelector:()=>state.overlay||null},window:{umami:{track:(...a)=>tracked.push(a)}},addEventListener:(n,f)=>{events[n]=f;},setTimeout:f=>timers.push(f),Date:{now:()=>state.now}});
 return {el,state,store,events,tracked,tick:()=>timers.splice(0).forEach(f=>f()),shown:()=>!el('install-tip').hidden,steps:()=>el('install-steps').innerHTML};
}
test('iPhone and iPad get the steps of Safari, and only registered players get the note',()=>{
 for(const ua of [UA.iphone,UA.ipad]){const p=page(ua);p.tick();assert.ok(p.shown());assert.match(p.steps(),/Compartilhar[\s\S]*Adicionar à Tela de Início/);assert.equal(p.el('install-now').hidden,true);assert.equal(p.el('install-note').hidden,true);}
 const p=page(UA.iphone,{saved:{sushinachosPlayerToken:'x'}});p.tick();assert.equal(p.el('install-note').hidden,false);
});
test('Safari 26 on the iPhone shows the five touches in order; older ones and the iPad keep the short way',()=>{
 const way=ua=>{const p=page(ua);p.tick();return p.steps().split('</li>').slice(0,-1).map(s=>s.replace(/<svg[\s\S]*?<\/svg>/g,'*').replace(/<[^>]+>/g,''));};
 assert.deepEqual(way(UA.iphone),['Toque em * ao lado do endereço','Toque em * Compartilhar','Toque em * Ver Mais','Lá embaixo, toque em * Adicionar à Tela de Início','Toque em Adicionar e pronto!']);
 for(const ua of [UA.iphone.replace('Version/26.0','Version/18.5'),UA.ipad])assert.deepEqual(way(ua),['Toque em * Compartilhar','Role e toque em * Adicionar à Tela de Início','Toque em Adicionar e pronto!']);
});
test('Android installs in one touch when the browser offers it, even after the balloon opened, and has steps otherwise',()=>{
 const p=page(UA.android);p.tick();assert.match(p.steps(),/Adicionar à tela inicial/);assert.equal(p.el('install-steps').hidden,false);
 let asked=0;p.events.beforeinstallprompt({preventDefault(){},prompt(){asked++;}});assert.equal(p.el('install-now').hidden,false);assert.equal(p.el('install-steps').hidden,true);
 p.el('install-now').on.click();assert.equal(asked,1);assert.ok(!p.shown());
});
test('computers, browsers inside other apps and the installed app never see the balloon or the button',()=>{
 for(const p of [page(UA.pc,{touch:0}),page(UA.iphone,{app:true}),page(UA.instagram)]){p.tick();assert.ok(!p.shown());assert.equal(p.el('install-btn').hidden,true);}
});
test('the balloon waits for the home page without windows over it',()=>{
 const p=page(UA.iphone,{menu:false});p.tick();assert.ok(!p.shown());p.state.menu=true;p.state.overlay={};p.tick();assert.ok(!p.shown());p.state.overlay=false;p.tick();assert.ok(p.shown());
});
test('closing rests the balloon for 14 days, the button still opens it, and installing ends it',()=>{
 const p=page(UA.iphone);p.tick();p.el('install-close').on.click();assert.ok(!p.shown());
 const DAY=864e5,at=days=>{const q=page(UA.iphone,{saved:{sushinachosInstall:String(1e12-days*DAY)}});q.tick();return q;};
 assert.ok(!at(13).shown());assert.ok(at(15).shown());const q=at(1);q.el('install-btn').on.click();assert.ok(q.shown());
 q.events.appinstalled();assert.ok(!q.shown());assert.equal(q.store.sushinachosInstall,'installed');const r=page(UA.iphone,{saved:q.store});r.tick();assert.ok(!r.shown());
});
