const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

function screen({now=1000,open=[]}={}){
 const document={activeElement:null},clicks=[];
 const button=id=>({id,offsetParent:{},focus(){document.activeElement=this;},click(){clicks.push(id);}});
 const buttons=['register-invite-btn','retry-btn','menu-btn'].map(button);
 const overlay={classList:{contains:()=>false},contains:el=>buttons.includes(el),querySelectorAll:()=>buttons};
 document.getElementById=id=>id==='gameover-overlay'?overlay:buttons.find(b=>b.id===id)||{classList:{contains:()=>!open.includes(id)}};
 const source=fs.readFileSync('js/main.js','utf8').match(/function handleGameOverKey\(e\) \{[\s\S]*?\r?\n    \}/)[0];
 const scope={document,gameOverAt:0,performance:{now:()=>now}};vm.createContext(scope);vm.runInContext(source+';this.run=handleGameOverKey',scope);
 const press=(key,repeat=false)=>{let prevented=false;scope.run({key,repeat,preventDefault(){prevented=true;}});return prevented;};
 return {press,clicks,buttons,focus:id=>{document.activeElement=buttons.find(b=>b.id===id);},active:()=>document.activeElement?.id};
}
test('up and down walk through the game over buttons and wrap around',()=>{
 const s=screen();s.focus('retry-btn');
 s.press('ArrowDown');assert.equal(s.active(),'menu-btn');
 s.press('ArrowDown');assert.equal(s.active(),'register-invite-btn');
 s.press('ArrowUp');s.press('ArrowUp');assert.equal(s.active(),'retry-btn');
});
test('Enter plays again by default and leaves a focused button to the browser',()=>{
 const s=screen();assert.equal(s.press('Enter'),true);assert.deepEqual(s.clicks,['retry-btn']);
 s.focus('menu-btn');assert.equal(s.press('Enter'),false);assert.equal(s.clicks.length,1);
});
test('keys still held from the run and keys behind another dialog do nothing',()=>{
 for(const [options,repeat] of [[{now:200},false],[{},true],[{open:['coupon-modal']},false]]){
  const s=screen(options);s.focus('retry-btn');
  for(const key of ['Enter',' ','ArrowDown'])assert.equal(s.press(key,repeat),true);
  assert.equal(s.active(),'retry-btn');assert.deepEqual(s.clicks,[]);
 }
});
