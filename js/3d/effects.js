// Poeira, faíscas, riscos de velocidade e rastro do turbo. Tudo em buffers fixos, sem criar objetos durante a corrida.
import * as THREE from 'three';

const MAX = 180, STREAKS = 46, TAIL = 16;

export function createEffects(scene) {
    // ---- Partículas ----
    const geometry = new THREE.BufferGeometry(), position = new Float32Array(MAX * 3), color = new Float32Array(MAX * 4), size = new Float32Array(MAX);
    for (const [name, array, n] of [['position', position, 3], ['tint', color, 4], ['size', size, 1]]) geometry.setAttribute(name, new THREE.BufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage));
    const scale = { value: 600 };
    const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
        uniforms: { scale }, transparent: true, depthWrite: false,
        vertexShader: 'attribute vec4 tint; attribute float size; uniform float scale; varying vec4 vTint; void main() { vTint = tint; vec4 p = modelViewMatrix * vec4(position, 1.); vTint.a *= smoothstep(3.6, 6., -p.z); gl_Position = projectionMatrix * p; gl_PointSize = size * scale / max(.5, -p.z); }',
        fragmentShader: 'varying vec4 vTint; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vTint.rgb, vTint.a * smoothstep(1., .25, d));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'
    }));
    points.frustumCulled = false; points.renderOrder = 5; scene.add(points);
    const items = Array.from({ length: MAX }, () => ({ life: 0, total: 1, v: new THREE.Vector3(), gravity: 0, alpha: 1, grow: 0, size: 0, color: new THREE.Color() }));
    let next = 0;
    const spread = n => (Math.random() - 0.5) * 2 * n;
    function emit(x, y, z, vx, vy, vz, tint, radius, life, { gravity = 0, alpha = 1, grow = 0, glow = 1 } = {}) {
        const i = next, p = items[i]; next = (next + 1) % MAX;
        position.set([x, y, z], i * 3); p.v.set(vx, vy, vz); p.color.set(tint).multiplyScalar(glow);
        Object.assign(p, { life, total: life, gravity, alpha, grow, size: radius });
    }

    // ---- Riscos de velocidade ao lado da pista ----
    const lines = new THREE.BufferGeometry(), linePosition = new Float32Array(STREAKS * 6);
    lines.setAttribute('position', new THREE.BufferAttribute(linePosition, 3).setUsage(THREE.DynamicDrawUsage));
    const lineMaterial = new THREE.LineBasicMaterial({ color: new THREE.Color(1.6, 1.25, 0.85), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const streaks = new THREE.LineSegments(lines, lineMaterial); streaks.frustumCulled = false; streaks.renderOrder = 6; scene.add(streaks);
    const streakData = Array.from({ length: STREAKS }, (_, i) => { const a = Math.random() * Math.PI, r = 3.6 + Math.random() * 3.5; return { x: Math.cos(a) * r, y: 0.5 + Math.sin(a) * r * 0.8, z: -i * 1.4, l: 1.5 + Math.random() * 3 }; });

    // ---- Rastro: três fitas que seguem por onde o mascote passou ----
    const bands = [[-0.3, 0.62, '#39b54a'], [0, 0.95, '#fff2d8'], [0.3, 0.62, '#ff7a2a']], path = Array(TAIL).fill(0), heights = Array(TAIL).fill(0);
    const ribbon = new THREE.BufferGeometry(), rp = new Float32Array(bands.length * TAIL * 2 * 3), rc = new Float32Array(bands.length * TAIL * 2 * 4), index = [];
    bands.forEach((band, b) => { const c = new THREE.Color(band[2]); for (let i = 0; i < TAIL; i++) for (let s = 0; s < 2; s++) { const k = (b * TAIL + i) * 2 + s; rc.set([c.r * 1.5, c.g * 1.5, c.b * 1.5, Math.pow(1 - i / (TAIL - 1), 1.5)], k * 4); if (i < TAIL - 1 && !s) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } });
    ribbon.setAttribute('position', new THREE.BufferAttribute(rp, 3).setUsage(THREE.DynamicDrawUsage)); ribbon.setAttribute('color', new THREE.BufferAttribute(rc, 4)); ribbon.setIndex(index);
    const trailMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
    const trail = new THREE.Mesh(ribbon, trailMaterial); trail.frustumCulled = false; trail.renderOrder = 4; scene.add(trail);
    let boost = 0;

    return {
        scale,
        dust(x, z, amount, speed) { for (let i = 0; i < amount; i++) emit(x + spread(0.28), 0.08, z + spread(0.2), spread(0.9), 0.5 + Math.random() * 0.9, speed * 0.35, '#d9a877', 0.15, 0.32 + Math.random() * 0.12, { alpha: 0.26, grow: 1.6 }); },
        splash(x, z, speed) { for (let i = 0; i < 5; i++) emit(x + spread(0.5), 0.1, z + spread(0.35), spread(1.4), 1.6 + Math.random() * 2, speed * 0.3 + spread(1), i % 2 ? '#dff0fa' : '#a9cde0', 0.09, 0.4 + Math.random() * 0.15, { gravity: 9, alpha: 0.8 }); },
        coin(x, y) { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; emit(x, y, -0.2, Math.cos(a) * 2.6, Math.sin(a) * 2.6 + 1, 1, i % 3 ? '#ffc23a' : '#fff4c8', 0.11, 0.42, { gravity: 5, glow: 1.8 }); } },
        crash(x, y) {
            for (let i = 0; i < 26; i++) emit(x, y, -0.3, spread(5), 1 + Math.random() * 5, Math.random() * 4, ['#f2b13c', '#e0902a', '#ffe0a0'][i % 3], 0.07 + Math.random() * 0.09, 0.7 + Math.random() * 0.4, { gravity: 13 });
            for (let i = 0; i < 12; i++) emit(x + spread(0.5), 0.3, 0, spread(2), Math.random() * 1.6, spread(1), '#e6c3a0', 0.4, 0.8, { alpha: 0.45, grow: 1.8 });
        },
        flame(x, y) { emit(x + spread(0.3), y + 0.35 + spread(0.15), 0.35, spread(0.6), 0.4, 7 + Math.random() * 4, Math.random() < 0.5 ? '#ff8a2a' : '#ffd25a', 0.16, 0.28, { glow: 2, grow: -0.6 }); },
        // Pimenta: fumaça saindo pelos dois lados da cabeça e fogo mais alto que o do turbo.
        pepper(x, y) {
            for (const s of [-1, 1]) emit(x + s * 0.36, y + 1.42, 0.05, s * (2.2 + Math.random() * 1.2), 1.3 + Math.random(), 1.2 + spread(0.5), Math.random() < 0.3 ? '#ffb07a' : '#fff4ea', 0.2, 0.5, { alpha: 0.7, grow: 1.7, gravity: -2 });
            for (let i = 0; i < 2; i++) emit(x + spread(0.34), y + 0.3 + Math.random() * 0.5, 0.35, spread(0.8), 1.2 + Math.random() * 1.5, 4 + Math.random() * 3, ['#ff2f14', '#ff8a2a', '#ffd25a'][Math.floor(Math.random() * 3)], 0.24, 0.32, { glow: 2.2, grow: -0.6 });
        },
        confetti(x) { emit(x + spread(4), 4.5 + Math.random() * 1.5, spread(3), spread(0.8), -0.6, spread(0.5), ['#e2412c', '#39b54a', '#ffc247', '#d9368a', '#3fa9c9', '#fff6e4'][next % 6], 0.1, 2.6, { gravity: 0.8 }); },
        // tail: as fitas do rastro, que só se leem por trás do mascote.
        update(dt, speed, x, y, turbo, tail = true) {
            items.forEach((p, i) => {
                if (p.life <= 0) { size[i] = 0; color[i * 4 + 3] = 0; return; }
                p.life -= dt; p.v.y -= p.gravity * dt;
                position[i * 3] += p.v.x * dt; position[i * 3 + 1] = Math.max(0.03, position[i * 3 + 1] + p.v.y * dt); position[i * 3 + 2] += p.v.z * dt;
                const k = Math.max(0, p.life / p.total); size[i] = p.size * (1 + p.grow * (1 - k));
                color[i * 4] = p.color.r; color[i * 4 + 1] = p.color.g; color[i * 4 + 2] = p.color.b; color[i * 4 + 3] = p.alpha * Math.min(1, k * 2);
            });
            for (const a of Object.values(geometry.attributes)) a.needsUpdate = true;

            boost += ((turbo ? 1 : 0) - boost) * Math.min(1, dt * 7);
            lineMaterial.opacity = boost * 0.5; streaks.visible = trail.visible = boost > 0.01; trailMaterial.opacity = boost * 0.75; trail.visible &&= tail;
            if (!streaks.visible) { path.fill(x); heights.fill(y); return; }
            streakData.forEach((s, i) => { s.z += speed * 1.5 * dt; if (s.z > 7) s.z -= 65; linePosition.set([s.x, s.y, s.z, s.x, s.y, s.z - s.l * (0.4 + boost)], i * 6); });
            lines.attributes.position.needsUpdate = true;
            // Cada ponto da fita anda para trás com a pista.
            const gap = 0.3, move = Math.min(1, speed * dt / gap);
            for (let i = TAIL - 1; i > 0; i--) { path[i] += (path[i - 1] - path[i]) * move; heights[i] += (heights[i - 1] - heights[i]) * move; }
            path[0] = x; heights[0] = y;
            bands.forEach((band, b) => { for (let i = 0; i < TAIL; i++) for (let s = 0; s < 2; s++) rp.set([path[i] + band[0] + (s - 0.5) * 0.17 * (1 - i / TAIL), heights[i] + band[1], 0.25 + i * gap], ((b * TAIL + i) * 2 + s) * 3); });
            ribbon.attributes.position.needsUpdate = true;
        }
    };
}

