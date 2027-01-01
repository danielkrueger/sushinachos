// Runner rules: lanes, jump, slide, turbo, pepper, coins, obstacles and collision in world space. No canvas here;
// the 3D scene (js/3d/game.js) draws from this state.
// The server replays every run with this same file (lib/runner-replay.js) to know its points. So a run depends only on
// its seed and on the moves noted in `actions`: no Math.random, no clock, and only + - * / sqrt, equal in every browser.
// Any change in the result of a run must raise VERSION, so that tabs left open are asked to reload.
// Rows are laid this many meters before the distance where they used to appear (75 m), so the 3D scene never shows them popping in.
const RUNNER_LOOKAHEAD=110;
class RunnerRules {
    static VERSION=1;
    static STEP=1/120; // seconds of one step; frames only group steps (advance)
    constructor(w, h, onGameOver, seed) {
        this.w=w; this.h=h; this.onGameOver=onGameOver; this.start(seed);
    }
    start(seed=Math.floor(Math.random()*2**32)) {
        this.rng=seed|0; this.tick=0; this.clock=0; this.actions=''; this.noted=0;
        this.stage=0; this.stageStart=0; this.deliveryBonus=0; this.coasted=0; this.score=0; this.coins=0; this.distance=0; this.speed=19; this.time=0; this.deliveries=0;
        this.turboTime=0; this.turboCooldown=0; this.pepperTime=0; this.plantPepper();
        this.targetLane=1; this.lane=1; this.jump=0; this.jumpVelocity=0; this.slide=0;
        this.sectionIndex=0; this.easySectionsLeft=2; this.lastChallenge=null; this.lastActionSequence=null;
        this.state='playing'; this.objects=[]; this.spawnTimer=1.5-RUNNER_LOOKAHEAD/19; this.arrivalTime=0; this.arrivalDecel=0;
        this.touch=null; this.crashTime=0; this.damageProgress=0; this.damageDirection=1; this.impactTime=0; this.hitObject=null; this.message='Bora entregar esses pedidos!'; this.messageTime=3;
        this.from={distance:0,lane:1,jump:0};
    }
    random() { // mulberry32
        this.rng=(this.rng+0x6D2B79F5)|0;
        let t=Math.imul(this.rng^this.rng>>>15,1|this.rng);
        t=t+Math.imul(t^t>>>7,61|t)^t;
        return ((t^t>>>14)>>>0)/4294967296;
    }
    // Time of one frame: runs the whole steps that fit in it and keeps the rest for the next one.
    advance(dt) {
        this.clock+=dt;
        while(this.clock>=RunnerRules.STEP&&this.state!=='ended') {
            this.clock-=RunnerRules.STEP;
            this.from.distance=this.distance;this.from.lane=this.lane;this.from.jump=this.jump;
            this.update(RunnerRules.STEP);
        }
    }
    // Where to draw: between the last two steps, by the time left in the clock.
    drawn() {
        const k=Math.min(1,this.clock/RunnerRules.STEP),at=key=>this.from[key]+(this[key]-this.from[key])*k;
        return {distance:at('distance'),lane:at('lane'),jump:at('jump')};
    }
    // A move of the player. The ones with no effect are not noted.
    act(move) {
        if(this.state!=='playing')return;
        const done=move==='L'?this.setLane(this.targetLane-1):move==='R'?this.setLane(this.targetLane+1):move==='J'?this.leap():move==='D'?this.duck():move==='T'&&this.turbo();
        if(done)this.note(move);
    }
    // Steps since the previous move, then its letter: L, R, J, D, T or N (next stage).
    note(move) {this.actions+=(this.tick-this.noted)+move;this.noted=this.tick;}
    // What the server needs to replay this run.
    report() {return {rules:RunnerRules.VERSION,steps:this.tick,actions:this.actions};}
    nextStage() {
        if(this.state!=='delivery') return;
        this.note('N');
        // Meters braked into the destination are not scored; speed keeps growing from total distance.
        this.coasted+=this.distance-this.stageStart-this.stageLength();
        this.stage++;this.stageStart=this.distance;this.objects=[];this.arrivalTime=0;
        this.sectionIndex=0;this.easySectionsLeft=Math.max(1,2-this.stage);this.spawnTimer=1.5-RUNNER_LOOKAHEAD/19;
        this.jump=0;this.jumpVelocity=0;this.slide=0;this.turboTime=0;this.turboCooldown=0;this.pepperTime=0;this.plantPepper();
        this.state='playing';this.message=this.destinationKind()==='family'?'Nova entrega!':'Bora voltar pro Sushinachos!';this.messageTime=2;
    }
    stageLength() {return 1500+Math.min(this.stage,4)*250;}
    // One chili pepper per stage, in the first easy section after this point.
    plantPepper() {this.pepperAt=this.stageStart+this.stageLength()*(.3+this.random()*.3);}
    stopAt() {return this.stageStart+this.stageLength()+30;}
    cruiseSpeed() {return Math.min(40,19+this.distance*.004);}
    destinationKind() {return this.stage%2?'pizzeria':'family';}
    // Even stages deliver to a family; odd stages return to the pizzeria to pick up the next order.
    stageTitle() {return this.destinationKind()==='family'?`ENTREGA ${Math.floor(this.stage/2)+1}`:'VOLTA AO RESTAURANTE';}
    deliveryInfo() {
        return this.destinationKind()==='family'
            ?{title:'🍣 Entrega concluída!',text:'Os clientes receberam os combos de sushi e nachos quentinhos!',button:'Voltar pro Sushinachos →'}
            :{title:'🌮 Pedido pronto!',text:'De volta ao Sushinachos: os próximos pedidos já estão no balcão.',button:'Levar o pedido →'};
    }
    updateScore() {this.score=this.coins+Math.floor((Math.min(this.distance,this.stageStart+this.stageLength())-this.coasted)/10)+this.deliveryBonus;}
    physics(dt,laneRate) {
        this.lane+=(this.targetLane-this.lane)*Math.min(1,dt*laneRate);
        this.slide=Math.max(0,this.slide-dt);
        if(this.jumpVelocity || this.jump>0){this.jump+=this.jumpVelocity*dt;this.jumpVelocity-=22*dt;if(this.jump<0){this.jump=0;this.jumpVelocity=0;}}
        this.messageTime-=dt;
    }
    arrive(dt) {
        this.physics(dt,6);
        const remaining=this.stopAt()-this.distance;
        if(remaining>.05) {this.speed=Math.min(this.speed,Math.sqrt(2*this.arrivalDecel*remaining));this.distance+=Math.min(remaining,Math.max(this.speed,2)*dt);return;}
        if(this.arrivalTime===0) {
            this.distance=this.stopAt();this.speed=0;this.jump=0;this.jumpVelocity=0;this.message=this.destinationKind()==='family'?'Pedido entregue!':'Combo novo na mão!';this.messageTime=1.6;
            // Only the family stop counts as a real delivery; the return trip to the pizzeria does not.
            if(this.destinationKind()==='family')this.deliveries++;
            if(typeof ChefJohnAudio!=='undefined')ChefJohnAudio.play('arrival');
        }
        this.arrivalTime+=dt;
        if(this.arrivalTime>=1.4)this.state='delivery';
    }
    resize(w,h) { this.w=w;this.h=h; }
    // Drawing hook: a coin was just collected.
    onCoin() {}
    setLane(n) { const before=this.targetLane;this.targetLane=Math.max(0,Math.min(2,n));return this.targetLane!==before; }
    leap() { if(this.jump===0 && this.slide<=0){this.jumpVelocity=8.5;if(typeof ChefJohnAudio!=='undefined') ChefJohnAudio.play('jump');return true;} return false; }
    duck() {if(this.jump<.1){this.slide=.8;this.jumpVelocity=0;return true;} return false; }
    turbo() {
        if(this.state!=='playing' || this.turboTime>0 || this.turboCooldown>0 || this.pepperTime>0) return false;
        this.turboTime=3.25; this.turboCooldown=8;
        if(typeof ChefJohnAudio!=='undefined') ChefJohnAudio.play('turbo');
        this.message='TURBO!'; this.messageTime=.9;
        return true;
    }
    spawnRow(at=75) {
        const pick=values=>values[Math.floor(this.random()*values.length)];
        const add=(lane,z,kind)=>{if(this.distance+z<this.stageStart+this.stageLength()-30)this.objects.push({lane,z,kind,checked:false});};
        this.sectionIndex++;
        if(this.easySectionsLeft>0) {
            this.easySectionsLeft--;
            const lane=pick([0,1,2]), safe=pick([0,1,2].filter(n=>n!==lane));
            add(lane,at,pick(['van','barrier','arch','hole','cactus']));
            for(let i=0;i<5;i++) add(safe,at+6+i*3,'coin');
            if(this.distance+at-75>=this.pepperAt) {add(safe,at+24,'pepper');this.pepperAt=Infinity;}
            this.spawnTimer=(52+this.random()*20)/19;
            return;
        }
        const pattern=pick(['slalom','jump','duck','mixed'].filter(p=>p!==this.lastChallenge));
        this.lastChallenge=pattern;
        // Later deliveries give fewer breathers and longer challenges.
        this.easySectionsLeft=pick([[1,2,3],[1,2],[0,1,1,2]][Math.min(this.stage,2)]);
        // Repeated actions form rhythms instead of a predictable jump/duck alternation.
        const rhythms=['JJJ','DDD','DDJJ','JJDDD','JJJDD','DJJJD','JDDJJ','DDDJJ','JJDDJJ','DDJJDD'];
        const sequence=pattern==='mixed'?pick(rhythms.filter(r=>r!==this.lastActionSequence)):null;
        if(sequence) this.lastActionSequence=sequence;
        const count=sequence?sequence.length:pick([3,4,5,6])+Math.min(2,this.stage);
        let safe=pick([0,1,2]), z=at;
        for(let row=0;row<count;row++) {
            // Only adjacent lane changes; 48 m allows action recovery even during turbo.
            if(row) {z+=48+this.random()*16;safe=pick([safe-1,safe,safe+1].filter(n=>n>=0&&n<=2));}
            for(let lane=0;lane<3;lane++) if(lane!==safe) add(lane,z,'van');
            const action=pattern==='jump'?'barrier':pattern==='duck'?'arch':sequence?(sequence[row]==='J'?'barrier':'arch'):null;
            if(action) add(safe,z,action==='barrier'&&this.random()<.35?'hole':action);
            for(let i=0;i<3;i++) add(safe,z+9+i*3,'coin');
        }
        this.spawnTimer=(z-at+65+this.random()*25)/19;
    }

