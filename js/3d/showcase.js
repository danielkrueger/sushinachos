// Etapa 1: mascote e cena parada com a luz final, para aprovação. Sem jogo, sem pontuação, sem chamadas ao servidor.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createSky, createLights, shared } from './atmosphere.js';
import { createMaterials, createChunk, createSea, createHills, createProps } from './shore.js';
import { createMascot } from './mascot.js';

const QUALITY = {
    alta: { label: 'Alta', ratio: 2, shadow: 2048, bloom: true, chunks: 5, fine: true },
    media: { label: 'Média', ratio: 1.5, shadow: 1024, bloom: false, chunks: 4, fine: false },
    baixa: { label: 'Baixa', ratio: 1, shadow: 0, bloom: false, chunks: 3, fine: false }
};
const VIEWS = { jogo: 'Visão do jogo', frente: 'De frente', mascote: 'Mascote 360°', angulos: '4 ângulos' };

function buttons(className, options, current, onPick) {
    const bar = document.createElement('div'); bar.className = className;
    for (const [key, label] of Object.entries(options)) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
        b.setAttribute('aria-pressed', String(key === current));
        b.addEventListener('click', () => { for (const o of bar.children) o.setAttribute('aria-pressed', String(o === b)); onPick(key); });
        bar.append(b);
    }
    return bar;
}

// Sombra simples de contato; na qualidade baixa é a única.
function contactShadow() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(40,16,30,.62)'); g.addColorStop(1, 'rgba(40,16,30,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.position.y = 0.02; m.renderOrder = 1; return m;
}

// Estúdio neutro com o mascote nos mesmos quatro ângulos e enquadramento da folha de referência.
function createStudio(renderer, withShadow) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(14, 1, 1, 60), pmrem = new THREE.PMREMGenerator(renderer);
    scene.background = new THREE.Color('#c9c8c6');
    const room = new THREE.Scene(); room.background = new THREE.Color(0.55, 0.55, 0.56);
    const panel = (x, y, z, w, h, power) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
    panel(-5, 6, 5, 6, 4, 5); panel(7, 3, 3, 3, 6, 2);
    scene.environment = pmrem.fromScene(room, 0.03).texture; scene.environmentIntensity = 0.85; pmrem.dispose();
    const key = new THREE.DirectionalLight('#fff6ea', 1.9); key.position.set(-4, 7, 6); key.castShadow = withShadow; key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 }); key.shadow.bias = -0.0005; key.shadow.normalBias = 0.02; key.shadow.radius = 5; scene.add(key);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.16 })); ground.receiveShadow = true; scene.add(ground);
    const models = [[-1.82, 0], [-0.5, 0.6], [0.66, Math.PI / 2], [1.82, Math.PI]].map(([x, angle]) => {
        const m = createMascot(), g = new THREE.Group(); g.add(m.root); g.position.x = x; g.rotation.y = angle; scene.add(g); return { ...m, group: g, x };
    });
    return {
        scene, camera, models,
        frame(aspect) {
            // Na tela em pé os quatro viram uma grade de dois por dois.
            const tall = aspect < 1, width = tall ? 2.75 : 5.18;
            models.forEach((m, i) => { m.group.position.set(tall ? (i % 2 ? 0.66 : -0.66) : m.x, tall && i < 2 ? 2.3 : 0, 0); });
            ground.visible = !tall;
            const distance = Math.max(width / aspect, tall ? 5.4 : 2.9) / 2 / Math.tan(THREE.MathUtils.degToRad(7)), y = tall ? 2.05 : 1.06;
            camera.aspect = aspect; camera.position.set(0, y + distance * 0.035, distance); camera.lookAt(0, y, 0); camera.updateProjectionMatrix();
        }
    };
}

