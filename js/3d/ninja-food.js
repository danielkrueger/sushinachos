// Comidas, moeda e louça do Sushi Ninja, modeladas por código, e o corte de verdade: cada sólido é dividido por um plano e a face nova mostra o recheio.
// Medida dos modelos: 1 unidade = item.size das regras, com a origem no centro do item. O corte das regras vale até 0,65 dela.
import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as tex from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), { clamp, lerp } = THREE.MathUtils;

// ---- Texturas ----
function riceInside() {
    const rand = tex.random(11);
    return tex.draw(256, 256, c => {
        c.fillStyle = '#d9cfb8'; c.fillRect(0, 0, 256, 256);
        for (let i = 0; i < 420; i++) {
            const x = rand() * 256, y = rand() * 256, a = rand() * Math.PI, l = 13 + rand() * 5;
            for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
                if (Math.abs(x + ox - 128) > 150 || Math.abs(y + oy - 128) > 150) continue;
                c.save(); c.translate(x + ox, y + oy); c.rotate(a);
                c.fillStyle = 'rgba(150,132,100,.5)'; c.beginPath(); c.ellipse(1, 2.5, l, 6.5, 0, 0, 7); c.fill();
                c.fillStyle = ['#fffdf6', '#f8f2e2', '#fff8ea'][i % 3]; c.beginPath(); c.ellipse(0, 0, l, 6, 0, 0, 7); c.fill();
                c.fillStyle = 'rgba(255,255,255,.9)'; c.beginPath(); c.ellipse(-2, -2, l * 0.6, 1.8, 0, 0, 7); c.fill();
                c.restore();
            }
        }
    });
}
// Peixe com veios de gordura; gap e wide controlam quantos e quão largos.
function fish(base, deep, fat, gap, wide, seed) {
    const noise = tex.tileNoise(seed, 3, 4), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    return tex.pixels(256, (u, v) => {
        const n = noise(u, v), wave = Math.abs((((u + v * 0.35 + (n - 0.5) * 0.24) * gap) % 1 + 1) % 1 - 0.5) * 2;
        const vein = clamp((wave - (1 - wide)) / (wide * 0.6), 0, 1);
        return mix(mix(base, deep, clamp(n * 1.5 - 0.35, 0, 1)), fat, vein * (0.65 + n * 0.35));
    });
}
function seaweed() {
    const noise = tex.tileNoise(77, 8, 4);
    return tex.pixels(128, (u, v) => { const n = noise(u, v), k = 0.55 + n * 0.9; return [20 * k, 46 * k, 33 * k]; });
}
function cucumberInside() {
    return tex.draw(64, 64, c => {
        c.fillStyle = '#cfe89a'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#eef6c4';
        for (let i = 0; i < 14; i++) { c.beginPath(); c.ellipse((i * 23) % 64, (i * 37) % 64, 5, 2.4, i, 0, 7); c.fill(); }
    });
}
function chocolate() {
    const noise = tex.tileNoise(5, 6, 3);
    return tex.pixels(64, (u, v) => { const k = 0.8 + noise(u, v) * 0.5; return [104 * k, 54 * k, 26 * k]; });
}
// Porcelana branca com ondas azuis na borda e trincas: o coordenado v vai do centro (0) à borda (1).
function porcelain() {
    const rand = tex.random(21);
    return tex.draw(1024, 256, (c, w, h) => {
        c.fillStyle = '#f7f8fb'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#2355c9'; c.fillRect(0, 10, w, 12); c.fillRect(0, 92, w, 6);
        c.lineWidth = 5; c.strokeStyle = '#2f66dd';
        for (let i = 0; i < 24; i++) for (const r of [28, 18, 8]) { c.beginPath(); c.arc((i + 0.5) * w / 24, 86, r * 1.05, Math.PI, 0); c.stroke(); }
        c.strokeStyle = '#39405a'; c.lineJoin = 'round';
        for (let i = 0; i < 7; i++) {
            let x = (i + rand() * 0.6) * w / 7, y = 0; c.lineWidth = 5; c.beginPath(); c.moveTo(x, y);
            while (y < 90 + (i % 3) * 50) { y += 16 + rand() * 18; x += (rand() - 0.5) * 50; c.lineTo(x, y); if (rand() < 0.35) { c.lineTo(x + (rand() - 0.5) * 60, y + 14); c.moveTo(x, y); } }
            c.stroke();
        }
    });
}