    update(dt) {
        this.tick++;this.time+=dt;
        this.turboTime=Math.max(0,this.turboTime-dt);
        this.turboCooldown=Math.max(0,this.turboCooldown-dt);
        this.pepperTime=Math.max(0,this.pepperTime-dt);
        if(this.state==='gameover') {this.crashTime+=dt;this.damageProgress=Math.min(1,this.crashTime/.75);this.impactTime=Math.max(0,this.impactTime-dt);if(this.crashTime>(this.hitObject?.kind==='hole'?1.5:1.15)){this.state='ended';this.onGameOver(this.score);}return;}
        if(this.state==='arriving') {this.arrive(dt);this.updateScore();return;}
        if(this.state!=='playing') return;
        this.speed=Math.min(50,this.cruiseSpeed()*(this.pepperTime>0?1.6:this.turboTime>0?1.5:1));const step=this.speed*dt;this.distance+=step;
        this.physics(dt,15);
        this.spawnTimer-=step/19;
        while(this.spawnTimer<=0) {const late=this.spawnTimer;this.spawnRow(75+RUNNER_LOOKAHEAD+late*19);this.spawnTimer+=late;}
        for(const o of this.objects) {
            const oldZ=o.z;o.z-=step;
            if(!o.checked && oldZ>=0 && o.z<=0) {
                o.checked=true;
                if(Math.abs(o.lane-this.lane)<.42) {
                    if(o.kind==='coin') {this.coins+=5;if(typeof ChefJohnAudio!=='undefined') ChefJohnAudio.play('coin');this.message='+5 SN Coin';this.messageTime=.5;this.onCoin();}
                    else if(o.kind==='pepper') {o.taken=true;this.pepperTime=4;if(typeof ChefJohnAudio!=='undefined') ChefJohnAudio.play('pepper');this.message='PIMENTA! 🌶️';this.messageTime=1.2;}
                    else if(!(((o.kind==='barrier'||o.kind==='hole'||o.kind==='cactus') && this.jump>.7)||(o.kind==='arch'&&this.slide>0))) {if(typeof ChefJohnAudio!=='undefined') ChefJohnAudio.play('damage');this.state='gameover';this.crashTime=0;this.damageProgress=0;this.impactTime=.38;this.damageDirection=o.lane<this.lane?1:-1;this.jump=0;this.jumpVelocity=0;this.slide=0;o.hit=true;o.z=o.kind==='hole'?-.7:.55;this.hitObject=o;this.message='Opa! Vamos de novo?';this.messageTime=2;break;}
                }
            }
        }
        this.objects=this.objects.filter(o=>o.z>-7);
        if(this.state==='playing'&&this.distance-this.stageStart>=this.stageLength()) {
            // John keeps running into the destination and brakes to stop in front of it.
            this.deliveryBonus+=100;this.state='arriving';this.arrivalTime=0;
            this.objects=[];this.slide=0;this.turboTime=0;this.pepperTime=0;this.targetLane=1;
            this.arrivalDecel=this.speed*this.speed/(2*Math.max(1,this.stopAt()-this.distance));
            this.message=this.destinationKind()==='family'?'A família está esperando!':'Chegando no Sushinachos!';this.messageTime=2;
            if(typeof ChefJohnAudio!=='undefined')ChefJohnAudio.play('coin');
        }
        this.updateScore();
    }
    onTouchStart(x,y) {this.touch={x,y,used:false};}
    onTouchMove(x,y) {
        if(this.state!=='playing' || !this.touch || this.touch.used)return;const dx=x-this.touch.x,dy=y-this.touch.y;
        if(Math.max(Math.abs(dx),Math.abs(dy))<22)return;
        if(Math.abs(dx)>Math.abs(dy))this.act(dx<0?'L':'R');else this.act(dy<0?'J':'D');this.touch.used=true;
    }
    onTouchEnd(x,y) {if(this.state==='playing'&&this.touch&&!this.touch.used){this.act(x<this.w*.38?'L':x>this.w*.62?'R':'J');}this.touch=null;}
    onKeyDown(key) {
        if(this.state!=='playing')return;
        if(['ArrowLeft','a','A'].includes(key))this.act('L');
        if(['ArrowRight','d','D'].includes(key))this.act('R');
        if(['ArrowUp','w','W',' '].includes(key))this.act('J');
        if(['ArrowDown','s','S'].includes(key))this.act('D');
        if(['Shift','Turbo','t','T'].includes(key))this.act('T');
    }
    destroy() {this.state='ended';this.onGameOver=null;}
}
