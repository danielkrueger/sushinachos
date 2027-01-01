const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

// AudioContext de mentira: registra o que foi ligado, agendado e parado.
function audio({fail=false,muted=null,active=true}={}){
 const sources=[],gains=[],contexts=[],store=new Map(muted===null?[]:[['sushinachosMuted',muted]]);
 const param=value=>({value,ramps:[],steps:[],setValueAtTime(v,t){this.steps.push([Math.round(v*1000)/1000,Math.round(t*100)/100]);},cancelScheduledValues(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(v,t){this.ramps.push([v,Math.round(t*100)/100]);this.value=v;}});
 const node=extra=>({to:null,connect(n){this.to=n;return n;},disconnect(){this.to=null;},...extra});
 class Context{
  constructor(){this.state='running';this.currentTime=10;this.sampleRate=100;this.destination={};contexts.push(this);}
  createGain(){const g=node({gain:param(1)});gains.push(g);return g;}
  createOscillator(){return node({frequency:param(0),start(){},stop(){}});}
  createBiquadFilter(){return node({frequency:param(0),Q:param(0)});}
  createBuffer(){return {getChannelData:()=>[]};}
  createBufferSource(){const s=node({playbackRate:param(1),loop:false,started:null,stopped:null,start(...a){this.started=a;},stop(t){this.stopped=t??'já';}});sources.push(s);return s;}
  suspend(){this.state='suspended';return Promise.resolve();}
  resume(){this.state='running';return Promise.resolve();}
 }
 const window={AudioContext:Context,OfflineAudioContext:class{decodeAudioData(b){return Promise.resolve(b);}}};
 vm.runInNewContext(fs.readFileSync('js/audio.js','utf8'),{window,console:{warn(){}},Math,Set,
  navigator:{userActivation:{hasBeenActive:active}},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},
  fetch:async url=>({ok:!fail,status:fail?404:200,arrayBuffer:async()=>url})});
 const music=name=>sources.filter(s=>s.buffer===`assets/audio/${name}.m4a`);
 return {api:window.ChefJohnAudio,contexts,gains,store,music,settle:()=>new Promise(r=>setImmediate(r))};
}
async function running(options){const a=audio(options);a.api.unlock();a.api.prepareMusic(true);await a.settle();a.api.startMusic();return a;}

test('race music plays the opening once, then loops through its own volume',async()=>{
 const a=await running(),[race]=a.music('corrida');
 assert.equal(race.loop,true);assert.equal(race.loopStart,2.887833);assert.equal(race.loopEnd,92.887833);assert.deepEqual(race.started,[0,0]);
 const bus=race.to.to;assert.equal(bus.gain.value,.35);assert.equal(bus.to.to,a.contexts[0].destination);
});
test('turbo jumps the same track two semitones up and back, without sliding',async()=>{
 const a=await running(),[race]=a.music('corrida');
 a.api.turboMusic();a.api.endTurboMusic(.1);
 assert.deepEqual(race.playbackRate.steps,[[1.122,10.14],[1,10.1]]);assert.deepEqual(race.playbackRate.ramps,[]);assert.equal(a.music('corrida').length,1);
});
test('arrival jingle plays once and the next stage restarts the track',async()=>{
 const a=await running();
 a.api.stopMusic(1.5);assert.equal(a.music('corrida')[0].stopped,11.55);
 a.api.play('arrival');assert.equal(a.music('chegada').length,1);assert.equal(a.music('chegada')[0].stopped,null);
 a.api.startMusic();assert.equal(a.music('corrida').length,2);assert.deepEqual(a.music('corrida')[1].started,[0,0]);
});
test('music that arrives late starts by itself, and only if still wanted',async()=>{
 const late=audio();late.api.unlock();late.api.prepareMusic(true);late.api.startMusic();
 assert.equal(late.music('corrida').length,0);await late.settle();assert.equal(late.music('corrida').length,1);
 const gone=audio();gone.api.unlock();gone.api.prepareMusic(true);gone.api.startMusic();gone.api.prepareMusic(false);
 await gone.settle();assert.equal(gone.music('corrida').length,0);
});
test('a missing file leaves the game with its effects',async()=>{
 const a=await running({fail:true});
 assert.equal(a.music('corrida').length,0);for(const name of ['arrival','turbo','damage'])assert.doesNotThrow(()=>a.api.play(name));
});
test('pause freezes the clock and sounds do not wake it up before resuming',async()=>{
 const a=await running();a.api.pause();assert.equal(a.contexts[0].state,'suspended');
 a.api.play('coin');assert.equal(a.contexts[0].state,'suspended');
 a.api.unlock();assert.equal(a.contexts[0].state,'running');assert.equal(a.music('corrida').length,1);
});
test('nothing is created before the first touch',()=>{
 const a=audio({active:false});a.api.unlock();a.api.play('coin');assert.equal(a.contexts.length,0);
});
test('the sound button silences effects and music and is remembered',async()=>{
 const a=await running(),output=a.music('corrida')[0].to.to.to;
 a.api.setMuted(true);assert.equal(output.gain.value,0);assert.equal(a.store.get('sushinachosMuted'),'1');
 const next=audio({muted:'1'});assert.equal(next.api.isMuted(),true);next.api.unlock();assert.equal(next.gains[0].gain.value,0);
});
test('the run drives the music by its state',()=>{
 const source=fs.readFileSync('js/main.js','utf8').match(/function followMusic\(\) \{[\s\S]*?\r?\n    \}/)[0],calls=[];
 const log=name=>value=>calls.push(value===undefined?name:`${name} ${Math.round(value*100)/100}`);
 const currentGame={state:'playing',stage:0,turboTime:0,distance:0,speed:20,stopAt:()=>30};
 const scope={currentGame,musicMoment:'',musicPace:'normal',window:{ChefJohnAudio:{startMusic:log('start'),stopMusic:log('stop'),turboMusic:log('turbo'),normalMusic:log('normal'),endTurboMusic:log('volta')}}};
 vm.createContext(scope);vm.runInContext(source+';this.run=followMusic',scope);
 const step=change=>{Object.assign(currentGame,change);scope.run();scope.run();return calls.splice(0);};
 assert.deepEqual(step({}),['start']);
 assert.deepEqual(step({turboTime:3.25}),['turbo']);
 assert.deepEqual(step({turboTime:.12}),['volta 0.12']);
 assert.deepEqual(step({turboTime:0}),['normal']);
 assert.deepEqual(step({state:'arriving'}),['normal','stop 3']);
 assert.deepEqual(step({state:'delivery'}),[]);
 assert.deepEqual(step({state:'playing',stage:1}),['start']);
 assert.deepEqual(step({state:'gameover'}),['stop 0.3']);
});
