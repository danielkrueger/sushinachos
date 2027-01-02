// Sushi Ninja em 3D: desenha o estado de NinjaRules (js/pizza-ninja.js). Regra, pontos e área de corte ficam lá; telas e envio, em js/main.js.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createFood } from './ninja-food.js';
import { createGarden } from './ninja-garden.js';
import { createEffects } from './ninja-effects.js';
import { effects as sounds } from './ninja-sounds.js';
import { createMascot } from './mascot.js';
import { createPace, createTally } from './pace.js';

const QUALITY = {
    alta: { ratio: 2, shadow: 2048, bloom: true },
    media: { ratio: 1.5, shadow: 1024 },
    baixa: { ratio: 1, shadow: 0 }
};
const FOV = 46, EYE = { x: 0, y: 2.25, z: 7.2 }, TILT = 0.085;
const DEPTH = 3.5;       // distância do plano das comidas até a câmera, em metros
const BIG = 1.18;        // o desenho cobre a área de corte das regras (0,65 do tamanho para cada lado)
const WIDEST = 1000;     // largura de jogo em px: a mesma da versão 2D, que também não passa disso em tela larga
const { damp, clamp, lerp } = THREE.MathUtils, UNIT = Math.tan(THREE.MathUtils.degToRad(FOV / 2)) * 2;

const HEART = '<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 20.5C5 15.5 2 11.8 2 7.6 2 4.300 4.500 2 7.300 2 9.300 2 11 3.100 12 4.900 13 3.100 14.700 2 16.700 2 19.500 2 22 4.300 22 7.600 22 11.800 19 15.500 12 20.500Z"/></svg>';
const HUD = `<div class="r3-progress" aria-hidden="true"><i></i></div><p class="n3-status"><span class="n3-lives" role="img">${HEART.repeat(3)}</span><span class="n3-level"></span></p><p class="r3-toast" role="status"></p><div class="n3-hurt"></div>`;

