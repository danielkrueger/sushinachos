// Tela WebGL com níveis gráficos automáticos, igual para a Entrega (game.js) e o skate (skate.js): desenho, pós-processamento, medida de quadros e fim do contexto.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SunRaysPass } from './sunrays.js';
import { createPace, createTally } from './pace.js';

export const QUALITY = {
    alta: { ratio: 2, shadow: 2048, bloom: true, samples: 4, chunks: 5 },
    media: { ratio: 1.5, shadow: 1024, samples: 2, chunks: 4 },
    baixa: { ratio: 1, shadow: 0, chunks: 4 } // com menos trechos a névoa chega perto demais e a rua parece acabar
};

// Sombra simples de contato; na qualidade baixa é a única.
export function contactShadow() {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(30,18,24,.6)'); g.addColorStop(1, 'rgba(30,18,24,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.3).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.position.y = 0.02; m.renderOrder = 1; return m;
}

// html: placar próprio do jogo. onQuality: o que mais depende do nível. onLost: o navegador tirou o WebGL.
export function createView({ host, quality, html, onQuality, onLost }) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches, first = touch ? 'media' : 'alta', fixed = quality !== 'auto';
    let level = fixed ? quality : first;

    const renderer = new THREE.WebGLRenderer({ antialias: level === 'baixa', powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.info.autoReset = false;
    const canvas = renderer.domElement, hud = document.createElement('div');
    canvas.style.display = ''; // o Three.js grava display:block aqui, e o 3D cobriria os outros jogos
    canvas.className = 'r3-canvas'; hud.className = 'r3-hud'; hud.innerHTML = html; hud.hidden = true; host.prepend(canvas, hud);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(55, 1, 0.2, 1200);

    let composer = null, rays = null, sun = null, glare = null, strength = 0, width = 1, height = 1, tally = null, gone = false;
    const pace = createPace(first), watch = { time: -1.5, frames: 0, last: 0 };
    function light() { glare.mesh.visible = !composer && strength > 0; if (rays) rays.strength = strength; }
    function change(next) { if (next) { view.apply(next); tally.change(next); watch.time = -1.5; watch.frames = 0; } }
    function dispose() { if (gone) return; gone = true; canvas.remove(); hud.remove(); renderer.dispose(); renderer.forceContextLoss(); }
    function lost() { if (gone) return; dispose(); onLost(); }
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost(); });

    const view = {
        renderer, canvas, hud, scene, camera, calm, touch, fixed, dispose, lost,
        get level() { return level; },
        // O sol e o clarão do cenário, que também mudam com o nível.
        wire(parts) { ({ sun, glare } = parts); },
        apply(name) {
            level = name; const q = QUALITY[name];
            renderer.setPixelRatio(Math.min(devicePixelRatio, q.ratio));
            sun.castShadow = q.shadow > 0; sun.shadow.map?.dispose(); sun.shadow.map = null; if (q.shadow) sun.shadow.mapSize.set(q.shadow, q.shadow);
            onQuality?.(q);
            composer?.passes.forEach(p => p.dispose?.()); composer?.dispose(); composer = rays = null;
            if (q.samples) {
                composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.samples }));
                composer.addPass(new RenderPass(scene, camera));
                if (q.bloom) composer.addPass(new UnrealBloomPass(new THREE.Vector2(4, 4), 0.22, 0.5, 1.2));
                composer.addPass(rays = new SunRaysPass(camera));
            }
            light(); view.resize(width, height);
        },
        // Força dos raios de sol do clima.
        rays(value) { strength = value; light(); },
        resize(w, h) {
            width = w; height = h; camera.aspect = w / h;
            renderer.setSize(w, h, false); composer?.setPixelRatio(renderer.getPixelRatio()); composer?.setSize(w, h);
        },
        // Uma partida por vez é medida; quem desenha guarda o resumo dela.
        measure(next) { tally = next; watch.time = -1.5; watch.frames = 0; },
        newTally: () => createTally(level),
        retry() { if (!fixed) change(pace.better()); },
        frame() {
            const now = performance.now(), real = (now - watch.last) / 1000; watch.last = now;
            if (real > 0.5) return;
            tally.frame(real);
            if (fixed) return;
            watch.time += real; if (watch.time > 0) watch.frames++;
            if (watch.time < 2) return;
            const fps = watch.frames / watch.time; watch.frames = 0; watch.time = 0;
            change(pace.measure(fps));
        },
        paint(dt) { renderer.info.reset(); if (composer) composer.render(dt); else renderer.render(scene, camera); }
    };
    return view;
}