// Vento do skate: riscos que saem das costas do mascote e correm para trás, alguns terminando em caracol. Feito para quem olha de lado.
export function createWind(scene) {
    const ROWS = [[0.22, 1.9, 0, 0.7], [0.5, 1.5, 1, 0.1], [0.86, 2.3, 0, 0.45], [1.12, 1.9, 1, 0.8], [1.5, 2.1, 0, 0.25], [1.72, 1.35, 1, 0.55]], N = 56;
    const place = [], flow = [], index = [], point = (row, t) => {
        const [y, long, curl] = row, straight = curl ? 0.62 : 1, wave = Math.sin(t * 6 + y * 4) * 0.05;
        if (!curl || t <= straight) return [long * t / straight, y + wave * (1 - (curl ? t / straight : 0))];
        const u = (t - straight) / (1 - straight), angle = u * 5.4, r = 0.3 * (1 - u * 0.6); return [long + Math.sin(angle) * r, y + 0.3 - Math.cos(angle) * r];
    };
    ROWS.forEach((row, n) => { for (let i = 0; i <= N; i++) {
        const t = i / N, [z, y] = point(row, t), [z2, y2] = point(row, t + 0.004), long = Math.hypot(z2 - z, y2 - y) || 1, half = 0.05 * Math.sqrt(Math.sin(Math.PI * Math.min(1, t * 0.97 + 0.02)));
        for (const s of [-1, 1]) { place.push(n % 2 ? 0.3 : -0.3, y + s * half * (z2 - z) / long, 0.3 + z - s * half * (y2 - y) / long); flow.push(t, row[3]); }
        if (i < N) { const k = (n * (N + 1) + i) * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(place, 3)); g.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 2)); g.setIndex(index);
    const uniforms = { time: { value: 0 }, power: { value: 0 } };
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: 'attribute vec2 flow; varying vec2 vFlow; void main() { vFlow = flow; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        // Cada sopro nasce junto ao corpo, corre até o fim do risco e some.
        fragmentShader: 'uniform float time, power; varying vec2 vFlow; void main() { float head = fract(time * 1.5 + vFlow.y) * 1.9, back = head - vFlow.x; gl_FragColor = vec4(1., .98, .93, power * .92 * smoothstep(0., .06, back) * smoothstep(.85, .3, back)); }'
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.visible = false; scene.add(mesh);
    return { update(time, y, power) { mesh.visible = power > 0.01; mesh.position.y = y; uniforms.time.value = time; uniforms.power.value = power; } };
}

// Raio sobre o mar: um traço quebrado novo a cada vez, que clareia a cena e some. calm: quem prefere menos movimento não vê clarão.
export function createStorm(scene, renderer, calm) {
    const N = 15, place = new Float32Array((N + 7) * 18), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(place, 3));
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.8, 3.4), transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false });
    const bolt = new THREE.Mesh(g, material); bolt.frustumCulled = false; bolt.visible = false; bolt.renderOrder = -5; scene.add(bolt);
    let wait = 3, age = 9, thunder = 0;
    const piece = (n, z1, y1, z2, y2, w) => place.set([0, y1, z1 - w, 0, y1, z1 + w, 0, y2, z2 + w, 0, y1, z1 - w, 0, y2, z2 + w, 0, y2, z2 - w], n * 18);
    function strike() {
        let z = 0, y = 62, fork = null;
        for (let i = 0; i < N; i++) { const z2 = z + (Math.random() - 0.5) * 9, y2 = y - 62 / N; piece(i, z, y, z2, y2, 0.5 - i * 0.02); z = z2; y = y2; if (i === 4) fork = [z, y]; }
        const side = Math.random() < 0.5 ? -1 : 1; [z, y] = fork;
        for (let i = N; i < N + 7; i++) { const z2 = z + side * (1 + Math.random() * 5), y2 = y - 2.6; piece(i, z, y, z2, y2, 0.24 - (i - N) * 0.025); z = z2; y = y2; }
        g.attributes.position.needsUpdate = true; bolt.position.set(-170, 0, -18 - Math.random() * 62);
        age = 0; thunder = 0.5 + Math.random() * 0.5; wait = 6 + Math.random() * 6;
    }
    return {
        // Devolve true no instante do trovão, que chega depois do clarão.
        update(dt, on) {
            if (on && (wait -= dt) <= 0) strike();
            age += dt; const light = age < 1 ? Math.max(0, 1 - age / 0.45) : 0;
            bolt.visible = !calm && light > 0; material.opacity = Math.min(1, light * 1.6); renderer.toneMappingExposure = calm ? 1 : 1 + light * 0.55;
            const before = thunder; thunder = Math.max(0, thunder - dt); return before > 0 && thunder === 0;
        },
        reset() { age = 9; thunder = 0; wait = 3; }
    };
}