// Giro do modelo de um item: inclinação própria, balanço e o giro das regras. Depende só do item, para o corte saber exatamente o que estava na tela.
const turnA = new THREE.Quaternion(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
function poseOf(item, model, out) {
    const phase = item.rotSpeed * 3, t = item.lifeTime, yaw = model.flip ? Math.sin(t * 3.2 + phase) * 0.95 : model.dish ? t * 1.3 : Math.sin(t * 1.9 + phase) * 0.5;
    return out.setFromAxisAngle(Z, -item.rot).multiply(turnA.setFromAxisAngle(X, model.tilt + (model.dish ? 0 : Math.sin(t * 1.5 + phase) * 0.14))).multiply(turnA.setFromAxisAngle(Y, yaw));
}

// Encaixa o plano das comidas na tela: nele, um px de CSS vale o mesmo em qualquer ponto, e a posição das regras é a posição na tela.
export function fitPlane(camera, plane, w, h) {
    camera.fov = FOV; camera.aspect = w / h; camera.updateProjectionMatrix();
    plane.position.z = -DEPTH; plane.scale.setScalar(UNIT * DEPTH / h);
}

// Monta o jardim uma vez só; cada partida é um Ninja3D que pede o desenho de si mesma.
export async function createStage({ host, quality, onLost }) {
    await Promise.race([document.fonts.load('84px "Fredoka One"').catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
    const breathe = () => new Promise(r => setTimeout(r, 0)); await breathe();

    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, first = matchMedia('(pointer: coarse)').matches ? 'media' : 'alta', fixed = quality !== 'auto';
    let level = fixed ? quality : first;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
    const canvas = renderer.domElement, hud = document.createElement('div'), $ = s => hud.querySelector(s);
    canvas.style.display = ''; canvas.className = 'r3-canvas'; hud.className = 'r3-hud n3-hud'; hud.innerHTML = HUD; hud.hidden = true; host.prepend(canvas, hud);

    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(FOV, 1, 0.2, 1500), plane = new THREE.Group(), fine = level === 'alta';
    // Luz só das comidas: acompanha a câmera e não alcança o jardim.
    const glow = new THREE.PointLight('#fff0dc', 7.5, 6.5, 1.4); glow.position.set(-0.9, 1.5, -1.1);
    camera.add(plane, glow); scene.add(camera);
    window.ChefJohnAudio?.addEffects?.(sounds);
    const food = createFood(fine); await breathe();
    const garden = await createGarden({ renderer, scene, food, fine, breathe }), effects = createEffects(plane, food, fine);
    const mascot = createMascot(), cook = new THREE.Group(); cook.add(mascot.root); scene.add(cook); await breathe();

    // ---- Qualidade ----
    let composer = null, width = 1, height = 1;
    function applyQuality(name) {
        level = name; const q = QUALITY[name], sun = garden.key;
        renderer.setPixelRatio(Math.min(devicePixelRatio, q.ratio));
        sun.castShadow = q.shadow > 0; sun.shadow.map?.dispose(); sun.shadow.map = null; if (q.shadow) sun.shadow.mapSize.set(q.shadow, q.shadow);
        composer?.passes.forEach(p => p.dispose?.()); composer?.dispose(); composer = null;
        if (q.bloom) {
            composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
            composer.addPass(new RenderPass(scene, camera)); composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), 0.14, 0.45, 1.2)); composer.addPass(new OutputPass());
        }
        garden.halo.gain.value = composer ? 0.24 : 0.1; // sem pós-processamento a soma de luz pesa mais
        resize(width, height);
    }
    const pace = createPace(first), watch = { time: -1.5, frames: 0, last: 0 }, rewind = () => { watch.time = -1.5; watch.frames = 0; };
    function change(next) { if (next) { applyQuality(next); rules.tally?.change(next); rewind(); } }
    function watchFrames() {
        const now = performance.now(), real = (now - watch.last) / 1000; watch.last = now;
        if (real > 0.5) return;
        rules.tally.frame(real);
        if (fixed) return;
        watch.time += real; if (watch.time > 0) watch.frames++;
        if (watch.time < 2) return;
        const fps = watch.frames / watch.time; watch.frames = 0; watch.time = 0; change(pace.measure(fps));
    }

    // Meia largura visível a d metros da câmera.
    const half = d => UNIT / 2 * d * camera.aspect;
    function resize(w, h) {
        width = w; height = h; fitPlane(camera, plane, w, h);
        renderer.setSize(w, h, false); composer?.setPixelRatio(renderer.getPixelRatio()); composer?.setSize(w, h);
        effects.setup(h, renderer.getPixelRatio()); garden.halo.scale.value = h * renderer.getPixelRatio() / UNIT;
        const portrait = w / h < 0.8; garden.layout(half, portrait);
        cook.userData.x = portrait ? -half(6.7) * 0.42 : -Math.min(half(6.7) * 0.5, 2.6); cook.scale.setScalar(portrait ? 0.92 : 1.05);
    }

    // ---- Partida em cena ----
    let rules = null, time = 0, entry = 1, shake = 0, late = 0, mood = { name: 'idle', left: 0, total: 1 }, turned = 0;
    const shown = new Map(), q = new THREE.Quaternion(), base = new THREE.Euler();
    const react = (name, seconds) => { mood = { name, left: seconds, total: seconds }; };

    function drawItems(dt) {
        // No fim da partida as regras param; o que estava no ar termina de cair só na tela.
        late = rules.isGameOver ? late + dt : 0;
        for (const item of rules.items) {
            let view = shown.get(item); const model = food.models[item.id];
            if (!view) { view = food.take(item.id); view.scale.setScalar(item.size * BIG); plane.add(view); shown.set(item, view); }
            view.position.set(item.x + rules.shift - width / 2 + item.vx * late, height / 2 - item.y - item.vy * late - item.gravity * late * late / 2, 0);
            poseOf(item, model, view.userData.body.quaternion);
            const ring = view.userData.ring; if (ring) { ring.rotation.z = calm ? 0 : -time * 1.6; ring.scale.setScalar(calm ? 1 : 1 + Math.sin(time * 9) * 0.035); ring.position.z = -0.35; }
        }
        for (const [item, view] of shown) if (!rules.items.includes(item)) { food.give(item.id, view); shown.delete(item); }
        effects.trail(rules.trail, width, height, rules.shift); effects.update(dt);
    }
    function drawCook(dt) {
        if (mood.left > 0) mood.left -= dt; else if (mood.name !== 'idle' && mood.name !== 'fall') mood = { name: 'idle', left: 0, total: 1 };
        // Acompanha de leve, com o corpo, a comida que está mais alta.
        let look = 0; if (mood.name === 'idle' && !rules.intro) { const high = rules.items.reduce((a, b) => !a || b.y < a.y ? b : a, null); if (high) look = clamp((high.x + rules.shift - width / 2) / width, -0.5, 0.5) * 1.1; }
        turned = damp(turned, look, 4, dt); const k = 1 - clamp(mood.left / mood.total, 0, 1), fallen = mood.name === 'fall' ? k : 0;
        cook.position.set(cook.userData.x, 0.34 - (mood.name === 'drop' ? Math.sin(k * Math.PI) * 0.16 : 0) - fallen * 0.25, 0.45); cook.rotation.y = 0.12 + turned * 0.7;
        mascot.pose(mood.name, mood.name === 'fall' ? k : mood.name === 'idle' ? 0 : k, calm && mood.name === 'idle' ? 0 : time, dt, turned * 0.4);
    }
    function drawCamera(dt) {
        entry = calm ? (rules.intro ? 1 : 0) : damp(entry, rules.intro ? 1 : 0, 3.4, dt); shake = Math.max(0, shake - dt * 2.6);
        const portrait = camera.aspect < 0.8, drift = calm ? 0 : 1, s = calm ? 0 : shake * shake * 0.05;
        camera.position.set(EYE.x + Math.sin(time * 0.23) * 0.1 * drift + (Math.random() - 0.5) * s, EYE.y + Math.sin(time * 0.31) * 0.04 * drift + (Math.random() - 0.5) * s, EYE.z);
        // Na abertura a câmera abaixa (em pé) ou vira (deitado) para o cartão não tapar o mascote.
        base.set(TILT - entry * (portrait ? 0.2 : 0.02), -entry * (portrait ? 0 : clamp(camera.aspect * 0.06, 0.05, 0.14)) - Math.sin(time * 0.23) * 0.011 * drift, 0, 'YXZ'); camera.quaternion.setFromEuler(base);
        camera.updateMatrixWorld();
    }

    // ---- Placar ----
    const bar = $('.r3-progress i'), toast = $('.r3-toast'), lives = $('.n3-lives'), hearts = [...lives.children], levelText = $('.n3-level'), hurt = $('.n3-hurt');
    let message = '', messageTime = 0, hudLives = -1, hudLevel = -1;
    const replay = (el, name) => { el.classList.remove(name); void el.offsetWidth; el.classList.add(name); };
    function say(text, seconds) { message = text; messageTime = seconds; toast.textContent = text; replay(toast, 'n3-pop'); }
    function drawHud(dt) {
        hud.hidden = rules.intro; bar.style.transform = `scaleX(${clamp(rules.levelTimer / 15, 0, 1).toFixed(3)})`;
        if (messageTime > 0 && (messageTime -= dt) <= 0) { message = ''; toast.textContent = ''; }
        if (hudLives !== rules.lives) { hudLives = rules.lives; hearts.forEach((h, i) => h.classList.toggle('lost', i >= hudLives)); lives.setAttribute('aria-label', `${Math.max(0, hudLives)} de 3 vidas`); }
        if (hudLevel !== rules.level) { hudLevel = rules.level; levelText.textContent = `Nível ${hudLevel}`; }
    }

    function paint(dt) { renderer.info.reset(); if (composer) composer.render(dt); else renderer.render(scene, camera); }
    function clear() { for (const [item, view] of shown) food.give(item.id, view); shown.clear(); effects.clear(); }
    function draw(next, dt) {
        if (rules !== next) { rules = next; clear(); mood = { name: 'idle', left: 0, total: 1 }; message = toast.textContent = ''; messageTime = 0; hudLives = hudLevel = -1; shake = 0; rewind(); if (!fixed) change(pace.better()); rules.tally ||= createTally(level); }
        time += dt; garden.update(dt, time, clamp((rules.level - 4) / 6, 0, 1), calm);
        drawCamera(dt); drawItems(dt); drawCook(dt); drawHud(dt); canvas.classList.add('on');
        if (!rules.intro && !rules.isGameOver) watchFrames();
        paint(dt);
    }

    // ---- Fim do cenário ----
    let gone = false;
    function dispose() { if (gone) return; gone = true; rules?.rest?.(); canvas.remove(); hud.remove(); renderer.dispose(); renderer.forceContextLoss(); }
    function lost() { if (gone) return; dispose(); onLost(); }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost(); });

    await breathe(); applyQuality(level); resize(host.clientWidth || 2, host.clientHeight || 2);
    // Compila tudo antes de abrir: um item de cada tipo, um corte e uma louça quebrada, fora da vista.
    rules = new Ninja3D(null, width, height, null);
    for (const id of Object.keys(food.models)) {
        const item = { ...rules.itemTypes.find(t => t.id === id), x: width / 2, y: height / 2, vx: 0, vy: 0, gravity: 1, size: 40, rot: 0.5, rotSpeed: 0, lifeTime: 0 }; rules.items.push(item);
        poseOf(item, food.models[id], q); if (item.dish) effects.shatter(item, 0, 0, q, 40, 1, 0.3); else effects.slice(item, 0, 0, q, 40, 1, 0.3, '+3', false);
    }
    rules.trail = [{ x: 1, y: 1, life: 1 }, { x: 9, y: 9, life: 1 }]; garden.update(0.016, 0, 1, calm); drawCamera(0); drawItems(0.016); drawCook(0.016); paint(0.016); clear(); garden.update(9, 0, 0, calm); rules = null;

    const self = {
        game: 'ninja', draw, resize, lost, dispose,
        musicFor: () => 'ninja',
        createGame: (w, h, done) => new Ninja3D(self, w, h, done),
        // Acontecimentos da partida, vindos dos ganchos de NinjaRules.
        cut(item, points, dx, dy) { effects.slice(item, item.x + rules.shift - width / 2, height / 2 - item.y, poseOf(item, food.models[item.id], q), item.size * BIG, dx, dy, `+${points}`, item.isCoin || points > item.pts); if (item.isCoin) react('cheer', 0.8); },
        broke(item, dx, dy) { effects.shatter(item, item.x + rules.shift - width / 2, height / 2 - item.y, poseOf(item, food.models[item.id], q), item.size * BIG, dx, dy); shake = 1.4; },
        missed() { shake = Math.max(shake, 0.7); react('drop', 0.7); replay(hurt, 'go'); },
        levelUp(n) { say(`Nível ${n}`, 1.3); },
        combo(n) { say(n > 3 ? `Combo de ${n}!` : `${n} de uma vez!`, 1); react('cheer', 1); },
        over() { react('fall', 0.9); },
        get level() { return level; }
    };
    if (location.hostname === 'localhost') window.ninja3dDebug = { renderer, scene, camera, plane, food, get rules() { return rules; }, get shown() { return shown; }, get level() { return level; } };
    return self;
}

