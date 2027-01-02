// Joga partidas inteiras do Ninja com sorteio fixo e gestos fixos, anotando tudo o que o jogador percebe.
const fs=require('node:fs');
const vm=require('node:vm');

function seeded(seed){return()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;};}

// name: classe a montar (PizzaNinjaGame ou NinjaRules).
function load(seed,name='PizzaNinjaGame',extra={}){
 const math=Object.create(Math);math.random=seeded(seed);
 for(const key of Object.getOwnPropertyNames(Math))if(key!=='random')math[key]=Math[key];
 const sounds=[],scope=vm.createContext({Math:math,ChefJohnAudio:{play:n=>sounds.push(n)},...extra});
 vm.runInContext(fs.readFileSync('js/pizza-ninja.js','utf8')+`;this.Game=${name}`,scope);
 return {Game:scope.Game,sounds};
}

const round=n=>Math.round(n*1e6)/1e6;
// style: 'esperto' só corta comida; 'combo' espera juntar e corta de uma vez; 'parado' não corta; 'louça' corta o primeiro prato ou copo.
function play({seed,w,h,style,seconds=150,game}){
 const {Game,sounds}=game||load(seed);let ends=0,final=null;
 const g=new Game({getContext:()=>({})},w,h,score=>{ends++;final=score;});g.start();
 const log=[];let last='';
 for(let frame=0;frame<seconds*60&&!ends;frame++){
  g.update(1/60);
  if(!g.isGameOver&&frame%9===0){
   const ready=g.items.filter(i=>i.y<h*.72&&i.y>0),food=ready.filter(i=>!i.bad),dish=ready.find(i=>i.bad);
   const safe=(a,b)=>!g.items.some(i=>i.bad&&near(i,a,b));
   if(style==='louça'&&dish&&g.score>=30){g.onTouchStart(dish.x-90,dish.y-20);g.onTouchMove(dish.x+90,dish.y+20);g.onTouchEnd(0,0);}
   else if(style==='combo'&&food.length>1){g.onTouchStart(food[0].x-5,food[0].y);for(let k=0;k<food.length;k++){const from=k?food[k-1]:{x:food[0].x-5,y:food[0].y};if(!safe(from,food[k]))break;g.onTouchMove(food[k].x+3,food[k].y);}g.onTouchEnd(0,0);}
   else if(style!=='parado'&&food.length){const f=food.sort((a,b)=>b.y-a.y)[0],a={x:f.x-40,y:f.y-12},b={x:f.x+40,y:f.y+12};if(safe(a,b)){g.onTouchStart(a.x,a.y);g.onTouchMove(b.x,b.y);g.onTouchEnd(b.x,b.y);}}
  }
  const now=[g.score,g.lives,g.level,g.combo,round(g.waveInterval),g.isGameOver,g.items.length].join();
  if(now!==last){last=now;log.push([frame,g.score,g.lives,g.level,round(g.waveInterval),g.isGameOver?1:0,g.items.map(i=>`${i.id} ${round(i.x)} ${round(i.y)} ${round(i.vx)} ${round(i.vy)} ${round(i.size)}`).join('|')].join(';'));}
 }
 return {ends,final,score:g.score,lives:g.lives,level:g.level,sounds:sounds.join(),log};
}
function near(item,a,b){const l=(b.x-a.x)**2+(b.y-a.y)**2,t=l?Math.max(0,Math.min(1,((item.x-a.x)*(b.x-a.x)+(item.y-a.y)*(b.y-a.y))/l)):0;return Math.hypot(item.x-a.x-t*(b.x-a.x),item.y-a.y-t*(b.y-a.y))<item.size*.9;}

const GAMES=[];
for(const [w,h] of [[390,844],[844,390],[1000,900]])for(const style of ['esperto','combo','parado','louça'])for(const seed of [7,2027])GAMES.push({seed,w,h,style});
module.exports={load,play,seeded,GAMES};