// Chuva em volta da câmera: a posição sai toda do tempo, sem custo por gota no processador.
export function createRain(scene) {
    const n = 420, place = new Float32Array(n * 6), end = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { const p = [(Math.random() - 0.5) * 22, Math.random() * 10, Math.random() * 34]; place.set([...p, ...p], i * 6); end[i * 2 + 1] = 1; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(place, 3)); g.setAttribute('end', new THREE.BufferAttribute(end, 1));
    const uniforms = { time: { value: 0 }, travel: { value: 0 }, lean: { value: 0 } };
    const mesh = new THREE.LineSegments(g, new THREE.ShaderMaterial({
        uniforms, transparent: true, depthWrite: false,
        vertexShader: `attribute float end; uniform float time, travel, lean; varying float vFade;
            void main() {
                float fall = mod(position.y - time * 15., 10.);
                vec3 p = vec3(position.x, fall + end * .5, mod(position.z + travel, 34.) - 30. - end * lean);
                vec4 v = viewMatrix * vec4(p, 1.); vFade = smoothstep(1., 4., -v.z) * (1. - end * .8); gl_Position = projectionMatrix * v;
            }`,
        fragmentShader: 'varying float vFade; void main() { gl_FragColor = vec4(.78, .86, .95, vFade * .42); }'
    }));
    mesh.frustumCulled = false; mesh.renderOrder = 7; scene.add(mesh);
    return { mesh, update(time, travel, speed) { uniforms.time.value = time; uniforms.travel.value = travel; uniforms.lean.value = speed * 0.02; } };
}
