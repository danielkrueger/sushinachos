// Nacho no Skate: desenha o estado de SkateRules (js/skate-rules.js) visto de lado. Regra e colisão ficam lá; telas e pontuação, em js/main.js.
import * as THREE from 'three';
import { createView, contactShadow } from './view.js';
import { createSky, createLights, turnSky, shared, MOODS, SUN_LIGHT } from './atmosphere.js';
import { createClimate } from './climate.js';
import { CHUNK, createMaterials, createSea, createHills, createObjects, createRestaurant } from './shore.js';
import { UNIT, TOP, PIT, createPieces, createBeach, createOffshore } from './promenade.js';
import { createSkater } from './skater.js';
import { createEffects, createWind, createRain, createStorm } from './effects.js';
import { createGlare } from './sunrays.js';
import { createHint, createSkateGuide } from './hints.js';

const { lerp, smoothstep, damp, degToRad, clamp } = THREE.MathUtils;
const FOV = 28, SKY = degToRad(-52); // o céu gira para o sol ficar sobre o mar, na frente da câmera lateral
const SHIFT = 380; // o mar e a espuma foram feitos para quem olha ao longo da praia: aqui o meio deles vem para a frente da câmera
const STRING = 24; // um varal de bandeirinhas a cada tantos metros
// O que cada fase traz de novo, dito quando ela começa.
const NEWS = ['', 'Gaivota no alto: não salte!', 'Abaixe nas lanternas, salte a fogueira!', 'Cuidado: a poça escorrega!'];
const HUD = `<div class="r3-progress" aria-hidden="true"><i></i></div><p class="r3-stage"></p><p class="r3-toast" role="status"></p>`;