function aura(color, alpha, blending) {
    const map = tex.draw(128, 128, c => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, `rgba(${color},${alpha})`); g.addColorStop(0.5, `rgba(${color},${alpha * 0.72})`); g.addColorStop(1, `rgba(${color},0)`); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }, { repeat: false });
    return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending, fog: false });
}

function createMaterials() {
    const std = o => new THREE.MeshStandardMaterial(o), rice = riceInside(), salmon = fish([255, 118, 52], [246, 86, 30], [255, 226, 196], 5, 0.2, 31), tuna = fish([216, 26, 52], [168, 10, 34], [255, 158, 160], 4, 0.13, 47);
    return {
        rice: std({ color: '#fffaf0', roughness: 0.42, emissive: '#6b6050', emissiveIntensity: 0.28 }),
        riceIn: std({ map: rice, roughness: 0.6, emissive: '#ffffff', emissiveMap: rice, emissiveIntensity: 0.16 }),
        salmon: std({ map: salmon, roughness: 0.24, emissive: '#ff5a1e', emissiveIntensity: 0.14 }),
        tuna: std({ map: tuna, roughness: 0.22, emissive: '#e0102e', emissiveIntensity: 0.16 }),
        nori: std({ map: seaweed(), roughness: 0.46 }),
        leaf: std({ color: '#3fae3a', roughness: 0.5, emissive: '#1f6a1c', emissiveIntensity: 0.3 }),
        wasabi: std({ color: '#9fd24e', roughness: 0.75, emissive: '#4a7a1c', emissiveIntensity: 0.25 }),
        cucumber: std({ color: '#2f8d34', roughness: 0.35 }),
        cucumberIn: std({ map: cucumberInside(), roughness: 0.5, emissive: '#5a7a30', emissiveIntensity: 0.25 }),
        roe: std({ color: '#ff6a12', roughness: 0.08, emissive: '#ff3c00', emissiveIntensity: 0.4 }),
        gold: std({ color: '#ffd04a', roughness: 0.2, metalness: 0.55, emissive: '#ffa010', emissiveIntensity: 0.5 }),
        face: std({ map: tex.coinFace(), roughness: 0.25, metalness: 0.2, emissive: '#ffb020', emissiveIntensity: 0.42 }),
        chocolate: std({ map: chocolate(), roughness: 0.5 }),
        china: std({ color: '#cfd4e2', map: porcelain(), roughness: 0.14, emissive: '#8fa4d8', emissiveIntensity: 0.16, side: THREE.DoubleSide }),
        chinaIn: std({ color: '#dfe5f2', roughness: 0.8 }),
        glass: std({ color: '#d6f3ff', roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.36, envMapIntensity: 2.4, emissive: '#5ab8e8', emissiveIntensity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
        glassIn: std({ color: '#effcff', roughness: 0.15, emissive: '#9adcf5', emissiveIntensity: 0.5, side: THREE.DoubleSide }),
        water: std({ color: '#49b6e6', roughness: 0.05, transparent: true, opacity: 0.6, emissive: '#1f7fc0', emissiveIntensity: 0.35 }),
        shade: aura('10,8,34', 0.62, THREE.NormalBlending), shine: aura('255,178,40', 0.26, THREE.AdditiveBlending),
        rim: new THREE.MeshBasicMaterial({ color: '#2a0410', side: THREE.DoubleSide, fog: false }),
        danger: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.012, 0.01), side: THREE.DoubleSide, fog: false })
    };
}

