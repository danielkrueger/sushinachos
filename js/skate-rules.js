// Skate rules: an automatic side run with jumps, gaps, obstacles and coins. No canvas here; js/3d/skate.js draws from this state.
// Numbers come from "John no Skate" (chef-john): 20 units make one meter on the sign and the mascot is 82 units tall.
// Made to be replayed by the server like js/pizza-runner.js: a play depends only on its seed and on the moves noted in
// `actions`. So no Math.random, no clock, no screen size, and only + - * / with equal results in every browser.
// Any change in the result of a play must raise VERSION.
// Heights (height, coin, ramp) grow upwards from the ground; x grows in the direction of travel.
class SkateRules {
    static VERSION=4;
    static STEP=1/120;
    static STAGE=750; // meters of each stage, which has its own climate and its own new dangers
    static LENGTH=3000; // meters until the arrival
    static LOOKAHEAD=2400; // units laid ahead of the mascot, always beyond the widest screen
    static JUMP=430;
    static GRAVITY=1100;
    static TALL=82;
    static REACH=15; // half the width of the mascot
    static FALL=72;  // from the boardwalk down to the sand
    static RAMP={width:90,height:26,lift:470};
    // Half width, bottom and top of what makes the mascot crash. On the ground, none is bigger than the rock of the original.
    // What starts at 56 is too tall to jump: only a ducked mascot fits under it. The gull flies where a jump goes and lets who stays on the ground pass.
    static SIZES={rock:[22,0,38],bench:[22,0,30],barrier:[14,0,38],works:[20,0,36],fire:[16,0,36],parasol:[20,0,38],
        flags:[24,56,1e9],scaffold:[24,56,1e9],lanterns:[24,56,1e9],gull:[16,100,128]};
    static HANGING=['flags','scaffold','lanterns'];
    static PUDDLE={half:50,gain:.7}; // rolling through the water makes the board slide faster for a moment
    // What each stage may lay, and what it shows for the first time: that comes first, in this order.
    static STAGES=[
        {fresh:['flags'],kinds:['rock','bench','barrier','flags','flags']},
        {fresh:['gull','scaffold'],kinds:['rock','bench','barrier','works','works','flags','scaffold','scaffold','gull','gull','gull']},
        {fresh:['lanterns','fire'],kinds:['rock','barrier','works','fire','fire','fire','scaffold','lanterns','lanterns','lanterns','gull','gull']},
        {fresh:['puddle','parasol'],kinds:['rock','works','fire','parasol','parasol','parasol','flags','scaffold','lanterns','gull','gull','puddle','puddle','puddle']}
    ];
    static CALM=2200; // units at the start of a stage before its new dangers
    static LOW=50;  // height of the mascot while ducked
    static DUCK=.7; // seconds ducked, counted on the ground
    static DIVE=650; // speed of the fall when ducking in the air
    // Turbo: two kicks on the ground, each releasing half of the extra speed, then a fast glide. Seconds, and how much faster.
    static BOOST={kick:.4,time:3.2,wait:8,gain:.35};
    static SWIPE=.07; // seconds a finger has to show it is a swipe down; then it is a jump
    constructor(w, h, onGameOver, seed) {this.onGameOver=onGameOver;this.start(seed);}
    start(seed=Math.floor(Math.random()*2**32)) {
        this.rng=seed|0;this.tick=0;this.clock=0;this.actions='';this.noted=0;
        this.state='playing';this.stage=0;this.score=0;this.coins=0;this.x=0;this.speed=220;this.passes=0;
        this.height=0;this.velocity=0;this.jumps=0;this.duck=0;this.laid=-1;this.fresh=[];this.boost=0;this.boostWait=0;this.gain=0;this.wish=false;this.press=null;this.grounded=true;this.crashTime=0;this.arrivalTime=0;this.braking=0;this.hitObject=null;
        this.platforms=[{x:-800,width:1350,kind:'walk',gap:0,obstacle:null,coin:null,ramp:false}];
        this.fillCourse();
        this.from={x:0,height:0};
    }
    random() { // mulberry32
        this.rng=(this.rng+0x6D2B79F5)|0;
        let t=Math.imul(this.rng^this.rng>>>15,1|this.rng);
        t=t+Math.imul(t^t>>>7,61|t)^t;
        return ((t^t>>>14)>>>0)/4294967296;
    }
    advance(dt) {
        if(this.press&&!this.press.late&&(this.press.time+=dt)>=SkateRules.SWIPE) {this.press.late=true;this.act('J');}
        this.clock+=dt;
        while(this.clock>=SkateRules.STEP&&this.state!=='ended') {
            this.clock-=SkateRules.STEP;
            if(this.wish&&this.grounded) {this.wish=false;this.act('T');}
            this.from.x=this.x;this.from.height=this.height;
            this.update(SkateRules.STEP);
        }
    }
    // Where to draw: between the last two steps, by the time left in the clock.
    drawn() {
        const k=Math.min(1,this.clock/SkateRules.STEP);
        return {x:this.from.x+(this.x-this.from.x)*k,height:this.from.height+(this.height-this.from.height)*k};
    }
    act(move) {
        if(this.state!=='playing'||!(move==='J'?this.leap():move==='D'?this.crouch():move==='T'&&this.kick()))return;
        this.actions+=(this.tick-this.noted)+move;this.noted=this.tick;
    }
    report() {return {rules:SkateRules.VERSION,steps:this.tick,actions:this.actions};}
    get distance() {return this.x/20;}
    stageAt(x) {return Math.min(SkateRules.STAGES.length-1,Math.floor(x/(SkateRules.STAGE*20)));}
    finish() {return SkateRules.LENGTH*20;}
    level() {return Math.min(10,Math.floor(this.passes/8));}
    topSpeed() {return 220+this.level()*8;}