export async function createStage({ host, quality, onLost }) {
    await Promise.race([document.fonts.load('84px "Fredoka One"').catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
    const breathe = () => new Promise(r => setTimeout(r, 0));
    await breathe();

    const view = createView({ host, quality, html: HUD, onLost });
    const { renderer, scene, camera, canvas, hud, calm } = view, $ = s => hud.querySelector(s);
    Object.assign(shared.uHill, { value: 0 }); shared.uCurve.value = 0; shared.uFar.value = 900; shared.uStreet.value.makeTranslation(0, 0, 1e5);

    const paintSky = createSky(renderer, scene), lights = createLights(scene), sun = lights.sun, hills = createHills(scene), glare = createGlare(scene), sea = createSea(scene);
    hills.children[1].visible = false; sea.group.children[1].geometry.translate(0, 0, -250);
    sea.group.matrixAutoUpdate = false; sea.group.matrix.makeTranslation(0, 0, SHIFT); sea.group.matrixWorldNeedsUpdate = true;
    const fine = view.level === 'alta', materials = createMaterials(); await breathe();
    const pieces = createPieces(materials, fine, SkateRules.RAMP, SkateRules.PUDDLE), coins = createObjects(materials, fine, ['coin']).coin, pools = [...Object.values(pieces), coins]; await breathe();
    const beaches = []; for (let i = 0; i < 4; i++) { beaches.push(createBeach(materials, i, fine)); await breathe(); }
    const bare = [createBeach(materials, 9, fine, true)]; bare.push(bare[0].clone(), bare[0].clone());
    const offshore = createOffshore(materials, fine), home = createRestaurant(materials); await breathe();
    // O restaurante foi espelhado para a volta da Entrega; aqui ele fica de frente para a câmera.
    home.root.scale.x = 1; home.root.rotation.y = Math.PI / 2; home.root.position.set(-5.75, TOP - 0.16, 0);
    const ground = new THREE.Mesh(new THREE.BoxGeometry(35, 2, 13), materials.matte); ground.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Array(24 * 3).fill(0.55), 3)); ground.geometry.setAttribute('anchor', new THREE.Float32BufferAttribute(new Array(48).fill(0), 2)); ground.position.set(-4, -0.99, -2); home.root.add(ground);

    // Poeira, faíscas e confete nascem na altura do calçadão.
    const air = new THREE.Group(); air.position.y = TOP; const effects = createEffects(air), wind = createWind(air), rain = createRain(scene), storm = createStorm(scene, renderer, calm);
    const skater = createSkater(), rider = new THREE.Group(), shade = contactShadow(); shade.scale.set(0.8, 1, 1.15);
    rider.rotation.y = Math.PI / 2; rider.add(skater.root);
    scene.add(...pools.map(p => p.group), ...beaches, ...bare, offshore, home.root, air, rider, shade);

    view.wire({ sun, glare });
    lights.fill.position.set(14, 7, 5);

    let rules = null, time = 0, width = 1, height = 1, impact = false, close = 1, party = 0, rise = 0, gust = 0, lift = 0, landed = 9, airborne = false, trick = -1, push = 0, rest = 1.2, slope = 0, notice = 0;
    function resize(w, h) { width = w; height = h; view.resize(w, h); effects.scale.value = h * renderer.getPixelRatio() * 2; }

    // ---- Cenário ----
    const matrix = new THREE.Matrix4(), spin = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), place = new THREE.Vector3(), size = new THREE.Vector3(1, 1, 1), right = new THREE.Vector3(), over = new THREE.Vector3();
    const along = new THREE.Quaternion().setFromAxisAngle(up, Math.PI / 2), still = new THREE.Quaternion(), turn = new THREE.Quaternion(), bend = new THREE.Euler();
    const put = (pool, z, y = TOP, x = 0, stretch = 1, turn = still) => pool.put(matrix.compose(place.set(x, y, z), turn, size.set(1, 1, stretch)));
    const MODEL = { rock: 'rock', bench: 'bench', barrier: 'barrier', works: 'pile', scaffold: 'scaffold', flags: 'flags', lanterns: 'lanterns', fire: 'fire', puddle: 'puddle' };
    const pin = (pool, z, y, turn, tall = 1) => pool.put(matrix.compose(place.set(0, y, z), turn, size.set(1, tall, 1)));
    function placeObstacle(p, z) {
        const { kind, x } = p.obstacle, away = x - rules.x, far = Math.max(0, Math.abs(away) - 60) * Math.sign(away); // perto do mascote, tudo está onde as regras dizem
        if (kind === 'gull') { // vem planando ao encontro dele e desce até a altura do salto
            const fly = z - far * 0.35 * UNIT, y = TOP + 2.84 + Math.abs(far) * 0.0035 + (far ? Math.sin(time * 2.2 + x) * 0.06 : 0), beat = Math.sin(time * 9 + x) * 0.65 + 0.25;
            pin(pieces.gull, fly, y, turn.identity()); for (const s of [0, Math.PI]) pin(pieces.wing, fly, y, turn.setFromEuler(bend.set(0, s, beat, 'YXZ')));
        } else if (kind === 'parasol') { // rola com o vento na direção dele, sem passar da beira do piso
            const roll = Math.min(Math.max(far * 0.5, p.width * -0.5), p.width * 0.34) * UNIT;
            pin(pieces.parasol, z - roll, TOP + 0.5, turn.setFromEuler(bend.set(-roll / 0.48 + time * 1.5, 0, 0)));
        } else put(pieces[MODEL[kind]], z);
        if (kind === 'fire') pin(pieces.flame, z, TOP + 0.1, still, 1 + Math.sin(time * 13 + x) * 0.09 + Math.sin(time * 21) * 0.05);
    }
    function placeWorld() {
        const at = x => -(x - rules.x) * UNIT, d = rules.x * UNIT, finish = at(rules.finish());
        for (const p of pools) p.begin();
        rules.platforms.forEach((p, i) => {
            const z1 = at(p.x), z2 = at(p.x + p.width), next = rules.platforms[i + 1];
            if (z1 < -42 || z2 > 16) return;
            const n = Math.max(1, Math.round(p.width * UNIT)), one = p.width * UNIT / n, kind = p.kind;
            for (let k = Math.max(0, Math.floor((z1 - 16) / one)); k < n; k++) { const z = z1 - k * one; if (z < -42) break; put(pieces[kind], z, TOP, 0, one); if (kind === 'deck' && k % 2 === 0) put(pieces.posts, z - one / 2); }
            if (p.gap) { put(pieces.start, z1); put(pieces.rubble, z1 + p.gap * UNIT / 2, PIT); }
            if (next) { put(pieces.edge, z2); if (next.wide && !p.ramp) put(pieces.sign, z2 + 1.1); }
            if (p.ramp) put(pieces.ramp, z2 + SkateRules.RAMP.width * UNIT);
            if (p.obstacle) placeObstacle(p, at(p.obstacle.x));
            if (p.coin && !p.coin.taken) coins.put(matrix.compose(place.set(0, TOP + p.coin.height * UNIT, at(p.coin.x)), spin.setFromAxisAngle(up, Math.PI / 2 + Math.sin(time * 2.6 + p.coin.x) * 0.75), size.setScalar(1.25)));
        });
        // Trechos perto do restaurante ficam sem enfeites: a fachada entra no lugar deles.
        const clear = z => z > finish - 15 && z - CHUNK < finish + 24, start = w => d - w * CHUNK;
        for (let w = Math.floor((d - 20) / STRING); w * STRING < d + 46; w++) { const z = d - w * STRING - 12.3; if (!clear(start(Math.floor(w / 2)))) put(pieces.bunting, z, TOP + 0.55, -2.15, 1, along); }
        for (const p of pools) p.end();

        for (const b of [...beaches, ...bare]) b.visible = false;
        let plain = 0;
        for (let k = 0, w = Math.floor((d - 24) / CHUNK); k < 3; k++, w++) {
            const z = start(w), b = clear(z) ? bare[plain++] : beaches[((w % 4) + 4) % 4];
            b.visible = true; b.position.z = z;
        }
        home.root.position.z = finish + 0.6; home.root.visible = finish > -60; if (finish > -40) home.cheer(time);
        // Ao longe, os barcos andam bem menos que o calçadão.
        offshore.position.z = ((d * 0.16 + 60) % 190) - 60;
        shared.uTravel.value = d; sea.uTravel.value = d + SHIFT;
        // Prende a sombra à grade do mapa para a borda não tremer com o cenário andando.
        const texel = 52 / sun.shadow.mapSize.x; right.crossVectors(up, SUN_LIGHT).normalize(); over.crossVectors(SUN_LIGHT, right);
        const move = d % 8, snap = v => (((v * move) % texel) + texel) % texel;
        sun.target.position.set(-2, 0, -8).addScaledVector(right, snap(right.z)).addScaledVector(over, snap(over.z)); sun.position.copy(SUN_LIGHT).multiplyScalar(60).add(sun.target.position);
    }

    // Segundos até o próximo vão ou obstáculo; jumping: só o que pede salto.
    function ahead(jumping) {
        let near = Infinity;
        rules.platforms.forEach((p, i) => { if (p.obstacle && p.obstacle.x > rules.x && p.obstacle.kind !== 'puddle' && !(jumping && SkateRules.SIZES[p.obstacle.kind][1])) near = Math.min(near, p.obstacle.x - 30 - rules.x); const end = p.x + p.width; if (!p.ramp && rules.platforms[i + 1] && end > rules.x) near = Math.min(near, end - rules.x); });
        return near / rules.pace;
    }
    function animate(dt) {
        const r = rules, menu = r.intro, over = r.state === 'gameover' || r.state === 'ended' && r.hitObject, speed = menu || over ? 0 : r.pace * UNIT, { kick, time: whole } = SkateRules.BOOST, kicking = whole - r.boost;
        let pose = 'ride', phase = 0;
        if (r.arrivalTime > 0) { pose = 'party'; phase = r.arrivalTime / 0.4; }
        else if (over) { pose = 'tumble'; phase = r.crashTime / 1.05; }
        else if (!menu && !r.grounded) {
            if (!airborne) { airborne = true; trick = -1; }
            // trick: segundos desde o segundo salto, ou -1 enquanto ele não vem.
            if (r.jumps === 2) trick = trick < 0 ? 0 : trick + dt;
            if (trick >= 0 && trick < TRICK) { pose = 'trick'; phase = trick / TRICK; } else { pose = 'air'; phase = clamp(0.5 - r.velocity / 860, 0, 1); }
        } else if (!menu) {
            if (airborne) { airborne = false; landed = 0; effects.dust(0, 0.35, 6, speed); push = 0; rest = 0.9; }
            landed += dt; const left = ahead(), hop = ahead(true);
            if (r.duck > 0) { pose = 'duck'; push = 0; rest = 0.7; }
            else if (r.boost > 0 && kicking < kick * 2) { pose = 'push'; phase = kicking % kick / kick; push = 0; rest = 0.9; if (phase > 0.25 && phase < 0.65) effects.dust(0.18, 0.35, 2, speed); }
            else if (hop < 0.34) { pose = 'crouch'; phase = (0.34 - hop) / 0.2; push = 0; rest = 0.7; }
            else if (landed < 0.3) { pose = 'land'; phase = landed / 0.3; }
            else if (r.boost > 0) { pose = 'crouch'; phase = 0.5; rest = 0.5; } // corpo baixo, cortando o vento
            else if (push > 0) { push -= dt; pose = 'push'; phase = 1 - push / PUSH; if (phase > 0.25 && phase < 0.6) effects.dust(0.18, 0.35, 1, speed); }
            else if ((rest -= dt) <= 0 && left > 1.15 && r.state === 'playing') { push = PUSH; rest = 1.5; pose = 'push'; }
        }
        const y = r.height * UNIT, floor = r.platforms.find(p => r.x > p.x && r.x < p.x + p.width), ramp = floor && r.grounded && r.floorOf(floor, r.x) > 0;
        slope = damp(slope, ramp ? Math.atan2(SkateRules.RAMP.height, SkateRules.RAMP.width) : 0, 16, dt);
        rider.position.set(0, TOP + y, 0); skater.root.rotation.z = slope; skater.pose(pose, phase, time, dt, speed);
        // A sombra de contato fica no piso; em cima de um vão não há onde cair.
        shade.visible = Boolean(floor) && y > -0.1; shade.position.y = TOP + 0.03 + (floor ? r.floorOf(floor, r.x) * UNIT : 0); shade.material.opacity = Math.max(0.25, 1 - Math.max(0, y) * 0.22);
        if (over && !impact) { impact = true; if (r.hitObject.kind !== 'gap') effects.crash(0, 1 + y); }
        if (r.arrivalTime > 0 && Math.random() < 0.6) effects.confetti(0);
        const wet = !menu && r.grounded && floor?.obstacle?.kind === 'puddle' && Math.abs(floor.obstacle.x - r.x) < SkateRules.PUDDLE.half; if (wet) effects.splash(0, 0.2, speed);
        const fast = r.state === 'playing' && !menu ? r.gain : 0; gust = damp(gust, fast, 9, dt);
        rain.update(time, r.x * UNIT, speed); if (storm.update(dt, climate.mood.wet > 0 && r.state === 'playing' && !menu)) r.sound('thunder');
        effects.update(dt, speed, 0, y, fast > 0.5 && !calm, false); wind.update(time, Math.max(0, y), gust);

        // ---- Câmera: sempre de lado. Na abertura chega perto; na chegada abre para caber a festa. ----
        const aspect = camera.aspect, ease = (v, to, k) => calm ? to : damp(v, to, k, dt);
        close = ease(close, menu ? 1 : 0, 3); party = ease(party, r.state === 'arriving' || r.arrivalTime > 0 ? 1 : 0, 1.6); rise = damp(rise, Math.max(0, y), 7, dt);
        // Tela muito baixa (Safari deitado, com as barras): mostra menos altura, para o mascote não encolher, e sobe um pouco para caber a moeda alta.
        const floorTall = clamp(17 / aspect, 6.2, 7.9), tight = calm ? 0 : (7.9 - floorTall) / 1.7, high = tight && rules.platforms.some(p => p.coin && !p.coin.taken && p.coin.height > 150 && p.coin.x > rules.x - 40 && p.coin.x < rules.x + 480) ? 0.5 * tight : 0;
        lift = damp(lift, high, 3, dt);
        const play = clamp(16 / aspect, calm ? 7.9 : floorTall, 13) * (calm ? 1 : 1 + gust * 0.07), tall = lerp(lerp(play, clamp(16 / aspect, 9.8, 13), party), clamp(7.5 / aspect, 4.2, 8), close), far = tall / 2 / Math.tan(degToRad(FOV / 2)), wide = tall * aspect;
        const z = -wide * lerp(lerp(calm ? 0.3 : 0.3 - gust * 0.05, 0.02, party), 0.2, close), low = lerp(TOP + tall * 0.37 - 0.55, TOP + 1.2, close) + Math.max((1 - close) * (1 - party) * lift, Math.max(0, rise - 1.6) * lerp(0.5, 0.38, tight)) + (1 - close) * (1 - party) * tight * 0.55;
        camera.fov = FOV; camera.position.set(far, low + far * 0.135, z); 
        if (r.state === 'gameover' && r.crashTime < 0.3 && !calm) { const s = (0.3 - r.crashTime) * 0.5; camera.position.y += (Math.random() - 0.5) * s; camera.position.z += (Math.random() - 0.5) * s; }
        camera.lookAt(0, low, z); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        glare.update(camera); sea.uEye.value.copy(camera.position).setZ(camera.position.z - SHIFT);
    }
    const TRICK = 0.56, PUSH = 0.8;

    const bar = $('.r3-progress i'), toast = $('.r3-toast'), label = $('.r3-stage'), hint = createHint(hud, view.touch, createSkateGuide()), spot = new THREE.Vector3();
    function drawHud() {
        const total = SkateRules.LENGTH, text = `Praia do Gravatá • ${climate.mood.name} • ${Math.max(0, Math.ceil(total - rules.distance))} m`, message = rules.arrivalTime > 0 ? 'Você chegou ao Sushinachos!' : notice > 0 && rules.state === 'playing' ? NEWS[rules.stage] : '';
        hud.hidden = rules.intro; bar.style.transform = `scaleX(${clamp(rules.distance / total, 0, 1)})`;
        if (label.textContent !== text) label.textContent = text;
        if (toast.textContent !== message) toast.textContent = message;
        // O gesto fica acima e à frente do mascote, sem tapar o piso.
        spot.set(0, TOP + 1.1, 0).project(camera); const small = height < 330 ? 0.78 : 1, y = (1 - spot.y) / 2 * height;
        hint(rules, (spot.x + 1) / 2 * width - Math.min(120, width * 0.13), view.touch ? Math.min(y, height - 80 - 102 * small) : y, small); // no toque, sem descer até o botão do turbo
    }
    function draw(next, dt) {
        if (rules !== next) { rules = next; rules.tally ||= view.newTally(); view.measure(rules.tally); impact = airborne = false; landed = 9; push = slope = party = rise = gust = 0; rest = 0.5; notice = 0; view.retry(); storm.reset(); climate.set(rules.stage); }
        if (climate.stage !== rules.stage) { climate.change(rules.stage); notice = 3.4; }
        if (host.dataset.stage !== String(rules.stage)) host.dataset.stage = rules.stage; // cor da barra do navegador (css/3d.css)
        climate.update(dt); notice -= dt;
        time += dt; shared.uTime.value = calm ? 1 : time;
        placeWorld(); animate(dt); drawHud(); canvas.classList.add('on');
        if (rules.state === 'playing' && !rules.intro) view.frame();
        view.paint(dt);
    }

    await breathe();
    const climate = createClimate({ scene, renderer, lights, materials, paintSky, calm, onLight(mood, wet) {
        lights.fill.intensity *= 1.83; view.rays(mood.rays); rain.mesh.visible = wet; materials.walk.roughness = 0.66; // visto de lado, o piso molhado da Entrega cintila
        turnSky(SKY, scene, sun, hills); sea.uSun.value.copy(shared.uSun.value); sea.uTurn.value.copy(shared.uTurn.value);
    } });
    climate.set(0);
    view.apply(view.level); resize(host.clientWidth || 2, host.clientHeight || 2);
    // Compila tudo antes de abrir, para o primeiro obstáculo não engasgar.
    rules = new SkateRules(1, 1, null, 1); rules.intro = true; placeWorld(); animate(0.016); home.root.visible = rain.mesh.visible = true; for (const b of bare) b.visible = true;
    for (const p of pools) { p.begin(); p.put(matrix.makeTranslation(0, -60, -5)); p.end(); }
    view.paint(0.016); rain.mesh.visible = false; rules = null;

    const self = {
        game: 'skate', draw, resize, lost: view.lost, dispose: view.dispose,
        coin(y) { effects.coin(0.3, y); },
        // Fim de tarde e pôr do sol com uma música; noite e chuva com a outra.
        musicFor: stage => stage % 4 < 2 ? 'skate' : 'skate-noite',
        createGame: (w, h, done) => new Skate3D(self, w, h, done),
        get level() { return view.level; }
    };
    if (location.hostname === 'localhost') window.run3dDebug = { renderer, scene, camera, shared, skater, get rules() { return rules; }, get level() { return view.level; } };
    return self;
}

// Uma partida: as regras de SkateRules com o desenho do cenário. Mesma interface de Runner3D (game.js).
class Skate3D extends SkateRules {
    constructor(stage, w, h, done) { super(w, h, done); this.stage3d = stage; this.elapsed = 0; this.intro = true; this.view = Object.create(this); stage.resize(w, h); }
    advance(dt) { this.intro = false; this.elapsed += dt; super.advance(dt); if (typeof ChefJohnAudio !== 'undefined') ChefJohnAudio.roll(this.grounded && ['playing', 'arriving'].includes(this.state) ? this.pace : 0); }
    preview(dt) { this.elapsed += dt; this.render(); }
    render() {
        const dt = this.elapsed; this.elapsed = 0; Object.assign(this.view, this.drawn());
        try { this.stage3d.draw(this.view, dt); } catch (error) { console.error('Falha ao desenhar o skate 3D:', error); this.stage3d.lost(); }
    }
    detail() { return this.view.tally?.report(); }
    resize(w, h) { this.stage3d.resize(w, h); }
    // Segundos até parar na porta, com a freada uniforme das regras.
    brakeTime() { return 2 * (this.finish() - this.x) / this.speed; }
    onCoin(c) { this.stage3d?.coin(c.height * UNIT); }
}