// ---- Formas ----
// Almofada: caixa de cantos redondos com malha densa para poder ser dobrada depois. bend(p) desloca cada vértice.
function pillow(x, y, z, r, [nx, ny, nz], bend, uvScale = 1) {
    let g = new THREE.BoxGeometry(2, 2, 2, nx, ny, nz); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g);
    const p = g.attributes.position, half = V(x, y, z), at = V(0, 0, 0), core = V(0, 0, 0), limit = V(x - r, y - r, z - r).max(V(0, 0, 0)), uv = new Float32Array(p.count * 2);
    const crowd = t => Math.sin(t * Math.PI / 2);
    for (let i = 0; i < p.count; i++) {
        at.set(crowd(p.getX(i)), crowd(p.getY(i)), crowd(p.getZ(i))).multiply(half); core.copy(at).clamp(limit.clone().negate(), limit);
        at.sub(core).normalize().multiplyScalar(r).add(core); uv[i * 2] = at.x * uvScale + 0.5; uv[i * 2 + 1] = at.z * uvScale + at.y * uvScale * 0.6 + 0.5;
        bend?.(at); p.setXYZ(i, at.x, at.y, at.z);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
const place = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1)));

const SHAPES = {
    // Nigiri: bolinho de arroz grão a grão, fatia de salmão por cima e cinta de alga.
    sushi(M, fine) {
        const bend = p => { p.y += 0.07 - 0.42 * p.x * p.x - 0.55 * p.z * p.z + Math.sin(p.x * 9) * 0.008; };
        return {
            tilt: 0.62,
            solids: [
                [pillow(0.058, 0.262, 0.262, 0.05, [3, 14, 14], p => { p.y += 0.0 - 0.3 * p.z * p.z; }, 2), 'nori', 'nori', 0],
                [pillow(0.47, 0.17, 0.215, 0.165, [16, 8, 10], p => { p.y -= 0.1; }), 'rice', 'riceIn', 1],
                [pillow(0.56, 0.072, 0.265, 0.07, [26, 4, 12], p => { bend(p); p.y += 0.11; }, 1.1), 'salmon', 'salmon', 2]
            ],
            bits: [grains(M, fine, 165, 5, (u, v) => {
                const a = u * Math.PI * 2, c = lerp(-1, 0.55, v), s = Math.sqrt(1 - c * c), e = n => Math.sign(n) * Math.pow(Math.abs(n), 0.62);
                return V(e(Math.cos(a) * s) * 0.475, -0.1 + e(c) * 0.168, e(Math.sin(a) * s) * 0.222);
            })]
        };
    },
    // Sashimi: três fatias grossas de atum deitadas em leque sobre uma folha de shissô, sem arroz.
    sashimi() {
        const slice = k => place(pillow(0.085, 0.33, 0.25, 0.05, [4, 12, 10], p => { p.x += p.y * 0.42 + Math.sin(p.z * 5) * 0.015; }, 1.3), (k - 1) * 0.235 - 0.02, 0.06, (k - 1) * -0.03, 0, (k - 1) * -0.12, 0);
        const rim = []; for (let i = 0; i < 44; i++) { const a = i / 44 * Math.PI * 2, r = (i % 2 ? 0.56 : 0.5) * (1 - 0.14 * Math.cos(a * 2 + Math.PI)); rim.push(new THREE.Vector2(Math.cos(a) * r * 1.04, Math.sin(a) * r * 0.86)); }
        const leaf = new THREE.ExtrudeGeometry(new THREE.Shape(rim), { depth: 0.03, bevelEnabled: false }).rotateX(-Math.PI / 2), p = leaf.attributes.position;
        for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - 0.3 + 0.28 * (p.getX(i) ** 2 + p.getZ(i) ** 2));
        leaf.computeVertexNormals();
        return {
            tilt: 0.72,
            solids: [[leaf, 'leaf', 'leaf', 0], ...[0, 1, 2].map(k => [slice(k), 'tuna', 'tuna', 1 + k]), [place(pillow(0.095, 0.075, 0.095, 0.07, [6, 5, 6], q => { q.x += Math.sin(q.z * 40) * 0.006; }), 0.36, -0.17, 0.27), 'wasabi', 'wasabi', 4]],
            bits: []
        };
    },
    // Temaki: cone de alga aberto em cima, com arroz, salmão, pepino e ovas.
    temaki(M, fine) {
        const cone = (top, bottom, y1, y2, seg = 30) => place(new THREE.CylinderGeometry(top, bottom, y2 - y1, seg, 6), 0, (y1 + y2) / 2);
        const wrap = cone(0.36, 0.025, -0.6, 0.22), p = wrap.attributes.position;
        for (let i = 0; i < p.count; i++) { const a = (Math.atan2(p.getZ(i), p.getX(i)) / Math.PI + 1) / 2, k = 1 + a * 0.1; p.setXYZ(i, p.getX(i) * k, p.getY(i) + (p.getY(i) > 0.1 ? Math.sin(a * 9) * 0.03 + a * 0.07 : 0), p.getZ(i) * k); }
        wrap.computeVertexNormals();
        const stick = (r, x, z, lean, high) => place(new THREE.CapsuleGeometry(r, 0.72, 5, 12), x, high, z, 0, 0, lean);
        return {
            tilt: 0.34,
            solids: [
                [wrap, 'nori', 'nori', 0], [cone(0.325, 0.01, -0.54, 0.215), 'rice', 'riceIn', 1],
                [place(pillow(0.295, 0.15, 0.295, 0.145, [10, 7, 10]), 0, 0.24, 0), 'rice', 'riceIn', 1],
                [place(pillow(0.1, 0.4, 0.085, 0.05, [5, 12, 5], null, 1.4), -0.09, 0.2, 0.06, 0, 0.3, 0.16), 'salmon', 'salmon', 3],
                [stick(0.065, 0.12, -0.02, -0.22, 0.2), 'cucumber', 'cucumberIn', 2], [stick(0.06, 0.05, -0.14, -0.05, 0.22), 'cucumber', 'cucumberIn', 2]
            ],
            bits: [
                grains(M, fine, 95, 9, (u, v) => { const a = u * Math.PI * 2, c = lerp(0.02, 0.98, v), s = Math.sqrt(1 - c * c); return V(Math.cos(a) * s * 0.33, 0.24 + c * 0.155, Math.sin(a) * s * 0.33); }),
                { geometry: new THREE.SphereGeometry(0.062, fine ? 14 : 9, fine ? 10 : 7), material: M.roe, matrices: [[0.05, 0.43, 0.2], [0.16, 0.42, 0.15], [0.23, 0.36, 0.05], [-0.02, 0.38, 0.27], [0.11, 0.35, 0.26], [0.22, 0.33, 0.18], [-0.24, 0.37, 0.1], [0.14, 0.47, 0.07]].map(q => new THREE.Matrix4().makeTranslation(...q)) }
            ]
        };
    },
    // SN Coin: por fora ouro, por dentro chocolate.
    special() {
        const ridges = []; for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; ridges.push(place(new THREE.BoxGeometry(0.03, 0.05, 0.12), Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0, 0, 0, a)); }
        const disc = s => place(new THREE.CircleGeometry(0.44, 36), 0, 0, s * 0.058, 0, s > 0 ? 0 : Math.PI, 0);
        return {
            tilt: 0.1, flip: true,
            solids: [[new THREE.CylinderGeometry(0.49, 0.49, 0.11, 40).rotateX(Math.PI / 2), 'gold', 'chocolate', 0], [new THREE.TorusGeometry(0.465, 0.05, 10, 44), 'gold', 'gold', 0], [mergeGeometries(ridges), 'gold', null, 0], [disc(1), 'face', null, 0], [disc(-1), 'face', null, 0]],
            bits: []
        };
    },
    plate() {
        const line = [[0, -0.045], [0.24, -0.05], [0.25, -0.085], [0.29, -0.085], [0.31, -0.045], [0.46, 0.03], [0.545, 0.085], [0.55, 0.105], [0.53, 0.11], [0.43, 0.06], [0.33, 0.005], [0, -0.008]];
        const g = new THREE.LatheGeometry(line.map(([r, y]) => new THREE.Vector2(r, y)), 56), p = g.attributes.position, uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) uv.setY(i, Math.hypot(p.getX(i), p.getZ(i)) / 0.55);
        return { tilt: 1.02, dish: true, solids: [[g, 'china', 'chinaIn', 0]], bits: [] };
    },
    glass() {
        const line = [[0, -0.46], [0.25, -0.46], [0.27, -0.42], [0.345, 0.43], [0.34, 0.455], [0.315, 0.455], [0.305, 0.43], [0.235, -0.34], [0, -0.35]].map(([r, y]) => new THREE.Vector2(r, y));
        const ring = (r, y, t) => place(new THREE.TorusGeometry(r, t, 8, 40), 0, y, 0, Math.PI / 2);
        return { tilt: 0.42, dish: true, solids: [[new THREE.CylinderGeometry(0.28, 0.232, 0.52, 32).translate(0, -0.075, 0), 'water', null, 0], [new THREE.LatheGeometry(line, 40), 'glass', 'glassIn', 0], [ring(0.329, 0.455, 0.02), 'glassIn', null, 0], [ring(0.255, -0.44, 0.024), 'glassIn', null, 0]], bits: [] };
    }
};

