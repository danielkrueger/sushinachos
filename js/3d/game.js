// Corrida 3D jogável: desenha o estado de RunnerRules (js/pizza-runner.js). Regra e colisão ficam lá.
// Trecho de demonstração: nenhuma pontuação é salva nem enviada.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { createSky, createLights, turnSky, roadAt, shared, SUN_LIGHT } from './atmosphere.js';
import { CHUNK, createMaterials, createChunk, createSea, createHills, createObjects, createFinish } from './shore.js';
import { createMascot } from './mascot.js';
import { createEffects } from './effects.js';
import { SunRaysPass, createGlare } from './sunrays.js';

const LANE = 2.1, LEVELS = ['alta', 'media', 'baixa'];
const QUALITY = {
    alta: { label: 'Alta', ratio: 2, shadow: 2048, bloom: true, samples: 4, chunks: 5 },
    media: { label: 'Média', ratio: 1.5, shadow: 1024, samples: 2, chunks: 4 },
    baixa: { label: 'Baixa', ratio: 1, shadow: 0, chunks: 3 }
};
const { lerp, smoothstep, damp } = THREE.MathUtils;

// Sombra simples de contato; na qualidade baixa é a única.
function contactShadow() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(30,18,24,.6)'); g.addColorStop(1, 'rgba(30,18,24,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.position.y = 0.02; m.renderOrder = 1; return m;
}

const PAGE = `
<div class="r3-hud" hidden>
  <button type="button" class="r3-pause" aria-label="Pausar">❚❚</button>
  <div class="r3-score"><b>0</b><span>SN Coin</span></div>
  <div class="r3-progress" aria-hidden="true"><i></i></div>
  <p class="r3-toast" role="status"></p>
  <button type="button" class="r3-turbo">TURBO</button>
</div>
<section class="r3-panel" aria-live="polite"></section>
<div class="r3-loading" role="status">Montando a orla…</div>`;