    // ---- Course ----
    fillCourse() {
        let last=this.platforms[this.platforms.length-1];
        while(last.x+last.width<this.x+SkateRules.LOOKAHEAD) {
            const end=last.x+last.width;
            // The way to the restaurant is one clear floor.
            if(end>=this.finish()-1400) {last.width=this.finish()+SkateRules.LOOKAHEAD*2-last.x;last.home=true;break;}
            const section=this.random(),short=section<.25,long=section>=.75,wide=section>=.85;
            const width=short?280+this.random()*80:long?680+this.random()*240:380+this.random()*200;
            const gap=wide?this.speed*(1.02+this.random()*.08):short?45+this.random()*40:long
                ?100+this.random()*Math.min(60,this.speed*.2)
                :85+this.random()*Math.min(75,this.speed*.25);
            // Some wide gaps come after a ramp, which already gives the first jump. Its platform has no obstacle.
            if(wide&&last.width>=380&&this.platforms.length>1&&!last.obstacle&&this.random()<.9)last.ramp=true;
            const stage=this.stageAt(end),{fresh,kinds}=SkateRules.STAGES[stage];
            if(stage!==this.laid) {this.laid=stage;this.fresh=[...fresh];}
            let obstacle=!short&&!wide&&this.random()<.55?kinds[Math.floor(this.random()*kinds.length)]:null;
            if(!short&&!wide&&this.fresh.length)obstacle=end>stage*SkateRules.STAGE*20+SkateRules.CALM?this.fresh.shift():this.fresh.includes(obstacle)?null:obstacle;
            const next={x:end+gap,width,gap,wide,kind:short?'deck':wide?'works':'walk',ramp:false,
                obstacle:obstacle&&{kind:obstacle,x:end+gap+width*.6},
                coin:{x:end+gap+width*.3,height:!short&&this.random()<.35?220:105,taken:false}};
            this.platforms.push(next);last=next;
        }
    }
    // Ground under x on a platform: zero, or the slope of its ramp.
    floorOf(p,x) {
        const {width,height}=SkateRules.RAMP;
        if(!p.ramp)return 0;
        const k=(x-(p.x+p.width-width))/width;
        return k<=0||k>1?0:k*height;
    }

