// Corrida 3D: desenha o estado de RunnerRules (js/pizza-runner.js). Regra e colisão ficam lá; telas, pontuação e envio, em js/main.js.
import * as THREE from 'three';
import { createView, contactShadow, QUALITY } from './view.js';
import { createSky, createLights, applyMood, turnSky, roadAt, shared, MOODS, SUN_LIGHT } from './atmosphere.js';
import { CHUNK, createMaterials, createChunk, createSea, createHills, createObjects, createGate, createRestaurant, createCorner } from './shore.js';
import { cornerAt, END, TURN, STREET } from './corner.js';
import { createMascot } from './mascot.js';
import { createEffects, createRain } from './effects.js';
import { createGlare } from './sunrays.js';
import { createHint } from './hints.js';
import { createGlance } from './glance.js';

const LANE = 2.1, HOME = 9, HILL = 1.1, STEADY = ['playing', 'arriving'];
const CROSSING = new THREE.Matrix4().makeTranslation(0, 0, -END.s), flip = new THREE.Matrix4();
const { lerp, smoothstep, damp } = THREE.MathUtils;

const HUD = `<div class="r3-progress" aria-hidden="true"><i></i></div><p class="r3-stage"></p><p class="r3-toast" role="status"></p><div class="r3-fade"></div>`;