export async function start() {
    const params = new URLSearchParams(location.search);
    const host = document.createElement('div'); host.id = 'run3d';
    host.innerHTML = '<div class="r3-loading" role="status">Montando a orla…</div>';
    document.body.append(host);
    // Os letreiros são pintados em canvas: espera a fonte, mas não trava sem internet.
    await Promise.race([document.fonts.load('84px "Fredoka One"').catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

    let quality = QUALITY[params.get('q')] ? params.get('q') : matchMedia('(pointer: coarse)').matches ? 'media' : 'alta';
    let view = VIEWS[params.get('cena')] ? params.get('cena') : 'jogo';
    const q = QUALITY[quality];

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = q.shadow > 0; renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setPixelRatio(Math.min(devicePixelRatio, q.ratio));
    host.prepend(renderer.domElement);

    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.2, 1200);
    createSky(renderer, scene); createLights(scene, q.shadow);
    shared.uCurve.value = -0.0016; shared.uHill.value = 1.5; shared.uTravel.value = 20;
    const materials = createMaterials();
    for (let i = -1; i < q.chunks - 1; i++) scene.add(createChunk(materials, i, q.fine));
    createSea(scene); createHills(scene); scene.add(createProps(materials));
    const mascot = createMascot(), turn = new THREE.Group(); turn.add(mascot.root, contactShadow()); scene.add(turn);

    let composer = null;
    if (q.bloom) {
        composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
        composer.addPass(new RenderPass(scene, camera));
        composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), 0.22, 0.5, 1.2));
        composer.addPass(new OutputPass());
    }

    let angle = 0.45, drag = null, studio = null;
    function frame() {
        if (view === 'angulos') { studio ??= createStudio(renderer, q.shadow > 0); studio.frame(camera.aspect); return; }
        const portrait = camera.aspect < 0.8;
        turn.rotation.y = view === 'mascote' ? angle + Math.PI : Math.PI;
        if (view === 'jogo') { camera.fov = portrait ? 68 : 52; camera.position.set(portrait ? 0 : 0.5, portrait ? 3.4 : 2.9, portrait ? 6.5 : 5.7); camera.lookAt(0, portrait ? 1.7 : 1.5, -7); }
        else if (view === 'frente') { camera.fov = portrait ? 52 : 38; camera.position.set(-1.5, 1.15, portrait ? -4.4 : -4.3); camera.lookAt(portrait ? 0 : 0.5, 1.2, 0); }
        else { camera.fov = portrait ? 54 : 32; camera.position.set(-2.6, 1.5, -4.2); camera.lookAt(0, portrait ? 1.0 : 1.06, 0); }
        camera.updateProjectionMatrix();
    }
    function resize() {
        const w = host.clientWidth, h = host.clientHeight;
        camera.aspect = w / h; renderer.setSize(w, h, false); composer?.setPixelRatio(renderer.getPixelRatio()); composer?.setSize(w, h); frame();
    }
    addEventListener('resize', resize); resize();

    host.append(
        buttons('r3-quality', Object.fromEntries(Object.entries(QUALITY).map(([k, v]) => [k, v.label])), quality, key => {
            params.set('q', key); params.set('cena', view); location.search = params.toString();
        }),
        buttons('r3-bar', VIEWS, view, key => { view = key; frame(); })
    );
    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', e => { drag = e.clientX; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (drag === null || view !== 'mascote') return; angle += (e.clientX - drag) * 0.011; drag = e.clientX; frame(); });
    for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, () => { drag = null; });

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    renderer.info.autoReset = false;
    renderer.setAnimationLoop(now => {
        const time = still ? 1 : now / 1000;
        shared.uTime.value = time;
        // A cena é parada: o mascote fica congelado na passada; só mar e tecidos se mexem.
        if (view === 'mascote') mascot.pose('idle', 0, time); else mascot.pose('run', 1.8, time);
        renderer.info.reset();
        if (view === 'angulos') { for (const m of studio.models) m.pose('idle', 0, 0); renderer.render(studio.scene, studio.camera); return; }
        if (composer) composer.render(); else renderer.render(scene, camera);
    });
    host.querySelector('.r3-loading').remove();
    window.run3dDebug = { renderer, scene, camera, mascot, shared };
}