    // ---- Play ----
    leap() {
        if(this.jumps>=2)return false;
        this.velocity=SkateRules.JUMP;this.jumps++;this.duck=0;this.grounded=false;this.sound(this.jumps>1?'flip':'pop');return true;
    }
    // In the air it pulls the mascot down, already ducked: a swipe taken for a jump at first still works.
    crouch() {this.duck=SkateRules.DUCK;if(!this.grounded)this.velocity=Math.min(this.velocity,-SkateRules.DIVE);this.sound('duck');return true;}
    // Kicking needs the ground.
    kick() {
        if(!this.grounded||this.boostWait>0)return false;
        this.boost=SkateRules.BOOST.time;this.boostWait=SkateRules.BOOST.wait;this.duck=0;this.sound('kick');return true;
    }
    // `speed` is the cruise, which also measures the gaps ahead: the turbo must not make them wider than a jump.
    get pace() {return this.speed*(1+this.gain*SkateRules.BOOST.gain);}
    boosting(dt) {
        const {kick,time}=SkateRules.BOOST,before=time-this.boost;
        this.boostWait=Math.max(0,this.boostWait-dt);
        if(this.boost>0) {
            this.boost=Math.max(0,this.boost-dt);
            const now=time-this.boost;
            if(before<kick&&now>=kick)this.sound('boost');
            this.gain=Math.min(now<kick/2?0:now<kick*1.5?.5:1,this.gain+5*dt);
        } else this.gain=Math.max(0,this.gain-1.5*dt);
    }
    get tall() {return this.duck>0?SkateRules.LOW:SkateRules.TALL;}
    update(dt) {
        if(this.state==='ended')return;
        this.tick++;
        if(this.state==='gameover') {this.crashing(dt);return;}
        if(this.state==='arriving') {this.arrive(dt);return;}
        this.speed=Math.min(this.topSpeed(),this.speed+4*dt);
        const before=this.height,half=SkateRules.REACH,wasGrounded=this.grounded;
        this.boosting(dt);
        this.x+=this.pace*dt;
        this.velocity-=SkateRules.GRAVITY*dt;this.height+=this.velocity*dt;this.grounded=false;
        for(const p of this.platforms) {
            if(p.x>this.x+400)break;
            const end=p.x+p.width,over=this.x+half>p.x&&this.x-half<end;
            if(over) {
                const floor=this.floorOf(p,this.x);
                if(wasGrounded&&this.velocity<=0||this.velocity<=0&&before>=-.01&&this.height<=floor) {this.height=floor;this.velocity=0;this.jumps=0;this.grounded=true;if(!wasGrounded)this.sound('land');}
                else if(this.height<-1) {this.crash('wall');return;}
                // The end of a ramp throws the mascot up; one jump is left in the air.
                if(p.ramp&&this.grounded&&this.x>=end-1) {this.velocity=SkateRules.RAMP.lift;this.jumps=1;this.grounded=false;this.sound('pop');}
            }
            const o=p.obstacle;
            if(o&&o.kind==='puddle') {
                if(this.grounded&&Math.abs(this.x-o.x)<SkateRules.PUDDLE.half) {this.gain=Math.max(this.gain,SkateRules.PUDDLE.gain);if(!o.wet) {o.wet=true;this.sound('splash');}}
            } else if(o) {
                const [wide,bottom,top]=SkateRules.SIZES[o.kind];
                if(this.x+half>o.x-wide&&this.x-half<o.x+wide&&this.height<top&&this.height+this.tall>bottom) {this.crash(o.kind);return;}
            }
            const c=p.coin;
            if(c&&!c.taken&&Math.abs(this.x-c.x)<32&&this.height<c.height+18&&this.height+this.tall>c.height-18) {c.taken=true;this.coins+=10;this.sound('coin');this.onCoin(c);}
            if(!p.passed&&end<this.x-half) {p.passed=true;this.passes++;}
        }
        // Rolling off an edge leaves the same single air jump as after a first jump.
        if(!this.grounded)this.jumps=Math.max(1,this.jumps);
        else if(this.duck>0)this.duck-=dt;
        this.stage=this.stageAt(this.x);this.updateScore();
        if(this.height<=-SkateRules.FALL) {this.height=-SkateRules.FALL;this.crash('gap');return;}
        if(this.x>=this.finish()-500&&this.grounded) {this.state='arriving';this.speed=this.pace;this.boost=this.gain=0;this.braking=this.speed*this.speed/(2*(this.finish()-this.x));return;}
        this.platforms=this.platforms.filter(p=>p.x+p.width>this.x-900);
        this.fillCourse();
    }
    updateScore() {this.score=this.coins+Math.floor(this.distance/10)*5;}
    arrive(dt) {
        const left=this.finish()-this.x;
        if(left>.5) {
            // Same uniform braking as the delivery run.
            while(this.speed*this.speed>2*this.braking*left)this.speed-=.5;
            this.x+=Math.min(left,Math.max(this.speed,20)*dt);this.updateScore();return;
        }
        if(this.arrivalTime===0) {this.x=this.finish();this.speed=0;this.updateScore();this.sound('arrival');}
        this.arrivalTime+=dt;
        if(this.arrivalTime>=3.2) {this.state='ended';this.onGameOver(this.score);}
    }
    crash(kind) {
        this.hitObject={kind};this.state='gameover';this.crashTime=0;this.updateScore();this.sound('bail');
    }
    crashing(dt) {
        this.crashTime+=dt;
        const floor=this.hitObject.kind==='gap'||this.hitObject.kind==='wall'?-SkateRules.FALL:0;
        this.velocity-=SkateRules.GRAVITY*dt;this.height+=this.velocity*dt;
        if(this.height<=floor) {this.height=floor;this.velocity=0;}
        if(this.crashTime>1.4) {this.state='ended';this.onGameOver(this.score);}
    }
    sound(name) {if(typeof ChefJohnAudio!=='undefined')ChefJohnAudio.play(name);}
    // Drawing hook: a coin was just collected.
    onCoin() {}
    // A click jumps at once. A finger may be starting a swipe down: it jumps when lifted or after SWIPE seconds.
    onTouchStart(x,y,touch) {if(touch)this.press={y,time:0};else this.act('J');}
    // After the jump only a clear swipe counts, not a thumb that slides a little.
    onTouchMove(x,y) {if(this.press&&y-this.press.y>=(this.press.late?24:8)) {this.press=null;this.act('D');}}
    // Without a touch (pause, phone stood up, touch cancelled) the press is only forgotten.
    onTouchEnd(x,y,touch) {const press=this.press;this.press=null;if(touch&&press&&!press.late)this.act('J');}
    // Asked in the air, the turbo waits for the landing.
    onKeyDown(key) {if([' ','ArrowUp','w','W'].includes(key))this.act('J');else if(['ArrowDown','s','S'].includes(key))this.act('D');else if(['Shift','Turbo','t','T'].includes(key)&&this.boostWait<=0) {if(this.grounded)this.act('T');else this.wish=true;}}
    resize() {}
    destroy() {this.state='ended';this.onGameOver=null;}
}