// Monta a orla uma vez só; cada partida é um Runner3D que pede o desenho de si mesmo.
// quality: 'auto' ou um nível fixo. onLost: o navegador tirou o WebGL.
export async function createStage({ host, quality, onLost }) {
    // Os letreiros são pintados em canvas: espera a fonte, mas não trava sem internet.
    await Promise.race([document.fonts.load('84px "Fredoka One"').catch(() => {}), new Promise(r => setTimeout(r, 1500))]);

    // Montar tudo de uma vez travaria a tela: devolve o controle ao navegador entre uma peça e outra.
    const breathe = () => new Promise(r => setTimeout(r, 0));
    await breathe();

    const view = createView({
        host, quality, html: HUD, onLost,
        // A rua precisa sumir na névoa antes do último trecho montado.
        onQuality: q => { shared.uFar.value = (Math.min(q.chunks, chunks.length) - 1) * CHUNK - 8; }
    });
    const { renderer, scene, camera, canvas, hud, calm } = view, $ = s => hud.querySelector(s);

    const paintSky = createSky(renderer, scene), lights = createLights(scene), sun = lights.sun, hills = createHills(scene), glare = createGlare(scene);
    const sea = createSea(scene); shared.uHill.value = HILL; // acima disso o topo da ladeira começa a esconder os buracos da pista
    const fine = view.level === 'alta', materials = createMaterials(); await breathe();
    const objects = createObjects(materials, fine), chunks = [];
    for (let i = 0; i < QUALITY[view.level].chunks; i++) { await breathe(); chunks.push(createChunk(materials, i, fine)); }
    await breathe();
    // Etapas pares terminam na casa da família; ímpares, no restaurante.
    const gates = [createGate(materials), createRestaurant(materials)], finishes = gates.map(g => g.root);
    await breathe();
    // A avenida e a transversal giram em volta do mascote, que continua sempre correndo para -Z.
    const avenue = new THREE.Group(), street = new THREE.Group(); avenue.add(...chunks); street.add(createCorner(materials, fine), finishes[1]); finishes[1].position.z = -HOME;
    for (const g of [avenue, street]) g.matrixAutoUpdate = false;
    const effects = createEffects(scene), rain = createRain(scene);
    const mascot = createMascot(), runner = new THREE.Group(), shade = contactShadow();
    runner.add(mascot.root); scene.add(avenue, street, ...Object.values(objects).map(o => o.group), finishes[0], runner, shade);

    let mood = MOODS[0], width = 1, height = 1;
    view.wire({ sun, glare });
    function setMood(next) {
        mood = next; applyMood(mood, scene, lights, materials, paintSky); rain.mesh.visible = mood.wet > 0; view.rays(mood.rays);
    }
    // Nas voltas a orla aparece invertida: mar à direita, prédios à esquerda. A imagem inteira é espelhada no CSS;
    // as faixas (side) e as texturas com texto são viradas de volta, para o jogo responder igual e dar para ler.
    let side = 1;
    function setSide(next) {
        side = next; canvas.style.transform = side < 0 ? 'scaleX(-1)' : '';
        hills.children[0].visible = side > 0; hills.children[1].visible = side < 0;
        for (const m of [materials.sign, materials.coin]) for (const t of new Set([m.map, m.emissiveMap])) if (t) { t.repeat.x = side; t.offset.x = side < 0 ? 1 : 0; }
    }

    // ---- Partida em cena ----
    let rules = null, shown = -1, time = 0, stride = 0, orbit = 0, step = 0, impact = false, zoom = 0, lean = 0, look = 0, sunSide = 0, heat = 0, turned = 0, aside = false, card = true;
    const glance = createGlance();

    function resize(w, h) {
        width = w; height = h;
        // Mesmos limites do css/3d.css: o cartão da abertura fica ao lado do mascote ou embaixo dele.
        aside = h >= 560 && (w >= 900 || w >= 760 && w > h) || h <= 500 && w > h;
        // Sol sempre sobre o mar: bem à esquerda em tela larga, perto da borda em tela estreita. 21 graus é a posição original do céu.
        const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(w / h < 0.8 ? 34 : 26)) * w / h);
        sunSide = THREE.MathUtils.degToRad(21) - Math.min(THREE.MathUtils.degToRad(32), half * 0.97) - (w / h < 0.8 ? 0.05 : 0);
        view.resize(w, h);
        effects.scale.value = h * renderer.getPixelRatio() * 0.9;
    }

    // ---- Quadro ----
    const matrix = new THREE.Matrix4(), spin = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), place = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), big = new THREE.Vector3(1.3, 1.3, 1.3);
    const right = new THREE.Vector3(), over = new THREE.Vector3();

    // Onde fica quem andou u metros desde o começo da curva, visto da avenida.
    const poseAt = (matrix, u) => { const p = cornerAt(u); return matrix.makeRotationY(-p.angle).setPosition(p.x, 0, -p.s); };
    const streetPose = poseAt(new THREE.Matrix4(), TURN + STREET), cornerStart = new THREE.Matrix4();
    let bend = { angle: 0, pull: 0 };
    function placeWorld(facing) {
        const home = rules.stage % 2 === 1, start = home ? rules.stopAt() - TURN - STREET : Infinity, u = rules.distance - start;
        bend = cornerAt(u > 0 ? u : 0);
        const d = Math.min(rules.distance, start), finish = finishes[rules.stage % 2], first = Math.floor((d - 8) / CHUNK) - (facing ? 1 : 0), n = chunks.length, shown = Math.min(n, QUALITY[view.level].chunks);
        chunks.forEach(c => { c.visible = false; });
        for (let w = first; w < first + shown; w++) { const c = chunks[((w % n) + n) % n]; c.visible = true; c.position.z = d - w * CHUNK; }
        
        // A avenida fica reta e plana bem antes da esquina, para tudo se encaixar.
        const road = roadAt(d), loose = home ? smoothstep(-u, 150, 310) : 1; shared.uTravel.value = d; shared.uCurve.value = road.curve * loose; shared.uHill.value = HILL * loose;
        turnSky(road.turn + sunSide, scene, sun, hills); sea.uSun.value.copy(shared.uSun.value); sea.uTurn.value.copy(shared.uTurn.value); sea.uTravel.value = d;
        if (bend.angle) turnSky(road.turn + sunSide - bend.angle, scene, sun, hills);
        poseAt(avenue.matrix, Math.max(0, u)).invert(); avenue.matrixWorldNeedsUpdate = true; sea.group.matrix.copy(avenue.matrix); sea.group.matrixWorldNeedsUpdate = true;
        cornerStart.makeTranslation(0, 0, home ? Math.min(0, u) : -1e5).premultiply(avenue.matrix);
        street.matrix.multiplyMatrices(cornerStart, streetPose); street.matrixWorldNeedsUpdate = true; street.visible = home && -u < shared.uFar.value + 20;
        shared.uStreet.value.multiplyMatrices(cornerStart, CROSSING).invert();
        // O portal fica 9 m antes da parada; o restaurante, 9 m depois, fechando a transversal.
        const left = rules.stopAt() - rules.distance; if (!home) finish.position.z = 9 - left;
        if (left < 70) gates[rules.stage % 2].cheer(time); for (const f of finishes) f.visible = f === finish && left < shared.uFar.value;
        // Prende a sombra à grade do mapa para a borda não tremer com a pista andando.
        const texel = 52 / sun.shadow.mapSize.x; right.crossVectors(up, SUN_LIGHT).normalize(); over.crossVectors(SUN_LIGHT, right);
        const move = rules.distance % 8, snap = v => (((v * move) % texel) + texel) % texel;
        sun.target.position.set(0, 0, -14).addScaledVector(right, snap(right.z)).addScaledVector(over, snap(over.z));
        sun.position.copy(SUN_LIGHT).multiplyScalar(60).add(sun.target.position);

        for (const o of Object.values(objects)) o.begin();
        for (const o of rules.objects) {
            // A pista inteira anda junto com a distância; só o obstáculo da batida já está no lugar certo.
            const z = o.hit ? o.z : o.z + rules.behind;
            if (o.taken || z > shared.uFar.value) continue;
            // O portal sobe depois de vencido, para não tapar a câmera que vem atrás.
            const coin = o.kind === 'coin', pepper = o.kind === 'pepper', lift = o.kind === 'arch' && !o.hit && z < 0 ? z * z * 0.9 : 0; spin.setFromAxisAngle(up, coin ? time * 3.4 + z * 0.12 : pepper ? Math.sin(time * 2.6) * 0.7 : 0);
            objects[o.kind].put(matrix.compose(place.set((o.lane - 1) * LANE * side, coin ? 1.05 : pepper ? 1.15 + Math.sin(time * 4) * 0.1 : lift, -z), spin, pepper ? big : one));
        }
        for (const o of Object.values(objects)) o.end();
    }

    function animate(dt) {
        const r = rules, menu = r.intro, x = (r.lane - 1) * LANE * side, shift = (r.targetLane - r.lane) * side, pepper = r.pepperTime > 0 && r.state === 'playing', turbo = pepper || r.turboTime > 0 && r.state === 'playing';
        let y = r.jump, pose = 'run', phase = stride;
        if (menu) pose = 'idle';
        else if (r.state === 'gameover' || r.state === 'ended') {
            if (r.hitObject.kind === 'hole') { pose = 'drop'; y = -3.2 * Math.pow(Math.max(0, r.crashTime - 0.12), 2) * 4; }
            else { pose = 'fall'; phase = r.damageProgress; }
        } else if (r.arrivalTime > 0) pose = 'cheer';
        else if (r.slide > 0) pose = 'slide';
        else if (r.jump > 0) { pose = 'jump'; phase = THREE.MathUtils.clamp(0.5 - r.jumpVelocity / 17, 0, 1); }
        const speed = menu || ['gameover', 'ended', 'delivery'].includes(r.state) ? 0 : r.speed;
        stride += dt * (speed ? 9 + speed * 0.34 : 0);
        // No restaurante a câmera continua atrás e é o mascote que se vira, com a fachada ao fundo.
        const home = !menu && r.stage % 2 === 1; turned = home && r.arrivalTime > 0 ? calm ? 1 : damp(turned, 1, 9, dt) : 0;
        runner.position.set(x, y, 0); lean = damp(lean, shift, 14, dt); runner.rotation.set(0, Math.PI * (1 - turned) - lean * 0.45, -lean * 0.16);
        runner.visible = y > -4; shade.position.x = x; shade.visible = y > -0.2; shade.scale.setScalar(Math.max(0.35, 1 - Math.max(0, y) * 0.35));
        mascot.pose(pose, phase, time, dt, glance(r, dt) * 2.6);
        // Na pimenta a massa fica vermelha, piscando quando está para acabar.
        heat = damp(heat, pepper ? (r.pepperTime < 1 ? 0.45 + Math.sin(time * 22) * 0.3 : 0.75) : 0, 10, dt); mascot.heat(heat);

        if (r.state === 'playing' && !menu) {
            const foot = Math.floor(stride / Math.PI);
            if (foot !== step && !y && pose === 'run') effects.dust(x + (foot % 2 ? 0.2 : -0.2), 0.3, turbo ? 3 : 1, speed);
            if (pose === 'slide') effects.dust(x, 0.2, 1, speed);
            if (pepper) effects.pepper(x, y); else if (turbo) effects.flame(x, y);
            step = foot;
        }
        if (r.state === 'gameover' && !impact) { impact = true; if (r.hitObject.kind !== 'hole') effects.crash(x, 1); }
        if (r.arrivalTime > 0 && Math.random() < 0.5) effects.confetti(x);
        effects.update(dt, speed, x, y, turbo); rain.update(time, r.distance, speed);

        // Câmera: de frente no menu e na chegada, atrás durante a corrida, sempre girando em volta do mascote.
        // Só a abertura tem cartão para desviar; na chegada a faixa é baixa e a cena fica no meio.
        if (menu) card = true; else if (r.arrivalTime > 0) card = false;
        const portrait = camera.aspect < 0.8, low = portrait || !aside, back = menu || r.arrivalTime > 0 ? 0 : 1;
        orbit = calm ? back : damp(orbit, back, 3.2, dt); zoom = damp(zoom, turbo ? 1 : 0, turbo ? 5 : 2.5, dt); look = damp(look, x, 9, dt);
        // No restaurante, quanto mais estreita a tela, mais longe a câmera: a família inteira precisa caber.
        const k = smoothstep(orbit, 0, 1), a = lerp(home ? 0.16 : -2.81, 0, k), radius = lerp(home ? low ? 7.6 * THREE.MathUtils.clamp(0.57 / camera.aspect, 1, 1.4) : 6.6 * THREE.MathUtils.clamp(1.85 / camera.aspect, 1, 1.5) : low ? 6.6 : 4.55, 5.7 + zoom * 0.7, k), follow = lerp(1, portrait ? 0.8 : 0.72, k);
        const height = lerp(home ? 1.9 : 1.25, portrait ? 3.3 : 2.9, k) - zoom * 0.25 * k + Math.sin(k * Math.PI) * 1.5, curve = shared.uCurve.value * k;
        camera.position.set(look * follow + Math.sin(a) * radius, height, Math.cos(a) * radius);
        if (r.impactTime > 0 && !calm) { const s = r.impactTime * 0.5; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; }
        // Em pé, a câmera abre um pouco para o lado do mar.
        // A mira passa sempre pelo mascote, para ele não sair do quadro no meio do giro.
        const ahead = 7 * k * k * k, open = k * k * k;
        camera.lookAt(look * lerp(1, 0.86, k) + (curve * 260 + bend.pull * 1.4) * open - (portrait ? 0.6 * open : 0) - Math.sin(a) * ahead, lerp(home ? low ? 2 : 1.75 : card ? low ? -0.25 : 1.15 : low ? 1.5 : 1.25, portrait ? 1.7 : 1.5, k), -Math.cos(a) * ahead);
        camera.rotateZ((curve * 22 + bend.pull * 0.025) * (calm ? 0 : 1));
        camera.fov = lerp(home ? low ? 64 : 44 : low ? 52 : 38, (portrait ? 68 : 52) + (calm ? 4 : 13) * zoom, k);
        // Com o cartão da abertura à direita, o mascote abre espaço para ele.
        const wide = camera.aspect; camera.setViewOffset(wide, 1, card && aside && wide > 1 ? wide * 0.22 * (1 - k) * side : 0, 0, wide, 1);
        camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        glare.update(camera); sea.uEye.value.copy(camera.position).applyMatrix4(flip.copy(sea.group.matrix).invert());
    }

    const bar = $('.r3-progress i'), toast = $('.r3-toast'), stage = $('.r3-stage'), fade = $('.r3-fade');
    const hint = createHint(hud, view.touch), spot = new THREE.Vector3();
    // O gesto acompanha o mascote: abaixo dele em pé, ao lado dele em tela larga, sem tapar a pista à frente.
    function drawHint() {
        const portrait = camera.aspect < 0.8; spot.set(runner.position.x, portrait ? 0 : 0.9, 0).project(camera);
        hint(rules, (spot.x * side + 1) / 2 * width + (portrait ? 0 : height * 0.25), portrait ? Math.min((1 - spot.y) / 2 * height + 84, height - 84) : (1 - spot.y) / 2 * height);
    }
    function drawHud() {
        const done = rules.distance - rules.stageStart, message = rules.messageTime > 0 ? rules.message : '';
        const text = `${rules.stageTitle()} • ${mood.name} • ${Math.max(0, Math.ceil(rules.stageLength() - done))} m`;
        hud.hidden = rules.intro;
        bar.style.transform = `scaleX(${Math.min(1, Math.max(0, done / rules.stageLength()))})`;
        if (toast.textContent !== message) toast.textContent = message;
        if (stage.textContent !== text) stage.textContent = text;
    }
    function draw(next, dt) {
        if (rules !== next) { rules = next; rules.tally ||= view.newTally(); view.measure(rules.tally); shown = -1; impact = false; orbit = 0; look = 0; }
        if (shown !== rules.stage) {
            // A troca de etapa muda céu e chegada de uma vez: um clarão rápido cobre o corte.
            if (shown >= 0) { fade.classList.remove('go'); void fade.offsetWidth; fade.classList.add('go'); }
            shown = rules.stage; const wanted = MOODS[shown % MOODS.length]; if (wanted !== mood) setMood(wanted);
            setSide(shown % 2 ? -1 : 1);
            view.retry();
        }
        time += dt; shared.uTime.value = calm ? 1 : time;
        placeWorld(rules.intro || rules.arrivalTime > 0 && rules.stage % 2 === 0); animate(dt); drawHud(); drawHint(); canvas.classList.add('on');
        if (rules.state === 'playing' && !rules.intro) view.frame();
        view.paint(dt);
    }

    await breathe();
    setMood(mood); view.apply(view.level); resize(host.clientWidth || 2, host.clientHeight || 2);
    // Compila tudo antes de abrir, para o primeiro obstáculo não engasgar.
    rules = new RunnerRules(1, 1, () => {}); rules.intro = true; rules.behind = 0;
    placeWorld(true); animate(0.016); finishes.forEach(f => { f.visible = true; }); street.visible = true; rain.mesh.visible = true;
    for (const o of Object.values(objects)) { o.begin(); o.put(matrix.makeTranslation(0, -60, -20)); o.end(); }
    effects.update(0.016, 1, 0, 0, true); view.paint(0.016);
    effects.update(3, 0, 0, 0, false); rain.mesh.visible = false; rules = null;

    const self = {
        game: 'runner', draw, resize, lost: view.lost, dispose: view.dispose,
        coin(x, y) { effects.coin(x * side, y); },
        musicFor: stage => MOODS[stage % MOODS.length].music,
        createGame: (w, h, done) => new Runner3D(self, w, h, done),
        get level() { return view.level; }
    };
    if (location.hostname === 'localhost') window.run3dDebug = { renderer, scene, camera, shared, get rules() { return rules; }, get level() { return view.level; } };
    return self;
}

