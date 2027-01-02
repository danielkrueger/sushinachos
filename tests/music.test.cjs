const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

// AudioContext de mentira: registra o que foi ligado, agendado e parado.
function audio({fail=false,muted=null,active=true}={}){
 let oscillators=0;const files=[],sources=[],gains=[],contexts=[],vibrations=[],store=new Map(muted===null?[]:[['sushinachosMuted',muted]]);
 const param=value=>({value,ramps:[],setValueAtTime(){},cancelScheduledValues(){},exponentialRampToValueAtTime(){},setTargetAtTime(v){this.value=v;},linearRampToValueAtTime(v,t){this.ramps.push([v,Math.round(t*100)/100]);this.value=v;}});
 const node=extra=>({to:null,connect(n){this.to=n;return n;},disconnect(){this.to=null;},...extra});
 class Context{
  constructor(){this.state='running';this.currentTime=10;this.sampleRate=100;this.destination={};contexts.push(this);}
  createGain(){const g=node({gain:param(1)});gains.push(g);return g;}
  createOscillator(){oscillators++;return node({frequency:param(0),start(){},stop(){}});}
  createBiquadFilter(){return node({frequency:param(0),Q:param(0)});}
  createBuffer(){return {getChannelData:()=>[]};}
  createBufferSource(){const s=node({playbackRate:param(1),loop:false,started:null,stopped:null,start(...a){this.started=a;},stop(t){this.stopped=t??'já';}});sources.push(s);return s;}
  suspend(){this.state='suspended';return Promise.resolve();}
  resume(){this.state='running';return Promise.resolve();}
 }
 const window={AudioContext:Context,OfflineAudioContext:class{decodeAudioData(b){return Promise.resolve(b);}}};
 vm.runInNewContext(fs.readFileSync('js/audio.js','utf8'),{window,console:{warn(){}},Math,Set,
  navigator:{userActivation:{hasBeenActive:active},vibrate:p=>vibrations.push(p)},localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)},
  fetch:async url=>(files.push(url.split('/').pop()),{ok:!fail,status:fail?404:200,arrayBuffer:async()=>url})});
 const music=name=>sources.filter(s=>s.buffer===`assets/audio/${name}.m4a`);
 return {files,sources,api:window.ChefJohnAudio,contexts,gains,store,music,vibrations,beeps:()=>oscillators,settle:()=>new Promise(r=>setImmediate(r))};
}
async function running(options,song='corrida'){const a=audio(options);a.api.unlock();a.api.prepareMusic(true,song);await a.settle();await a.settle();await a.settle();a.api.startMusic(song);return a;}