// Grãos sobre uma superfície: at(u, v) dá o ponto, e cada grão deita em um rumo sorteado.
function grains(M, fine, count, seed, at) {
    const rand = tex.random(seed), matrices = [], q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < count; i++) matrices.push(new THREE.Matrix4().compose(at((i * 0.618034) % 1, (i + 0.5) / count), q.setFromEuler(e.set(rand() * 6.3, rand() * 6.3, rand() * 6.3)), V(1, 1, 1).multiplyScalar(0.85 + rand() * 0.35)));
    return { geometry: grain(fine), material: M.rice, matrices };
}
export const grain = fine => new THREE.SphereGeometry(1, fine ? 8 : 6, fine ? 6 : 4).scale(0.056, 0.026, 0.026);

// Estrela de pontas em volta da louça: o perigo aparece pela forma, não só pela cor.
function spikes(inner, low, high) {
    const shape = new THREE.Shape(), n = 14, at = (r, a) => [Math.cos(a) * r, Math.sin(a) * r];
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, w = Math.PI / n; shape[i ? 'lineTo' : 'moveTo'](...at(low, a - w)); shape.lineTo(...at(high, a)); }
    shape.closePath(); const hole = new THREE.Path(); hole.absarc(0, 0, inner, 0, Math.PI * 2, true); shape.holes.push(hole);
    return new THREE.ShapeGeometry(shape, 40);
}

