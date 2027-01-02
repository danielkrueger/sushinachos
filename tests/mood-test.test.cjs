const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const main=fs.readFileSync('js/main.js','utf8');
const scope={URLSearchParams};vm.createContext(scope);
vm.runInContext(main.match(/function isLocal\([\s\S]*?\r?\n    \}/)[0]+main.match(/function testSkateFrom\([\s\S]*?\r?\n    \}/)[0]+';this.skate=testSkateFrom',scope);
vm.runInContext(main.match(/function testStageFrom\([\s\S]*?\r?\n    \}/)[0]+';this.stage=testStageFrom',scope);
const stage=(hostname,search)=>scope.stage({hostname,search});

test('?clima=1 to 4 picks the stage on local addresses',()=>{
 for(const host of ['localhost','127.0.0.1','192.168.1.22','10.0.0.5','172.20.0.1'])
  for(const name of ['clima','chegada'])assert.deepEqual([1,2,3,4].map(n=>stage(host,`?${name}=${n}`)),[0,1,2,3]);
});
test('the mood test is off on the published site, without the parameter or with another value',()=>{
 for(const host of ['sushinachos.com.br','192.168.1.22.example.com','172.32.0.1','8.8.8.8'])for(const name of ['clima','chegada'])assert.equal(stage(host,`?${name}=2`),null,host);
 for(const search of ['','?3d=1','?clima=','?clima=0','?clima=5','?clima=22','?clima=noite','?chegada=','?chegada=5'])assert.equal(stage('localhost',search),null,search);
});
test('a mood test run never becomes points, a record or a submitted play',()=>{
 const body=main.match(/function handleGameOver\(score\) \{[\s\S]*?\r?\n    \}/)[0];
 const run=(testStage,game='runner',testSkate=null)=>{
  const sent=[],el=()=>({style:{},classList:{remove(){}},focus(){}});
  const s={testStage,testSkate,isReplayed:g=>g==='runner'||g==='skate',finished:false,isPaused:false,window:{},currentGameType:game,currentGame:{report:()=>({rules:1,steps:360,actions:''})},bestScores:{[game]:5},totalPoints:10,pendingRanking:null,playElapsed:3,animationFrameId:0,gameOverAt:0,
   cancelAnimationFrame(){},track(){},endStats(){},saveData(){},updatePointsDisplay(){},performance:{now:()=>0},document:{getElementById:el},handlePostGamePlayerFlow:n=>sent.push(n)};
  vm.createContext(s);vm.runInContext(body+';handleGameOver(300)',s);
  return [s.totalPoints,s.bestScores[game],s.pendingRanking&&JSON.parse(JSON.stringify(s.pendingRanking)),sent[0]];
 };
 assert.deepEqual(run(2),[10,5,null,0]);
 assert.deepEqual(run(null),[310,300,{duration:3,play:{game:'runner',rules:1,steps:360,actions:''}},300]);
 assert.deepEqual(run(null,'skate','normal'),[10,5,null,0]);assert.deepEqual(run(2,'skate','normal'),[10,5,null,0]);
 assert.deepEqual(run(null,'skate'),[310,300,{duration:3,play:{game:'skate',rules:1,steps:360,actions:''}},300]);
});

test('the skate stretch opens only on local addresses',()=>{
 const skate=(hostname,search)=>scope.skate({hostname,search});
 assert.equal(skate('192.168.1.22','?skate=1'),'normal');assert.equal(skate('localhost','?skate=rapido'),'rapido');
 assert.equal(skate('localhost','?3d=1'),null);assert.equal(skate('sushinachos.example','?skate=1'),null);
});