// Uma partida: as regras de NinjaRules com o desenho do jardim. Interface igual à das classes de js/pizza-*.js.
export class Ninja3D extends NinjaRules {
    constructor(stage, w, h, done) { super(Math.min(w, WIDEST), h, done); this.stage3d = stage; this.elapsed = 0; this.intro = false; this.swish = { way: 0, at: 0 }; this.fit(w); stage?.resize(w, h); }
    // Em tela muito larga a área de jogo fica no meio; shift é onde ela começa.
    fit(w) { this.shift = (w - this.w) / 2; }
    resize(w, h) { super.resize(Math.min(w, WIDEST), h); this.fit(w); this.stage3d.resize(w, h); }
    onTouchStart(x, y) { super.onTouchStart(x - this.shift, y); this.swish.way = 0; }
    onTouchMove(x, y) {
        const px = this.lastX, py = this.lastY, s = this.swish; super.onTouchMove(x - this.shift, y);
        if (px === null || this.lastX === null) return;
        // Passada no ar só em gesto largo, e no máximo três por segundo.
        s.way += Math.hypot(this.lastX - px, this.lastY - py); const now = performance.now();
        if (s.way > 130 && now - s.at > 320) { s.way = 0; s.at = now; this.play('ninja-swish'); }
    }
    onTouchEnd(x, y) { super.onTouchEnd(x - this.shift, y); }