// ---- Corte ----
// Sólido pronto para cortar: triângulos soltos, com o material de fora e o de dentro. Sem material de dentro, a peça é só casca.
function toSolid([geometry, material, inside, layer], M) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    return { p: g.attributes.position.array, n: g.attributes.normal.array, t: g.attributes.uv.array, material: M[material], inside: inside && M[inside], layer };
}

// Divide uma lista de sólidos pelo plano que passa em `offset` ao longo de `normal`. Devolve [lado de lá, lado de cá].
export function splitSolids(solids, normal, offset = 0) {
    const sides = [[], []], u = Math.abs(normal.z) < 0.9 ? V(0, 0, 1).cross(normal).normalize() : V(1, 0, 0).cross(normal).normalize(), v = normal.clone().cross(u);
    for (const s of solids) {
        const out = [0, 1].map(() => ({ p: [], n: [], t: [] })), edges = [], count = s.p.length / 3, d = new Float32Array(count);
        for (let i = 0; i < count; i++) { const k = s.p[i * 3] * normal.x + s.p[i * 3 + 1] * normal.y + s.p[i * 3 + 2] * normal.z - offset; d[i] = Math.abs(k) < 1e-6 ? 1e-6 : k; }
        const copy = (to, i) => { for (let k = 0; k < 3; k++) { to.p.push(s.p[i * 3 + k]); to.n.push(s.n[i * 3 + k]); } to.t.push(s.t[i * 2], s.t[i * 2 + 1]); };
        // Ponto em que a aresta a-b cruza o plano; calculado sempre no mesmo sentido, para os vizinhos casarem.
        const cross = (a, b) => {
            if (d[a] < d[b]) [a, b] = [b, a];
            const k = d[a] / (d[a] - d[b]), mid = (list, size) => Array.from({ length: size }, (_, c) => list[a * size + c] + (list[b * size + c] - list[a * size + c]) * k);
            return { p: mid(s.p, 3), n: mid(s.n, 3), t: mid(s.t, 2) };
        };
        const put = (to, q) => { to.p.push(...q.p); to.n.push(...q.n); to.t.push(...q.t); };
        for (let i = 0; i < count; i += 3) {
            const up = [d[i] > 0, d[i + 1] > 0, d[i + 2] > 0], ups = up[0] + up[1] + up[2];
            if (ups === 3 || ups === 0) { const to = out[ups ? 0 : 1]; copy(to, i); copy(to, i + 1); copy(to, i + 2); continue; }
            const lone = up.indexOf(ups === 1), a = i + lone, b = i + (lone + 1) % 3, c = i + (lone + 2) % 3, ab = cross(a, b), ac = cross(a, c), near = out[ups === 1 ? 0 : 1], far = out[ups === 1 ? 1 : 0];
            copy(near, a); put(near, ab); put(near, ac);
            put(far, ab); copy(far, b); copy(far, c); put(far, ab); copy(far, c); put(far, ac);
            const [from, to] = ups === 1 ? [ab, ac] : [ac, ab]; if (key(from.p) !== key(to.p)) edges.push({ from: from.p, to: to.p });
        }
        out.forEach((o, side) => { if (o.p.length) sides[side].push({ ...s, ...o }); });
        if (!s.inside || !edges.length) continue;
        for (const { points: loop, flat, faces } of caps(chain(edges), u, v)) {
            for (const side of [0, 1]) {
                // A face nova olha para fora da metade; camadas de dentro ficam um fio à frente das de fora.
                const way = side ? 1 : -1, lift = way * 0.0025 * s.layer, cap = { p: [], n: [], t: [], material: s.inside, inside: null, layer: s.layer };
                for (const f of faces) {
                    const [a, b, c] = f.map(i => flat[i]), ccw = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
                    for (const i of ccw === (way > 0) ? f : [f[0], f[2], f[1]]) { const q = loop[i]; cap.p.push(q[0] + normal.x * lift, q[1] + normal.y * lift, q[2] + normal.z * lift); cap.n.push(normal.x * way, normal.y * way, normal.z * way); cap.t.push(flat[i].x * 1.1 + 0.5, flat[i].y * 1.1 + 0.5); }
                }
                sides[side].push(cap);
            }
        }
    }
    return sides;
}
const key = p => `${Math.round(p[0] * 2e4)},${Math.round(p[1] * 2e4)},${Math.round(p[2] * 2e4)}`;
// Liga as arestas do corte em voltas. Uma volta que não fecha (casca aberta) é fechada em linha reta.
function chain(edges) {
    const next = new Map(), ends = new Set(), loops = []; let left = edges.length;
    for (const e of edges) { const k = key(e.from); if (!next.has(k)) next.set(k, []); next.get(k).push(e); ends.add(key(e.to)); }
    while (left) {
        const open = [...next].filter(([, list]) => list.length), [start] = open.find(([k]) => !ends.has(k)) || open[0], loop = [];
        for (let k = start, e; (e = next.get(k)?.pop()); left--) { loop.push(e.from); k = key(e.to); if (k === start) { left--; break; } if (!next.get(k)?.length) loop.push(e.to); }
        if (loop.length > 2) loops.push(loop);
    }
    return loops;
}
// Separa contornos e furos: o furo roda ao contrário do contorno que o contém.
function caps(loops, u, v) {
    const all = loops.map(points => { const flat = points.map(q => new THREE.Vector2(q[0] * u.x + q[1] * u.y + q[2] * u.z, q[0] * v.x + q[1] * v.y + q[2] * v.z)); return { points, flat, area: THREE.ShapeUtils.area(flat), holes: [] }; }).filter(l => Math.abs(l.area) > 1e-6).sort((a, b) => Math.abs(a.area) - Math.abs(b.area));
    const way = Math.sign(all.at(-1)?.area), outer = all.filter(l => l.area * way > 0);
    const holds = (flat, p) => { let inside = false; for (let i = 0, j = flat.length - 1; i < flat.length; j = i++) { const a = flat[i], b = flat[j]; if (a.y > p.y !== b.y > p.y && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside; } return inside; };
    for (const hole of all) if (hole.area * way < 0) outer.find(o => Math.abs(o.area) > Math.abs(hole.area) && holds(o.flat, hole.flat[0]))?.holes.push(hole);
    return outer.map(o => ({ points: [o, ...o.holes].flatMap(l => l.points), flat: [o, ...o.holes].flatMap(l => l.flat), faces: THREE.ShapeUtils.triangulateShape(o.flat, o.holes.map(h => h.flat)) }));
}

// Junta sólidos já cortados num grupo, uma malha por material.
export function buildPiece(solids, bits = []) {
    const group = new THREE.Group(), sets = new Map();
    for (const s of solids) { if (!sets.has(s.material)) sets.set(s.material, []); sets.get(s.material).push(s); }
    for (const [material, list] of sets) {
        const g = new THREE.BufferGeometry(), join = (name, size) => { const a = new Float32Array(list.reduce((n, s) => n + s[name].length, 0)); let at = 0; for (const s of list) { a.set(s[name], at); at += s[name].length; } return new THREE.BufferAttribute(a, size); };
        g.setAttribute('position', join('p', 3)); g.setAttribute('normal', join('n', 3)); g.setAttribute('uv', join('t', 2));
        const m = new THREE.Mesh(g, material); m.userData.own = true; group.add(m);
    }
    for (const b of bits) if (b.matrices.length) {
        const m = new THREE.InstancedMesh(b.geometry, b.material, b.matrices.length); b.matrices.forEach((q, i) => m.setMatrixAt(i, q)); group.add(m);
    }
    for (const m of group.children) m.frustumCulled = false;
    return group;
}
export function disposePiece(group) { for (const m of group.children) if (m.isInstancedMesh) m.dispose(); else if (m.userData.own) m.geometry.dispose(); }

// Modelos prontos: take/give emprestam cópias; cut e shatter devolvem os pedaços.
export function createFood(fine) {
    const M = createMaterials(), ring = spikes(0.585, 0.625, 0.775), rim = spikes(0.55, 0.66, 0.85), shade = new THREE.PlaneGeometry(2, 2), models = {};
    for (const [id, make] of Object.entries(SHAPES)) {
        const shape = make(M, fine); models[id] = { ...shape, id, solids: shape.solids.map(s => toSolid(s, M)), free: [] };
    }
    const axis = V(0, 0, 0);
    return {
        materials: M, models, shade,
        take(id) {
            const model = models[id], spare = model.free.pop(); if (spare) return spare;
            const group = new THREE.Group(), body = buildPiece(model.solids, model.bits); group.add(body);
            if (model.dish) { const r = new THREE.Mesh(ring, M.danger); r.add(new THREE.Mesh(rim, M.rim)); r.children[0].position.z = -0.02; r.traverse(m => { m.frustumCulled = false; }); group.add(r); group.userData.ring = r; }
            // Fundo escuro e macio atrás do item, para ele se destacar das flores e do portal; na moeda, um brilho.
            const back = new THREE.Mesh(shade, model.flip ? M.shine : M.shade); back.position.z = -0.9; back.renderOrder = -1; back.frustumCulled = false; group.add(back);
            group.userData.body = body; return group;
        },
        give(id, group) { group.removeFromParent(); models[id].free.push(group); },
        // normal: direção do corte nas medidas do modelo.
        cut(id, normal) {
            const model = models[id], sides = splitSolids(model.solids, normal);
            return sides.map((solids, side) => buildPiece(solids, model.bits.map(b => ({ ...b, matrices: b.matrices.filter(m => (axis.setFromMatrixPosition(m).dot(normal) > 0) === (side === 0)) }))));
        },
        // Louça: três ou quatro trincas que se cruzam perto do centro. Devolve [{ group, centre }].
        shatter(id, normal, rand = Math.random) {
            let parts = [models[id].solids.filter(s => s.material !== M.water)];
            const face = id === 'plate' ? V(0, 1, 0) : V(0, 0, 1);
            for (let k = 0; k < (fine ? 4 : 3); k++) { const n = k ? normal.clone().applyAxisAngle(face, k * 0.8 + rand() * 0.4).addScaledVector(face, id === 'glass' ? rand() - 0.5 : 0).normalize() : normal; parts = parts.flatMap(p => splitSolids(p, n, (rand() - 0.5) * 0.14)).filter(p => p.length); }
            return parts.map(solids => { const centre = V(0, 0, 0); let n = 0; for (const s of solids) for (let i = 0; i < s.p.length; i += 3) { centre.x += s.p[i]; centre.y += s.p[i + 1]; centre.z += s.p[i + 2]; n++; } return { group: buildPiece(solids), centre: centre.divideScalar(n) }; });
        }
    };
}