export async function start() {
    const params = new URLSearchParams(location.search), $ = s => host.querySelector(s);
    const host = document.createElement('div'); host.id = 'run3d'; host.innerHTML = PAGE; document.body.append(host);
    // Os letreiros são pintados em canvas: espera a fonte, mas não trava sem internet.
    await Promise.race([document.fonts.load('84px "Fredoka One"').catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

    // Sem ?q= a qualidade começa pelo tipo de aparelho e desce sozinha se os quadros caírem.
    const fixed = QUALITY[params.get('q')] ? params.get('q') : null, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let level = fixed || (matchMedia('(pointer: coarse)').matches ? 'media' : 'alta');

    const renderer = new THREE.WebGLRenderer({ antialias: level === 'baixa', powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
    host.prepend(renderer.domElement);
    const canvas = renderer.domElement, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.2, 1200);

    createSky(renderer, scene);
    const sun = createLights(scene), hills = createHills(scene), glare = createGlare(scene);
    createSea(scene); shared.uHill.value = 1.1; // acima disso o topo da ladeira começa a esconder os buracos da pista
    const fine = level === 'alta', materials = createMaterials(), objects = createObjects(materials, fine);
    const chunks = Array.from({ length: QUALITY[level].chunks }, (_, i) => createChunk(materials, i, fine));
    const finish = createFinish(materials), effects = createEffects(scene);
    const mascot = createMascot(), runner = new THREE.Group(), shade = contactShadow();
    runner.add(mascot.root); scene.add(...chunks, ...Object.values(objects).map(o => o.group), finish, runner, shade);

    // ---- Qualidade ----
    let composer = null;
    function applyQuality(name) {
        level = name; const q = QUALITY[name];
        renderer.setPixelRatio(Math.min(devicePixelRatio, q.ratio));
        sun.castShadow = q.shadow > 0; sun.shadow.map?.dispose(); sun.shadow.map = null; if (q.shadow) sun.shadow.mapSize.set(q.shadow, q.shadow);
        // A rua precisa sumir na névoa antes do último trecho montado.
        shared.uFar.value = (Math.min(q.chunks, chunks.length) - 1) * CHUNK - 8;
        composer?.passes.forEach(p => p.dispose?.()); composer?.dispose(); composer = null;
        glare.mesh.visible = !q.samples;
        if (q.samples) {
            composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.samples }));
            composer.addPass(new RenderPass(scene, camera));
            if (q.bloom) composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), 0.22, 0.5, 1.2));
            composer.addPass(new SunRaysPass(camera));
        }
        resize();
    }
    const watch = { time: -1.5, frames: 0 };
    function watchFrames(dt) {
        if (fixed || level === 'baixa') return;
        watch.time += dt; if (watch.time > 0) watch.frames++;
        if (watch.time < 2) return;
        const fps = watch.frames / watch.time; watch.frames = 0; watch.time = 0;
        if (fps < 48) { applyQuality(LEVELS[LEVELS.indexOf(level) + 1]); watch.time = -1.5; }
    }

    // ---- Estado ----
    class Run extends RunnerRules {
        onCoin() {
            const o = this.objects.find(c => c.kind === 'coin' && c.checked && !c.taken && Math.abs(c.lane - this.lane) < 0.42);
            if (o) o.taken = true;
            effects.coin((this.lane - 1) * LANE, 1.05 + this.jump);
        }
    }
    let rules = new Run(1, 1, () => {}), mode = 'menu', time = 0, stride = 0, orbit = 0, step = 0, impact = false, zoom = 0, lean = 0, look = 0, sunSide = 0;

    function resize() {
        const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
        camera.aspect = w / h;
        // Sol sempre sobre o mar: bem à esquerda em tela larga, perto da borda em tela estreita. 21 graus é a posição original do céu.
        const half = Math.atan(Math.tan(THREE.MathUtils.degToRad(w / h < 0.8 ? 34 : 26)) * w / h);
        sunSide = THREE.MathUtils.degToRad(21) - Math.min(THREE.MathUtils.degToRad(32), half * 0.97) - (w / h < 0.8 ? 0.05 : 0);
        renderer.setSize(w, h, false); composer?.setPixelRatio(renderer.getPixelRatio()); composer?.setSize(w, h);
        effects.scale.value = h * renderer.getPixelRatio() * 0.9; rules.resize(w, h);
    }

    // ---- Painéis ----
    const panel = $('.r3-panel'), hud = $('.r3-hud');
    function show(next, title, text, action, label) {
        mode = next; hud.hidden = next !== 'play'; panel.hidden = next === 'play'; if (next === 'play') return;
        const options = { auto: 'Auto', ...Object.fromEntries(LEVELS.map(k => [k, QUALITY[k].label])) };
        panel.innerHTML = `<h1>${title}</h1>${text}<button type="button" class="r3-go">${label}</button>
            <div class="r3-quality" role="group" aria-label="Qualidade gráfica">${Object.entries(options).map(([k, v]) => `<button type="button" data-q="${k}" aria-pressed="${k === (fixed || 'auto')}">${v}</button>`).join('')}</div>
            <a href="./">Ir para a versão 2D</a>`;
        $('.r3-go').addEventListener('click', action); $('.r3-go').focus({ preventScroll: true });
    }
    panel.addEventListener('click', e => { const q = e.target.dataset?.q; if (!q) return; if (q === 'auto') params.delete('q'); else params.set('q', q); location.search = params.toString(); });
    const touch = matchMedia('(pointer: coarse)').matches;
    const help = touch
        ? '<ul><li><b>Deslize ← →</b> troca de faixa</li><li><b>Deslize ↑</b> pula</li><li><b>Deslize ↓</b> passa por baixo</li><li><b>Botão Turbo</b> acelera</li></ul>'
        : '<ul><li><b>← →</b> troca de faixa</li><li><b>↑ ou espaço</b> pula</li><li><b>↓</b> passa por baixo</li><li><b>Shift ou T</b> liga o turbo</li></ul>';
    function play() {
        window.ChefJohnAudio?.unlock();
        rules = new Run(host.clientWidth, host.clientHeight, () => {}); impact = false; watch.time = -1.5; watch.frames = 0;
        show('play');
    }
    const resume = () => show('play');
    function pause() { if (mode === 'play' && ['playing', 'arriving'].includes(rules.state)) show('pause', 'Pausado', help, resume, 'Continuar'); }
    const numbers = () => `<p><strong>${rules.score.toLocaleString('pt-BR')}</strong> SN Coin em ${Math.floor(Math.min(rules.distance, rules.stageLength()))} m</p><p class="r3-note">Trecho de demonstração: esta pontuação não vale para ranking nem cupom.</p>`;

    // ---- Controles ----
    addEventListener('keydown', e => {
        if (e.key === 'Escape') { if (mode === 'play') pause(); else if (mode === 'pause') resume(); return; }
        if (mode !== 'play') return;
        if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault();
        if (!e.repeat) rules.onKeyDown(e.key);
    });
    let finger = null;
    canvas.addEventListener('pointerdown', e => { if (mode !== 'play' || finger !== null) return; finger = e.pointerId; canvas.setPointerCapture(finger); rules.onTouchStart(e.clientX, e.clientY); });
    canvas.addEventListener('pointermove', e => { if (e.pointerId === finger && mode === 'play') rules.onTouchMove(e.clientX, e.clientY); });
    canvas.addEventListener('pointerup', e => { if (e.pointerId !== finger) return; finger = null; if (mode === 'play') rules.onTouchEnd(e.clientX, e.clientY); });
    canvas.addEventListener('pointercancel', () => { finger = null; rules.touch = null; });
    $('.r3-turbo').addEventListener('pointerdown', e => { e.preventDefault(); if (mode === 'play') rules.turbo(); });
    $('.r3-pause').addEventListener('click', pause);
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    addEventListener('resize', resize);

    // ---- Quadro ----
    const matrix = new THREE.Matrix4(), spin = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), place = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const right = new THREE.Vector3(), over = new THREE.Vector3();

    function placeWorld(facing) {
        const d = rules.distance, first = Math.floor((d - 8) / CHUNK) - (facing ? 1 : 0), n = chunks.length, shown = Math.min(n, QUALITY[level].chunks);
        chunks.forEach(c => { c.visible = false; });
        for (let w = first; w < first + shown; w++) { const c = chunks[((w % n) + n) % n]; c.visible = true; c.position.z = d - w * CHUNK; }
        const road = roadAt(d); shared.uTravel.value = d; shared.uCurve.value = road.curve; turnSky(road.turn + sunSide, scene, sun, hills);
        finish.position.z = d - rules.stopAt() + 9; finish.visible = finish.position.z > -shared.uFar.value;
        // Prende a sombra à grade do mapa para a borda não tremer com a pista andando.
        const texel = 52 / sun.shadow.mapSize.x; right.crossVectors(up, SUN_LIGHT).normalize(); over.crossVectors(SUN_LIGHT, right);
        const move = d % 8, snap = v => (((v * move) % texel) + texel) % texel;
        sun.target.position.set(0, 0, -14).addScaledVector(right, snap(right.z)).addScaledVector(over, snap(over.z));
        sun.position.copy(SUN_LIGHT).multiplyScalar(60).add(sun.target.position);

        for (const o of Object.values(objects)) o.begin();
        for (const o of rules.objects) {
            if (o.taken || o.z > shared.uFar.value) continue;
            // O portal sobe depois de vencido, para não tapar a câmera que vem atrás.
            const coin = o.kind === 'coin', lift = o.kind === 'arch' && !o.hit && o.z < 0 ? o.z * o.z * 0.9 : 0; spin.setFromAxisAngle(up, coin ? time * 3.4 + o.z * 0.12 : 0);
            objects[o.kind].put(matrix.compose(place.set((o.lane - 1) * LANE, coin ? 1.05 : lift, -o.z), spin, one));
        }
        for (const o of Object.values(objects)) o.end();
    }

    function animate(dt) {
        const r = rules, x = (r.lane - 1) * LANE, shift = r.targetLane - r.lane, turbo = r.turboTime > 0 && r.state === 'playing';
        let y = r.jump, pose = 'run', phase = stride;
        if (mode === 'menu') pose = 'idle';
        else if (r.state === 'gameover' || r.state === 'ended') {
            if (r.hitObject.kind === 'hole') { pose = 'drop'; y = -3.2 * Math.pow(Math.max(0, r.crashTime - 0.12), 2) * 4; }
            else { pose = 'fall'; phase = r.damageProgress; }
        } else if (r.arrivalTime > 0) pose = 'cheer';
        else if (r.slide > 0) pose = 'slide';
        else if (r.jump > 0) { pose = 'jump'; phase = THREE.MathUtils.clamp(0.5 - r.jumpVelocity / 17, 0, 1); }
        const speed = mode === 'menu' || ['gameover', 'ended', 'delivery'].includes(r.state) ? 0 : r.speed;
        stride += dt * (speed ? 9 + speed * 0.34 : 0);
        runner.position.set(x, y, 0); lean = damp(lean, shift, 14, dt); runner.rotation.set(0, Math.PI - lean * 0.45, -lean * 0.16);
        runner.visible = y > -4; shade.position.x = x; shade.visible = y > -0.2; shade.scale.setScalar(Math.max(0.35, 1 - Math.max(0, y) * 0.35));
        mascot.pose(pose, phase, time, dt);

        if (r.state === 'playing' && mode === 'play') {
            const foot = Math.floor(stride / Math.PI);
            if (foot !== step && !y && pose === 'run') effects.dust(x + (foot % 2 ? 0.2 : -0.2), 0.3, turbo ? 3 : 1, speed);
            if (pose === 'slide') effects.dust(x, 0.2, 1, speed);
            if (turbo) effects.flame(x, y);
            step = foot;
        }
        if (r.state === 'gameover' && !impact) { impact = true; if (r.hitObject.kind !== 'hole') effects.crash(x, 1); }
        if (r.arrivalTime > 0 && Math.random() < 0.5) effects.confetti(x);
        effects.update(dt, speed, x, y, turbo);

        // Câmera: de frente no menu e na chegada, atrás durante a corrida, sempre girando em volta do mascote.
        const portrait = camera.aspect < 0.8, back = mode === 'menu' || r.arrivalTime > 0 ? 0 : 1;
        orbit = calm ? back : damp(orbit, back, 3.2, dt); zoom = damp(zoom, turbo ? 1 : 0, turbo ? 5 : 2.5, dt); look = damp(look, x, 9, dt);
        const k = smoothstep(orbit, 0, 1), a = lerp(-2.81, 0, k), radius = lerp(portrait ? 6.6 : 4.55, (portrait ? 6.5 : 5.7) + zoom * 0.7, k), follow = lerp(1, portrait ? 0.8 : 0.72, k);
        const height = lerp(1.25, portrait ? 3.4 : 2.9, k) - zoom * 0.25 * k, curve = shared.uCurve.value * k;
        camera.position.set(look * follow + Math.sin(a) * radius, height, Math.cos(a) * radius);
        if (r.impactTime > 0 && !calm) { const s = r.impactTime * 0.5; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; }
        // Em pé, a câmera abre um pouco para o lado do mar.
        camera.lookAt(look * lerp(1, 0.86, k) + curve * 260 - (portrait ? 0.6 * k : 0), lerp(portrait ? -0.25 : 1.15, portrait ? 1.7 : 1.5, k), lerp(0, -7, k));
        camera.rotateZ(curve * (calm ? 0 : 22));
        camera.fov = lerp(portrait ? 52 : 38, (portrait ? 68 : 52) + (calm ? 4 : 13) * zoom, k); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
        glare.update(camera);
    }

    const score = $('.r3-score b'), bar = $('.r3-progress i'), toast = $('.r3-toast'), turboButton = $('.r3-turbo');
    function drawHud() {
        const text = rules.score.toLocaleString('pt-BR'), t = rules.turboTime, c = rules.turboCooldown, message = rules.messageTime > 0 ? rules.message : '';
        if (score.textContent !== text) score.textContent = text;
        bar.style.transform = `scaleX(${Math.min(1, rules.distance / rules.stageLength())})`;
        if (toast.textContent !== message) toast.textContent = message;
        const label = t > 0 ? 'TURBO!' : c > 0 ? `${Math.ceil(c)} s` : 'TURBO';
        if (turboButton.textContent !== label) { turboButton.textContent = label; turboButton.disabled = c > 0; turboButton.classList.toggle('on', t > 0); }
    }
    function advance(dt) {
        if (mode !== 'pause') {
            time += dt; shared.uTime.value = calm ? 1 : time;
            if (mode === 'play') rules.update(dt);
            placeWorld(mode === 'menu' || rules.arrivalTime > 0); animate(dt);
            if (mode === 'play') {
                drawHud();
                if (rules.state === 'ended') show('end', 'Opa! Quase lá', numbers(), play, 'Correr de novo');
                else if (rules.state === 'delivery') show('end', 'Pedido entregue!', numbers(), play, 'Correr de novo');
            }
        }
        renderer.info.reset(); if (composer) composer.render(dt); else renderer.render(scene, camera);
    }

    applyQuality(level);
    // Compila tudo antes de abrir, para o primeiro obstáculo não engasgar.
    placeWorld(true); animate(0.016); finish.visible = true;
    for (const o of Object.values(objects)) { o.begin(); o.put(matrix.makeTranslation(0, -60, -20)); o.end(); }
    effects.update(0.016, 1, 0, 0, true); renderer.info.reset(); if (composer) composer.render(); else renderer.render(scene, camera);
    effects.update(3, 0, 0, 0, false);
    show('menu', 'Corrida Sushinachos 3D', help, play, 'Correr');
    let last = performance.now();
    renderer.setAnimationLoop(now => { const real = Math.max(0, now - last) / 1000; last = now; if (mode === 'play' && real < 0.5) watchFrames(real); advance(Math.min(real, 0.05)); });
    $('.r3-loading').remove();
    window.run3dDebug = { renderer, scene, camera, shared, advance, play, get rules() { return rules; }, get mode() { return mode; }, get level() { return level; } };
}