    // Lidos por js/main.js para conduzir a música.
    get state() { return this.isGameOver ? 'gameover' : 'playing'; }
    get stage() { return 0; }
    detail() { return this.tally?.report(); }
    advance(dt) { this.intro = false; this.elapsed += dt; super.update(dt); }
    // Abertura: o jardim atrás do tutorial, sem a partida andar.
    preview(dt) { this.intro = true; this.elapsed += dt; this.render(); }
    render() {
        const dt = this.elapsed; this.elapsed = 0;
        try { this.stage3d.draw(this, dt); } catch (error) { console.error('Falha ao desenhar o Ninja 3D:', error); this.stage3d.lost(); }
    }

    play(name, value) { window.ChefJohnAudio?.play(name, value); }
    onLevel() { this.stage3d.levelUp(this.level); this.play('ninja-level'); }
    onMiss() { this.stage3d.missed(); this.play('ninja-miss'); }
    onSlice(item, points, multiplier, dx, dy) { this.stage3d.cut(item, points, dx, dy); this.play(item.isCoin ? 'ninja-coin' : 'ninja-slice', this.combo); }
    onBreak(item, dx, dy) { this.stage3d.broke(item, dx, dy); this.play('ninja-break'); }
    onCombo(count) { this.stage3d.combo(count); this.play('ninja-combo', count); }
    onOver() { this.stage3d.over(); this.linger(); }

    // A tela de fim abre logo; por trás dela os pedaços terminam de cair.
    linger() {
        let last = performance.now(), left = 3.2;
        const step = now => { const dt = clamp((now - last) / 1000, 0, 0.05); last = now; left -= dt; if (this.endTimer <= 0 && dt) { this.elapsed += dt; this.render(); } this.loop = left > 0 ? requestAnimationFrame(step) : 0; };
        this.loop = requestAnimationFrame(step);
    }
    rest() { cancelAnimationFrame(this.loop); this.loop = 0; }
    destroy() { super.destroy(); this.rest(); }
}
