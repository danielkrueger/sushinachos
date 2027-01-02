const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

// Roda a tela de jogadores do painel com elementos e servidor de mentira.
function playersPage(){
 const h=(tag,attrs,children)=>({tag,attrs:attrs||{},children:[].concat(children??[]),value:''});
 const requests=[],timers=[],container=h('div');
 const source=fs.readFileSync('js/admin.js','utf8').match(/function renderJogadores\(container, token\) \{[\s\S]*?\r?\n    \}/)[0];
 const scope={
  h,setChildren:(el,children)=>{el.children=[].concat(children);},
  guardedLoad:(el,token,loader,onData)=>{el.children=[h('div',{class:'spinner'})];loader();requests.at(-1).answer=onData;},
  api:{listPlayers:(q,page)=>{requests.push({q,page});}},
  brDateOnly:()=>'',setTimeout:fn=>timers.push(fn),clearTimeout:()=>{timers.length=0;},
 };
 vm.createContext(scope);vm.runInContext(source+';this.run=renderJogadores',scope);scope.run(container,1);
 const find=(el,ok)=>{if(!el||typeof el!=='object')return null;if(ok(el))return el;for(const c of el.children){const hit=find(c,ok);if(hit)return hit;}return null;};
 const input=()=>find(container,el=>el.tag==='input');
 const answer=(i,...names)=>requests[i].answer({players:names.map((name,id)=>({id,name,phoneMasked:'',plays:0,coupons:0})),page:1,pages:1});
 const type=text=>{const el=input();el.value=text;el.attrs.oninput();timers.splice(0).forEach(fn=>fn());};
 return {requests,input,answer,type,shows:text=>!!find(container,el=>el.children.includes(text))};
}
test('searching players keeps the same field on screen, so the cursor stays in it',()=>{
 const page=playersPage(),field=page.input();
 assert.ok(field);
 page.answer(0,'ANA','MARIA');assert.equal(page.input(),field);
 page.type('ma');assert.equal(page.input(),field);assert.equal(page.requests[1].q,'ma');
 page.answer(1,'MARIA');assert.equal(page.input(),field);assert.equal(field.value,'ma');
 page.type('zzz');page.answer(2);assert.equal(page.input(),field);assert.ok(page.shows('Nenhum jogador encontrado.'));
});
test('a late answer from an earlier search does not replace the current one',()=>{
 const page=playersPage();page.answer(0,'ANA');
 page.type('ma');page.type('maria');
 page.answer(2,'MARIA');page.answer(1,'MARCOS');
 assert.ok(page.shows('MARIA'));assert.equal(page.shows('MARCOS'),false);
});