test('race music plays the opening once, then loops through its own volume',async()=>{
 const a=await running(),[race]=a.music('corrida');
 assert.equal(race.loop,true);assert.equal(race.loopStart,2.887833);assert.equal(race.loopEnd,92.887833);assert.deepEqual(race.started,[0,0]);
 const bus=race.to.to.to;assert.equal(bus.gain.value,.35);assert.equal(bus.to.to,a.contexts[0].destination);
});
test('turbo swaps to the faster take at the same point of the song, keeping the pitch',async()=>{
 const a=await running(),near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} ${y}`),clock=a.contexts[0];
 clock.currentTime=40;a.api.turboMusic();
 const [fast]=a.music('corrida-turbo');near(fast.started[0],40.14);near(fast.started[1],30.14/1.15);
 near(fast.loopStart,2.887833/1.15);near(fast.loopEnd,92.887833/1.15);assert.equal(fast.playbackRate.value,1);
 near(a.music('corrida')[0].stopped,40.17);assert.equal(fast.to.to,a.music('corrida')[0].to.to);
 clock.currentTime=43;a.api.endTurboMusic(.12);a.api.normalMusic();
 assert.equal(a.music('corrida').length,2);near(a.music('corrida')[1].started[1],30.14+(43.12-40.14)*1.15);
});
test('the song of the way back has its own loop and its own turbo take',async()=>{
 const a=await running(),near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} ${y}`);
 a.api.startMusic('seaside');const [song]=a.music('seaside');
 assert.equal(a.music('corrida')[0].stopped,'já');assert.deepEqual(song.started,[0,0]);near(song.loopStart,10.6);near(song.loopEnd,78.1);
 a.contexts[0].currentTime=10+80;a.api.turboMusic();
 const [fast]=a.music('seaside-turbo');near(fast.started[1],(80.14-67.5)/1.15);near(fast.loopEnd,78.1/1.15);assert.equal(a.music('corrida-turbo').length,0);
});
test('each way has its song, and every song has its turbo take',()=>{
 const moods=[...fs.readFileSync('js/3d/atmosphere.js','utf8').matchAll(/\{ name: '([^']+)', music: '([^']+)'/g)].map(m=>[m[1],m[2]]);
 assert.deepEqual(moods,[['Fim de tarde','corrida'],['Pôr do sol','seaside'],['Noite na orla','corrida'],['Chuva na orla','seaside']]);
 for(const [,song] of moods)for(const file of [song,`${song}-turbo`])assert.ok(fs.existsSync(`assets/audio/${file}.m4a`),file);
});
test('the swap follows the song around its loop',async()=>{
 const a=await running();a.contexts[0].currentTime=10+95;a.api.turboMusic();
 assert.ok(Math.abs(a.music('corrida-turbo')[0].started[1]-(95.14-90)/1.15)<1e-6);
});
test('arrival jingle starts with the braking, plays once and the next stage restarts the track',async()=>{
 const a=await running();
 a.api.arriveMusic(1.5);assert.equal(a.music('corrida')[0].stopped,10.55);assert.deepEqual(a.music('chegada')[0].started,[10.15]);a.contexts[0].currentTime=11.5;
 a.api.play('arrival');assert.equal(a.music('chegada').length,1);assert.equal(a.music('chegada')[0].stopped,null);
 a.api.startMusic('corrida');assert.equal(a.music('corrida').length,2);assert.deepEqual(a.music('corrida')[1].started,[0,0]);
});
test('the game over jingle replaces the beeps in the 3D run and fades when the player moves on',async()=>{
 for(const next of [true,false]){
  const a=await running(),beeps=a.beeps();
  a.api.play('gameover');const [jingle]=a.music('fim-de-jogo');
  assert.equal(a.beeps(),beeps);assert.equal(a.vibrations.length,1);assert.equal(jingle.loop,false);assert.equal(jingle.to.to.to.gain.value,.35);
  a.api.prepareMusic(next,'corrida');assert.deepEqual(jingle.to.to.gain.ramps,[[0,10.2]]);assert.equal(jingle.stopped,10.25);
 }
});
test('the game over jingle starts right after the crash and does not restart on the result screen',async()=>{
 const a=await running(),beeps=a.beeps();a.api.crashMusic();
 assert.ok(Math.abs(a.music('corrida')[0].stopped-10.35)<1e-6);assert.deepEqual(a.music('fim-de-jogo')[0].started,[10.25]);
 a.contexts[0].currentTime=11.15;a.api.play('gameover');
 assert.equal(a.music('fim-de-jogo').length,1);assert.equal(a.beeps(),beeps);assert.equal(a.vibrations.length,1);
});
test('without the jingle, game over keeps its beeps and vibration',async()=>{
 const other=audio();other.api.unlock();other.api.prepareMusic(false);
 for(const a of [other,await running({fail:true})]){const beeps=a.beeps();a.api.play('gameover');assert.equal(a.beeps(),beeps+2);assert.equal(a.vibrations.length,1);}
});
test('quitting while paused leaves nothing to leak into the next game',async()=>{
 const a=await running();a.api.pause();a.api.prepareMusic(false);assert.equal(a.music('corrida')[0].stopped,'já');
});
test('music that arrives late starts by itself, and only if still wanted',async()=>{
 const late=audio();late.api.unlock();late.api.prepareMusic(true,'corrida');late.api.startMusic('corrida');
 assert.equal(late.music('corrida').length,0);await late.settle();assert.equal(late.music('corrida').length,1);
 const gone=audio();gone.api.unlock();gone.api.prepareMusic(true,'corrida');gone.api.startMusic('corrida');gone.api.prepareMusic(false);
 await gone.settle();assert.equal(gone.music('corrida').length,0);
});
test('a missing file leaves the game with its effects',async()=>{
 const a=await running({fail:true});a.api.arriveMusic(1.5);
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
 const a=await running(),output=a.music('corrida')[0].to.to.to.to;
 a.api.setMuted(true);assert.equal(output.gain.value,0);assert.equal(a.store.get('sushinachosMuted'),'1');
 const next=audio({muted:'1'});assert.equal(next.api.isMuted(),true);next.api.unlock();assert.equal(next.gains[0].gain.value,0);
});
test('the run drives the music by its state',()=>{
 const source=fs.readFileSync('js/main.js','utf8').match(/function followMusic\(\) \{[\s\S]*?\r?\n    \}/)[0],calls=[];
 const log=name=>value=>calls.push(value===undefined?name:`${name} ${typeof value==='string'?value:Math.round(value*100)/100}`);
 const currentGame={state:'playing',stage:0,turboTime:0,pepperTime:0,distance:0,speed:20,stopAt:()=>30};
 const scope={currentGame,currentGameType:'runner',stage3d:{musicFor:stage=>stage},musicMoment:'',musicPace:'normal',window:{ChefJohnAudio:{startMusic:log('start'),arriveMusic:log('chega'),crashMusic:log('crash'),turboMusic:log('turbo'),normalMusic:log('normal'),endTurboMusic:log('volta')}}};
 vm.createContext(scope);vm.runInContext(source+';this.run=followMusic',scope);
 const step=change=>{Object.assign(currentGame,change);scope.run();scope.run();return calls.splice(0);};
 assert.deepEqual(step({}),['start 0']);
 assert.deepEqual(step({turboTime:3.25}),['turbo']);
 assert.deepEqual(step({turboTime:.12}),['volta 0.12']);
 assert.deepEqual(step({turboTime:0}),['normal']);
 assert.deepEqual(step({pepperTime:4}),['turbo']);assert.deepEqual(step({pepperTime:.1}),['volta 0.1']);assert.deepEqual(step({pepperTime:0}),['normal']);
 assert.deepEqual(step({state:'arriving'}),['normal','chega 3']);
 assert.deepEqual(step({state:'delivery'}),[]);
 assert.deepEqual(step({state:'playing',stage:1}),['start 1']);
 assert.deepEqual(step({state:'gameover'}),['crash']);
});

// ---- Skate ----
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} ${y}`);
test('each skate song plays its opening once and repeats at its exact points, without a turbo take',async()=>{
 for(const [song,from,to] of [['skate',40.386,91.586],['skate-noite',12.447854,94.733563]]){
  const a=await running({},song),[s]=a.music(song);
  assert.equal(s.loop,true);assert.equal(s.loopStart,from);assert.equal(s.loopEnd,to);assert.deepEqual(s.started,[0,0]);assert.deepEqual(s.to.to.gain.ramps,[]);
  a.api.turboMusic();assert.equal(a.music(song).length,1);assert.equal(s.stopped,null);
 }
});
test('each game downloads only its own sound, and the night song only when the weather asks',async()=>{
 const a=await running({},'skate');assert.deepEqual(a.files.sort(),['skate-derrota.m4a','skate-vitoria.m4a','skate.m4a']);
 a.api.changeMusic('skate-noite');assert.equal(a.music('skate')[0].stopped,null);await a.settle();assert.ok(a.files.includes('skate-noite.m4a'));assert.equal(a.music('skate-noite').length,1);
 const b=await running();for(let i=0;i<9;i++)await b.settle();
 assert.deepEqual(b.files.sort(),['chegada','corrida','corrida-turbo','fim-de-jogo','seaside','seaside-turbo'].map(f=>f+'.m4a').sort());
});
test('the weather swaps the skate songs smoothly and keeps the same song going',async()=>{
 const a=await running({},'skate');a.api.changeMusic('skate');assert.equal(a.music('skate').length,1);
 a.api.changeMusic('skate-noite');await a.settle();const [day]=a.music('skate'),[night]=a.music('skate-noite');
 assert.deepEqual(day.to.to.gain.ramps,[[0,11.8]]);near(day.stopped,11.85);assert.deepEqual(night.to.to.gain.ramps,[[1,11.8]]);
 a.api.crashMusic();near(day.stopped,10.3);near(night.stopped,10.3);
});
test('skate: pausing or standing the phone up holds the clock, and the song goes on from the same point',async()=>{
 const a=await running({},'skate'),[s]=a.music('skate');a.contexts[0].currentTime=30;a.api.pause();assert.equal(a.contexts[0].state,'suspended');
 a.api.play('pop');a.api.roll(250);assert.equal(a.contexts[0].state,'suspended');a.api.unlock();
 assert.equal(a.contexts[0].state,'running');assert.equal(a.music('skate').length,1);assert.equal(s.stopped,null);
});
test('the defeat jingle comes after the fall, with the music already stopped, and gives way to the next play',async()=>{
 for(const next of [true,false]){
  const a=await running({},'skate');a.api.play('bail');a.api.crashMusic();const [jingle]=a.music('skate-derrota');
  near(jingle.started[0],10.35);assert.ok(a.music('skate')[0].stopped<jingle.started[0]);assert.equal(jingle.loop,false);
  a.api.play('gameover');assert.equal(a.music('skate-derrota').length,1);assert.equal(a.music('fim-de-jogo').length,0);
  a.api.prepareMusic(next,'skate');near(jingle.stopped,10.25);
 }
});
test('the last chord of the victory falls when the mascot raises the arms, whatever the braking',async()=>{
 for(const braking of [3.3,4.5]){
  const a=await running({},'skate');a.api.arriveMusic(braking);const [jingle]=a.music('skate-vitoria'),[song]=a.music('skate');
  near(jingle.started[0]+2.6,10+braking+.4);assert.ok(song.stopped>jingle.started[0]&&song.stopped<jingle.started[0]+.5);
  a.api.play('arrival');assert.equal(a.music('skate-vitoria').length,1);assert.equal(a.music('chegada').length,0);
 }
});
test('the wheels sound with the speed, go quiet in the air and stop with the play',async()=>{
 const a=await running({},'skate'),before=a.sources.length;a.api.roll(0);assert.equal(a.sources.length,before);
 a.api.roll(220);const wheels=a.sources.at(-1),gain=wheels.to.to.gain,slow=[gain.value,wheels.playbackRate.value];assert.equal(wheels.loop,true);assert.ok(slow[0]>0);
 a.api.roll(300);assert.ok(gain.value>slow[0]&&wheels.playbackRate.value>slow[1]);assert.equal(a.sources.length,before+1);
 a.api.roll(0);assert.equal(gain.value,0);a.api.prepareMusic(false);assert.equal(wheels.stopped,'já');a.api.roll(300);assert.equal(a.sources.length,before+1);
});
test('the skate changes song without stopping, and a won play keeps its jingle',()=>{
 const main=fs.readFileSync('js/main.js','utf8'),calls=[],log=name=>v=>calls.push(`${name} ${v??''}`.trim());
 const currentGame={state:'playing',stage:1,brakeTime:()=>4};
 const scope=vm.createContext({currentGame,stage3d:{musicFor:stage=>stage<2?'dia':'noite'},musicMoment:'',musicPace:'normal',window:{ChefJohnAudio:{startMusic:log('start'),changeMusic:log('change'),normalMusic(){},arriveMusic:log('chega'),crashMusic:log('crash')}}});
 vm.runInContext(main.match(/function followMusic\(\) \{[\s\S]*?\r?\n    \}/)[0]+';this.run=followMusic',scope);
 const step=change=>{Object.assign(currentGame,change);scope.run();scope.run();return calls.splice(0);};
 assert.deepEqual(step({}),['start dia']);assert.deepEqual(step({stage:2}),['change noite']);assert.deepEqual(step({state:'arriving'}),['chega 4']);
 assert.match(main,/won = currentGameType === 'skate' && !currentGame\?\.hitObject;\s+if \(window\.ChefJohnAudio && !won\)/);
});

// ---- Sushi Ninja em 3D ----
async function slicing(){const a=audio();a.api.unlock();a.api.prepareMusic(true,'ninja');await a.settle();await a.settle();await a.settle();a.api.startMusic('ninja');return a;}
test('the ninja song plays its opening once and repeats exactly the recorded stretch',async()=>{
 const a=await slicing(),[song]=a.music('ninja');
 assert.deepEqual([song.loop,song.loopStart,song.loopEnd],[true,22.141854,118.141854]);assert.deepEqual(song.started,[0,0]);assert.deepEqual(song.to.to.gain.ramps,[]);
});
test('the ninja game loads only its two files, never a faster take, and the run never loads them',async()=>{
 const asked=async song=>{const files=[],window={OfflineAudioContext:class{decodeAudioData(b){return Promise.resolve(b);}}};
  vm.runInNewContext(fs.readFileSync('js/audio.js','utf8'),{window,console,Math,Set,navigator:{},localStorage:{getItem:()=>null},fetch:async url=>{files.push(url);return {ok:true,arrayBuffer:async()=>url};}});
  assert.deepEqual(files,[]);await window.ChefJohnAudio.prepareMusic(true,song);return files.map(f=>f.replace('assets/audio/','').replace('.m4a',''));};
 assert.deepEqual(await asked('ninja'),['ninja','ninja-derrota']);
 assert.deepEqual(await asked('corrida'),['corrida','chegada','fim-de-jogo','corrida-turbo','seaside','seaside-turbo']);
 assert.ok(fs.existsSync('assets/audio/ninja.m4a')&&fs.existsSync('assets/audio/ninja-derrota.m4a')&&!fs.existsSync('assets/audio/ninja-turbo.m4a'));
});
test('the ninja music stops at the end, its own jingle plays once, and a new match silences it',async()=>{
 const a=await slicing();a.api.crashMusic();
 assert.ok(Math.abs(a.music('ninja')[0].stopped-10.35)<1e-6);assert.deepEqual(a.music('ninja-derrota')[0].started,[10.25]);assert.equal(a.music('fim-de-jogo').length,0);
 a.api.play('gameover');assert.equal(a.music('ninja-derrota').length,1);
 a.api.prepareMusic(true,'ninja');assert.equal(a.music('ninja-derrota')[0].stopped,10.25);
 await a.settle();a.api.startMusic('ninja');assert.deepEqual(a.music('ninja')[1].started,[0,0]);
});
test('pausing the ninja game keeps the same voice, so the song goes on from the same point',async()=>{
 const a=await slicing();a.api.pause();assert.equal(a.contexts[0].state,'suspended');a.api.unlock();assert.equal(a.contexts[0].state,'running');
 assert.equal(a.music('ninja').length,1);assert.equal(a.music('ninja')[0].stopped,null);
});
test('effects brought by a game join the others without changing them',async()=>{
 const a=await slicing(),seen=[];a.api.addEffects({novo:(kit,value)=>seen.push([Object.keys(kit).join(),value])});
 a.api.play('novo',3);assert.deepEqual(seen,[['ctx,out,tone,vibrate',3]]);const beeps=a.beeps();a.api.play('coin');assert.equal(a.beeps(),beeps+2);
});