// Uma partida: as regras de RunnerRules com o desenho do cenário. Interface igual à das classes de js/pizza-*.js.
class Runner3D extends RunnerRules {
    // `view` é esta mesma corrida vista entre dois passos das regras: só distância, faixa e altura mudam.
    constructor(stage, w, h, done) { super(w, h, done); this.stage3d = stage; this.elapsed = 0; this.intro = true; this.view = Object.create(this); stage.resize(w, h); }
    advance(dt) { this.intro = false; this.elapsed += dt; super.advance(dt); }
    // Abertura: o mascote de frente, atrás do tutorial, sem a partida andar.
    preview(dt) { this.elapsed += dt; this.render(); }
    render() {
        const dt = this.elapsed; this.elapsed = 0;
        Object.assign(this.view, this.drawn()); this.view.behind = this.distance - this.view.distance;
        try { this.stage3d.draw(this.view, dt); } catch (error) { console.error('Falha ao desenhar a corrida 3D:', error); this.stage3d.lost(); }
    }
    // Como o aparelho se saiu, para as estatísticas de fim de partida.
    detail() { return this.view.tally?.report(); }
    resize(w, h) { super.resize(w, h); this.stage3d.resize(w, h); }
    onCoin() {
        const o = this.objects.find(c => c.kind === 'coin' && c.checked && !c.taken && Math.abs(c.lane - this.lane) < 0.42);
        if (o) o.taken = true;
        this.stage3d.coin((this.lane - 1) * LANE, 1.05 + this.jump);
    }
}
