// Calçadão do skate, visto de lado: pisos com trechos faltando, obstáculos, rampa e a praia atrás. As texturas, árvores e luzes vêm de shore.js.
// O caminho corre para -Z em x = 0, com a câmera do lado +X e o mar do lado -X. 40 unidades das regras (js/skate-rules.js) são 1 metro aqui.
import * as THREE from 'three';
import { Batch, CHUNK, floor, palm, almond, bush, gullPost, lantern, papelPicado, parasol, signPlane } from './shore.js';
import { random } from './textures.js';

export const UNIT = 1 / 40, TOP = 1.2, PIT = TOP - 72 * UNIT; // altura do piso e da areia embaixo dele
const HALF = 1.25; // meia largura do calçadão

const cream = '#f6ead2', dark = '#2b1a1c', yellow = '#ffc21a', orange = '#f2702c';

// ---- Pisos: cada módulo tem 1 m e é esticado de leve para fechar a medida do trecho ----
function paving(b) {
    b.add('walk', new THREE.PlaneGeometry(HALF * 2, 1).rotateX(-Math.PI / 2), '#ffffff', 0, 0, -0.5);
    b.round('matte', cream, 0.2, 0.2, 1, 0.04, HALF, -0.08, -0.5); b.box('matte', cream, 0.16, 0.14, 1, -HALF, -0.05, -0.5);
    b.box('wall', '#c98d63', 0.3, 1.7, 1, HALF - 0.2, -0.98, -0.5);
    // Muro de pedra encaixada.
    const tones = ['#c99a70', '#bf8d64', '#cfa27a'];
    for (let row = 0; row < 3; row++) for (const [z, w] of row % 2 ? [[0.16, 0.3], [0.55, 0.42], [0.88, 0.2]] : [[0.3, 0.56], [0.79, 0.38]]) b.round('matte', tones[(row + Math.round(z * 10)) % 3], 0.1, 0.48, w, 0.04, HALF - 0.03, -0.43 - row * 0.52, -z);
}
function planks(b) {
    const tones = ['#a9683f', '#96572f', '#b9784a', '#8b5230'];
    for (let k = 0; k < 4; k++) b.round('matte', tones[k], HALF * 2 + 0.1, 0.1, 0.225, 0.02, 0, -0.05, -0.125 - k * 0.25);
    b.box('matte', '#6b3d26', 0.14, 0.26, 1, HALF - 0.06, -0.23, -0.5); b.box('matte', '#3a2118', HALF * 2 - 0.3, 0.1, 1, 0, -0.16, -0.5);
}
function posts(b) { // pés do deck, a cada dois módulos
    for (const x of [-HALF + 0.15, HALF - 0.12]) b.add('matte', new THREE.CylinderGeometry(0.1, 0.13, 1.7, 10), '#7b4a30', x, -1.05, 0);
    b.box('matte', '#5c3423', 0.08, 0.1, 1.9, HALF - 0.1, -1.05, 0, 0.72);
}
function roughwork(b) { // contrapiso da obra, com a forma de madeira e os ferros à mostra
    b.box('wall', '#cfc6ba', HALF * 2, 0.22, 1, 0, -0.11, -0.5); b.box('wall', '#a89a8c', 0.3, 1.6, 1, HALF - 0.25, -1, -0.5);
    b.box('matte', '#d8a860', 0.06, 0.34, 1, HALF + 0.02, -0.2, -0.5); b.box('matte', '#b98442', 0.07, 0.34, 0.05, HALF + 0.04, -0.2, -0.02);
    for (const y of [-0.75, -1.2]) b.box('matte', '#9a5a3c', 0.04, 0.04, 1, HALF - 0.07, y, -0.5);
    for (const z of [-0.25, -0.75]) b.box('matte', '#9a5a3c', 0.04, 1.2, 0.04, HALF - 0.06, -1, z);
}
// Borda de um vão: faixa zebrada no piso e na frente, e balizas acesas atrás, para aparecer de longe.
// s: 1 no fim de um trecho, -1 no começo do seguinte.
function edge(b, s) {
    for (let k = 0; k < 10; k++) b.box('hazard', k % 2 ? '#1a1014' : yellow, HALF * 0.2, 0.02, 0.32, -HALF + (k + 0.5) * HALF * 0.2, 0.012, s * 0.17);
    for (let k = 0; k < 4; k++) b.box('hazard', k % 2 ? '#1a1014' : yellow, 0.03, 0.34, 0.085, HALF + 0.115, -0.16, s * (0.045 + k * 0.085));
    b.box('matte', '#4a2a1c', HALF * 2, 1.7, 0.05, 0, -0.95, s * 0.03);
    b.box('matte', dark, 0.26, 0.06, 0.26, -HALF + 0.2, 0.03, s * 0.2);
    for (let k = 0; k < 4; k++) b.add('hazard', new THREE.CylinderGeometry(0.085, 0.085, 0.2, 12), k % 2 ? '#1a1014' : '#ffd028', -HALF + 0.2, 0.16 + k * 0.2, s * 0.2);
    b.add('hazard', new THREE.SphereGeometry(0.16, 14, 10), '#fff07a', -HALF + 0.2, 0.98, s * 0.2);
}
// Placa de vão largo: duas setas para cima pedem o salto duplo.
function doubleSign(b) {
    b.add('matte', new THREE.CylinderGeometry(0.045, 0.045, 1.9, 8), '#e9e4d8', -HALF - 0.1, 0.95, 0);
    b.round('matte', dark, 0.05, 1.12, 1.12, 0.02, -HALF - 0.08, 2.3, 0, Math.PI / 4); b.round('hazard', yellow, 0.05, 1.02, 1.02, 0.02, -HALF - 0.06, 2.3, 0, Math.PI / 4);
    for (const y of [2.05, 2.4]) for (const s of [-1, 1]) b.box('hazard', '#1a1014', 0.02, 0.13, 0.42, -HALF - 0.02, y, s * 0.13, s * 0.75);
}

// ---- Obstáculos: cabem na caixa de colisão das regras (SkateRules.SIZES) ----
function rock(b) {
    for (const [x, y, z, r, color] of [[0.1, 0.36, 0, 0.56, '#a58d78'], [-0.55, 0.26, 0.05, 0.44, '#8b7768'], [0.72, 0.24, 0.06, 0.4, '#94806f'], [0.5, 0.14, -0.3, 0.24, '#b7a08a'], [0.55, 0.13, 0.36, 0.22, '#7d6a5d']]) {
        const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) { const n = 0.9 + 0.16 * Math.sin(p.getX(i) * 9 + p.getY(i) * 7 + z * 20) * Math.sin(p.getZ(i) * 8 + r * 30); p.setXYZ(i, p.getX(i) * n, Math.max(-y, p.getY(i) * n), p.getZ(i) * n * 0.95); }
        g.computeVertexNormals(); b.add('matte', g, color, x, y, z);
    }
}
function bench(b) {
    for (const y of [0.44, 0.62, 0.72]) b.round('matte', y < 0.5 ? '#c8432f' : '#e0553a', y < 0.5 ? 0.62 : 0.07, y < 0.5 ? 0.09 : 0.1, 1.12, 0.03, y < 0.5 ? 0.15 : -0.16, y, 0);
    for (const z of [-0.42, 0.42]) { b.round('matte', '#3b2b33', 0.56, 0.08, 0.08, 0.02, 0.13, 0.36, z); for (const x of [-0.12, 0.38]) b.box('matte', '#3b2b33', 0.08, 0.4, 0.08, x, 0.2, z); b.box('matte', '#3b2b33', 0.06, 0.4, 0.07, -0.19, 0.56, z); }
}
function barrier(b) { // cavalete de obra em A
    for (const x of [-0.6, 0.6]) for (const s of [-1, 1]) b.box('matte', '#fff2d4', 0.08, 1.0, 0.09, x, 0.46, s * 0.17, s * -0.34);
    for (const s of [-1, 1]) for (const [y, dz] of [[0.36, 0.25], [0.72, 0.13]]) for (let k = 0; k < 7; k++) b.box('hazard', k % 2 ? '#fff2d4' : '#e2412c', 0.215, 0.2, 0.045, -0.645 + k * 0.215, y, s * dz, s * -0.34);
    for (const s of [-1, 1]) b.box('hazard', s > 0 ? '#e2412c' : yellow, 0.03, 0.26, 0.26, 0.68, 0.4 + s * 0.13, 0);
    b.add('glow', new THREE.SphereGeometry(0.1, 12, 10), '#ff9a2a', 0.6, 0.94, 0);
}
function cone(b, x, z, size = 1) {
    b.round('matte', '#d9501f', 0.42 * size, 0.05, 0.42 * size, 0.02, x, 0.03, z); b.add('matte', new THREE.CylinderGeometry(0.035 * size, 0.16 * size, 0.68 * size, 16), orange, x, 0.37 * size, z);
    for (const [y, r] of [[0.3, 0.13], [0.5, 0.089]]) b.add('matte', new THREE.CylinderGeometry((r - 0.016) * size, (r + 0.004) * size, 0.1 * size, 16), '#fffaf0', x, y * size + 0.02, z);
}
function works(b) { // pilha de blocos do piso com cone
    const tones = ['#c96a45', '#d98a5f', '#b85a3a'];
    for (let row = 0; row < 4; row++) for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) b.round('matte', tones[(row + i + k) % 3], 0.42, 0.17, 0.44, 0.02, -0.5 + i * 0.45, 0.13 + row * 0.18, -0.24 + k * 0.47 + (row % 2) * 0.03);
    for (const z of [-0.3, 0.3]) b.box('matte', '#a07a4c', 1.4, 0.05, 0.1, -0.05, 0.025, z);
    b.round('matte', '#f4efe4', 0.7, 0.1, 0.5, 0.04, -0.2, 0.84, 0); cone(b, 0.78, 0.24, 0.95);
}
// ---- Suspensos: deixam 1,4 m livres (SkateRules.SIZES) e são altos demais para saltar ----
function scaffold(b) { // andaime da obra, com a placa que manda abaixar
    for (const x of [-1.1, 1.1]) for (const z of [-0.62, 0.62]) { b.add('matte', new THREE.CylinderGeometry(0.04, 0.04, 4.9, 8), '#8f9aa6', x, 2.45, z); b.box('matte', dark, 0.2, 0.04, 0.2, x, 0.02, z); }
    for (const y of [1.5, 3.3]) {
        for (let k = 0; k < 4; k++) b.round('matte', k % 2 ? '#c98d52' : '#b87a42', 0.56, 0.1, 1.5, 0.02, -0.87 + k * 0.58, y + 0.06, 0);
        for (let k = 0; k < 8; k++) b.box('hazard', k % 2 ? '#1a1014' : yellow, 0.04, 0.17, 0.19, 1.16, y, -0.665 + k * 0.19);
    }
    for (const s of [-1, 1]) { b.box('matte', '#8f9aa6', 0.03, 2.1, 0.04, -1.1, 2.4, 0, s * 0.62); b.box('matte', '#8f9aa6', 0.03, 0.05, 1.24, s * 1.1, 4.2, 0); b.box('matte', '#8f9aa6', 0.03, 0.05, 1.24, s * 1.1, 4.8, 0); }
    b.round('matte', dark, 0.05, 1.14, 1.14, 0.02, 1.16, 2.42, 0); b.round('hazard', yellow, 0.05, 1.04, 1.04, 0.02, 1.18, 2.42, 0);
    b.box('hazard', '#1a1014', 0.02, 0.52, 0.15, 1.22, 2.58, 0); for (const s of [-1, 1]) b.box('hazard', '#1a1014', 0.02, 0.15, 0.5, 1.22, 2.22, s * 0.15, s * -0.78);
    for (let k = 0; k < 3; k++) b.round('matte', ['#c96a45', '#d98a5f', '#b85a3a'][k], 0.5, 0.18, 0.4, 0.02, 0.5, 3.5, -0.4 + k * 0.42);
}
function flags(b) { // varais de bandeirinhas baixos, um sobre o outro
    const colors = ['#e0377a', '#ffb52e', '#1fa39a', '#f2552c', '#7b4fc0', '#58a83e'];
    for (const x of [-1, 1]) for (const z of [-0.62, 0.62]) for (let k = 0; k < 8; k++) b.add('matte', new THREE.CylinderGeometry(0.05, 0.05, 0.6, 10), k % 2 ? '#fff2d4' : '#d93a24', x, 0.3 + k * 0.6, z);
    for (let row = 0; row < 5; row++) for (const x of [-0.35, 0.45]) {
        const y = 2 + row * 0.66;
        for (const z of [-0.62, 0.62]) b.box('matte', '#7b4a30', 2, 0.05, 0.05, 0, y, z);
        b.box('matte', '#4a3530', 0.02, 0.03, 1.24, x, y, 0);
        for (let k = 0; k < 3; k++) {
            const flag = new THREE.Shape(), w = 0.19, h = 0.44; flag.moveTo(-w, 0); flag.lineTo(w, 0); flag.lineTo(w, -h);
            for (let i = 0; i < 4; i++) { flag.lineTo(w - (i + 0.5) * w / 2, -h - 0.14); flag.lineTo(w - (i + 1) * w / 2, -h); }
            for (const [u, v, r] of [[0, -0.2, 0.065], [-0.1, -0.34, 0.03], [0.1, -0.34, 0.03]]) { const hole = new THREE.Path(); hole.absarc(u, v, r, 0, Math.PI * 2, true); flag.holes.push(hole); }
            b.add('matte', new THREE.ShapeGeometry(flag, 3), colors[(row * 2 + k + (x > 0 ? 1 : 0)) % 6], x, y, -0.4 + k * 0.4, 0, Math.PI / 2, 0);
        }
    }
}
function lanterns(b) { // cordões de lanternas acesas, para a noite
    for (const x of [-1, 1]) for (const z of [-0.66, 0.66]) { b.add('matte', new THREE.CylinderGeometry(0.055, 0.065, 4.9, 10), '#c8322a', x, 2.45, z); b.round('matte', '#2a1b1a', 0.2, 0.08, 0.2, 0.02, x, 0.04, z); }
    for (const z of [-0.66, 0.66]) b.round('matte', '#c8322a', 2.5, 0.12, 0.12, 0.02, 0, 4.85, z);
    for (let row = 0; row < 4; row++) for (const x of [-0.4, 0.75]) {
        const y = 2.1 + row * 0.82;
        b.box('matte', '#2a1b1a', 0.03, 0.03, 1.34, x, y, 0); for (const z of [-0.66, 0.66]) b.box('matte', '#8f2019', 2, 0.05, 0.05, 0, y, z);
        for (let k = 0; k < 3; k++) { // cor viva, sem depender da luz do clima
            const z = -0.42 + k * 0.42, color = ['#f2331c', '#ffb52e', '#ff6a1e'][(row + k) % 3]; b.add('hazard', new THREE.SphereGeometry(0.2, 14, 10), color, x, y - 0.38, z, 0, 0, 0, 1, 1.25, 1);
            b.add('hazard', new THREE.CylinderGeometry(0.203, 0.203, 0.05, 14), '#ffe9a8', x, y - 0.38, z); for (const s of [-1, 1]) b.add('matte', new THREE.CylinderGeometry(0.1, 0.1, 0.05, 12), '#2a1b1a', x, y - 0.38 + s * 0.25, z);
        }
    }
}
// ---- O que só aparece nas outras fases ----
function gull(b) { // corpo virado para quem vem; as asas batem à parte
    b.add('matte', new THREE.SphereGeometry(0.5, 16, 12), '#ffffff', 0, 0, 0, 0.12, 0, 0, 0.34, 0.36, 0.95);
    b.add('matte', new THREE.SphereGeometry(0.15, 14, 10), '#ffffff', 0, 0.12, 0.44); b.add('hazard', new THREE.ConeGeometry(0.055, 0.24, 8), '#ff9a1e', 0, 0.09, 0.66, Math.PI / 2 + 0.15);
    for (const s of [-1, 1]) { b.add('hazard', new THREE.SphereGeometry(0.03, 8, 6), '#1a1014', s * 0.125, 0.16, 0.5); b.add('matte', new THREE.ConeGeometry(0.03, 0.24, 6), '#ff9a1e', s * 0.07, -0.16, -0.3, -1.8); }
    b.add('matte', new THREE.ConeGeometry(0.17, 0.4, 4), '#dfe3e8', 0, 0.02, -0.56, -Math.PI / 2, 0, 0, 1, 1, 0.35);
}
function wing(b) {
    const shape = new THREE.Shape(); shape.moveTo(0, 0.22); shape.quadraticCurveTo(0.5, 0.3, 1.05, -0.12); shape.quadraticCurveTo(0.5, -0.1, 0, -0.2);
    const tip = new THREE.Shape(); tip.moveTo(0.72, 0.13); tip.quadraticCurveTo(0.9, 0.03, 1.07, -0.13); tip.lineTo(0.74, -0.09);
    for (const [s, color, y] of [[shape, '#eef1f5', 0], [tip, '#3a3f4a', 0.006]]) b.add('matte', new THREE.ExtrudeGeometry(s, { depth: y ? 0.032 : 0.02, bevelEnabled: false, curveSegments: 8 }).rotateX(Math.PI / 2), color, 0.1, 0.08 + y, 0);
}
function fire(b) { // fogueira de luau num braseiro de pedra
    for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; b.add('matte', new THREE.DodecahedronGeometry(0.15), ['#8a7d78', '#a09088', '#766a66'][k % 3], Math.sin(a) * 0.52, 0.1, Math.cos(a) * 0.36); }
    for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + 0.4; b.add('matte', new THREE.CylinderGeometry(0.06, 0.07, 0.72, 8), '#6b3d26', Math.sin(a) * 0.14, 0.3, Math.cos(a) * 0.14, Math.cos(a) * -0.5, 0, Math.sin(a) * 0.5); }
    b.add('hazard', new THREE.SphereGeometry(0.24, 12, 8), '#ff5a14', 0, 0.1, 0, 0, 0, 0, 1.3, 0.5, 1);
}
function flame(b) {
    for (const [x, z, r, h, color] of [[0, 0, 0.25, 0.86, '#ff6a14'], [-0.14, -0.14, 0.14, 0.55, '#ff7a1a'], [0.12, 0.15, 0.14, 0.6, '#ff7a1a'], [0.2, 0.01, 0.15, 0.58, '#ffb52e'], [0.3, 0.01, 0.08, 0.34, '#fff07a']]) {
        const g = new THREE.LatheGeometry([[0, 0], [0.8, 0.1], [1, 0.26], [0.72, 0.52], [0.28, 0.8], [0, 1]].map(([u, v]) => new THREE.Vector2(u * r, v * h)), 10); b.add('hazard', g, color, x, 0, z);
    }
}
function fallen(b) { // guarda-sol arrancado pelo vento, rolando de lado: o eixo é a haste
    for (let k = 0; k < 8; k++) for (const s of [1, -1]) b.add('matte', new THREE.ConeGeometry(0.48, 0.26, 2, 1, true, k * Math.PI / 4, Math.PI / 4).scale(s, 1, 1).rotateZ(-Math.PI / 2), k % 2 ? '#fff4dc' : '#e8432f', 0.35, 0, 0);
    b.add('matte', new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8).rotateZ(Math.PI / 2), '#f2e3c4', -0.3, 0, 0); b.add('hazard', new THREE.SphereGeometry(0.06, 10, 8), '#ffc21a', 0.5, 0, 0);
}
function puddle(b, half) { // água, com a placa de piso molhado atrás
    const shape = (k, n = 28) => { const s = new THREE.Shape(); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, r = k * (1 + 0.07 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 5)); s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * HALF * 0.9, Math.sin(a) * r * half); } return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2); };
    b.add('hazard', shape(1), '#a9d4ea', 0, 0.012, 0); b.add('hazard', shape(0.92), '#3d84a8', 0, 0.022, 0); for (const [x, z, w] of [[0.3, 0.3, 0.5], [-0.35, -0.35, 0.7], [0.6, -0.15, 0.3]]) b.box('hazard', '#8cc6e0', 0.07, 0.004, w, x, 0.03, z);
    for (const s of [-1, 1]) b.round('hazard', yellow, 0.05, 0.86, 0.5, 0.02, -HALF + 0.14 + s * 0.13, 0.42, 0, 0, 0, s * 0.28);
    for (const k of [-1, 0, 1]) b.add('hazard', new THREE.ConeGeometry(0.06, 0.2, 8), '#1a5a8a', -HALF + 0.32, 0.4 + (k ? 0 : 0.16), k * 0.13, 0, 0, 0.28);
}
function ramp(b, width, height) {
    const side = new THREE.Shape([[0, 0], [width, 0], [width, height]].map(([x, y]) => new THREE.Vector2(x, y)));
    b.add('matte', new THREE.ExtrudeGeometry(side, { depth: HALF * 1.7, bevelEnabled: false }).rotateY(Math.PI / 2), '#a35a34', -HALF * 0.85, 0, 0);
    const slope = Math.atan2(height, width), long = Math.hypot(width, height);
    b.round('matte', '#e9a45e', HALF * 1.8, 0.06, long, 0.02, 0, height / 2 + 0.03, -width / 2, slope);
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) b.box('hazard', k % 2 ? '#fff2d4' : '#d93a24', 0.72, 0.015, 0.15, s * 0.3, height * (0.28 + k * 0.24) + 0.07, -width * (0.28 + k * 0.24), slope, s * 0.5, 0);
    for (let k = 0; k < 4; k++) b.box('hazard', k % 2 ? '#fff2d4' : '#d93a24', 0.03, 0.12, long / 4, HALF * 0.87, height * (k + 0.5) / 4 - 0.02, -width * (k + 0.5) / 4, slope);
}
// Entulho no fundo dos vãos: tábuas caídas e pedras, baixas, só para o buraco ter assunto.
function rubble(b) {
    for (const [x, z, ry, rz] of [[0.3, 0.1, 0.5, 0.12], [-0.3, -0.25, -0.7, -0.1]]) b.round('matte', '#7b4a30', 1.5, 0.08, 0.2, 0.02, x, 0.12, z, 0, ry, rz);
    for (const [x, z, r] of [[0.75, 0.3, 0.2], [0.6, -0.4, 0.14], [-0.5, 0.45, 0.18]]) b.add('matte', new THREE.DodecahedronGeometry(r), '#6f6257', x, 0.06, z);
}

// Peças que se repetem ao longo do percurso, todas instanciadas.
export function createPieces(materials, fine, slope, water) {
    const pools = {};
    const list = [['walk', paving, 110], ['deck', planks, 60], ['posts', posts, 40], ['works', roughwork, 60], ['edge', b => edge(b, 1), 16], ['start', b => edge(b, -1), 16], ['sign', doubleSign, 6], ['rock', rock, 8], ['bench', bench, 8], ['barrier', barrier, 8], ['pile', works, 8], ['scaffold', scaffold, 6], ['flags', flags, 6], ['lanterns', lanterns, 6],
        ['gull', gull, 6], ['wing', wing, 12], ['fire', fire, 6], ['flame', flame, 6], ['parasol', fallen, 6], ['puddle', b => puddle(b, water.half * UNIT), 6],
        ['ramp', b => ramp(b, slope.width * UNIT, slope.height * UNIT), 4], ['rubble', rubble, 14], ['bunting', b => papelPicado(b, 0), 10]];
    for (const [name, make, max] of list) { const b = new Batch(fine); make(b); pools[name] = b.instances(materials, max); }
    return pools;
}

// ---- Praia: trechos de 48 m que se revezam ----
const sandAt = x => TOP - 0.28 - (-x - 1.3) * 0.118; // a areia desce do calçadão até a água
function surfboard(b, x, z, color, lean) {
    const y = sandAt(x); b.add('gloss', new THREE.SphereGeometry(0.5, 20, 14), color, x, y + 0.95, z, lean, 0.2, 0, 0.1, 2.2, 0.56); b.add('gloss', new THREE.SphereGeometry(0.5, 16, 10), '#fff6e4', x + 0.012, y + 0.95, z, lean, 0.2, 0, 0.1, 2.05, 0.1);
}
function kiosk(b, rand, x, z) { // quiosque de sapé, de frente para o calçadão
    const y = sandAt(x) - 0.1;
    b.round('matte', '#a65a36', 2.2, 1.1, 3.4, 0.05, x, y + 0.6, z); b.round('matte', '#e9b06a', 2.5, 0.1, 3.7, 0.03, x + 0.05, y + 1.2, z);
    for (const s of [-1, 1]) for (const t of [-1, 1]) b.add('matte', new THREE.CylinderGeometry(0.07, 0.08, 2.9, 8), '#7b4a30', x + s * 1.05, y + 1.45, z + t * 1.65);
    for (let k = 0; k < 3; k++) b.add('matte', new THREE.ConeGeometry(3 - k * 0.75, 0.95, 4, 1), ['#b98a4c', '#c99b58', '#d8ac66'][k], x, y + 3.05 + k * 0.42, z, 0, Math.PI / 4, 0);
    b.round('matte', '#3a221d', 0.1, 0.56, 2.7, 0.04, x + 1.34, y + 0.72, z); b.add('sign', signPlane(0, 2.5, 0.46), '#ffffff', x + 1.41, y + 0.72, z, 0, Math.PI / 2, 0);
    for (const t of [-1.3, 0, 1.3]) { lantern(b, x + 1.1, y + 1.95, z + t, '#ffb45c', 0.8); b.add('matte', new THREE.SphereGeometry(0.15, 10, 8), rand() < 0.5 ? '#58a83e' : '#e2412c', x + 0.9, y + 1.38, z + t * 0.8); }
}
function net(b, x, z) { // rede de vôlei, da calçada para o mar: a quadra acompanha a praia
    const y = sandAt(x);
    for (const t of [-2.6, 2.6]) { const foot = sandAt(x + t) - 0.1, top = y + 2.6; b.add('matte', new THREE.CylinderGeometry(0.05, 0.06, top - foot, 8), '#f4efe4', x + t, (top + foot) / 2, z); }
    for (const h of [1.5, 2.4]) b.box('matte', h > 2 ? '#e2412c' : '#fff6e4', 5.2, 0.09, 0.03, x, y + h, z);
    for (let k = 0; k <= 26; k++) b.box('matte', '#fff6e4', 0.014, 0.85, 0.014, x - 2.6 + k * 0.2, y + 1.95, z); for (let k = 1; k < 5; k++) b.box('matte', '#fff6e4', 5.2, 0.014, 0.014, x, y + 1.5 + k * 0.18, z);
}
function boat(b, x, z) { // barco de pesca puxado para a areia
    const y = sandAt(x), hull = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    b.add('gloss', hull, '#2f8fd0', x, y + 0.85, z, 0, 0, 0.08, 0.8, 0.85, 2.3); b.add('matte', new THREE.TorusGeometry(1, 0.05, 8, 32), '#fff6e4', x, y + 0.86, z, Math.PI / 2, 0.08, 0, 0.8, 2.3, 1);
    b.add('matte', new THREE.CircleGeometry(0.98, 24), '#7b4a30', x, y + 0.72, z, -Math.PI / 2, 0, 0, 0.78, 2.25, 1); b.round('matte', '#ffc247', 1.3, 0.08, 0.3, 0.02, x, y + 0.9, z + 0.5); b.box('gloss', '#e2412c', 0.02, 0.14, 2.4, x + 0.77, y + 0.66, z);
}
function guard(b, x, z) { // posto de salva-vidas
    const y = sandAt(x);
    for (const s of [-1, 1]) for (const t of [-1, 1]) b.box('matte', '#fff2d4', 0.12, 2.1, 0.12, x + s * 0.8, y + 1, z + t * 0.8);
    b.round('matte', '#e2412c', 2, 0.14, 2, 0.03, x, y + 2, z); b.round('wall', '#ffd24d', 1.7, 1.25, 1.7, 0.05, x, y + 2.7, z); b.box('glass', '#ffffff', 0.06, 0.6, 1.1, x + 0.86, y + 2.8, z); b.add('matte', new THREE.ConeGeometry(1.6, 0.6, 4), '#e2412c', x, y + 3.6, z, 0, Math.PI / 4, 0);
}

// bare: só a areia, para o trecho do restaurante.
export function createBeach(materials, number, fine, bare = false) {
    const b = new Batch(fine), rand = random(1700 + number * 31), L = CHUNK;
    floor(b, 'sand', '#ffffff', -13.2, -1.9, sandAt(-13.2), sandAt(-1.9), L, 5.2, 6);
    floor(b, 'sand', '#b98f68', -18.5, -13.2, -1.05, sandAt(-13.2), L, 5.2, 6);
    // O barranco e o fundo que aparecem nos vãos, mais escuros que a praia.
    floor(b, 'sand', '#7c5440', -1.9, -1.05, sandAt(-1.9), PIT, L, 5.2, 6); floor(b, 'sand', '#8f6549', -1.05, 1.1, PIT, PIT, L, 5.2, 6); floor(b, 'sand', '#e8c9a2', 1.1, 9, PIT, PIT - 0.25, L, 5.2, 6);
    for (let i = 0; i < 16; i++) bush(b, rand, 1.9 + rand() * 1.1, PIT - 0.05, -(i + rand()) * 3, 0.24 + rand() * 0.16, rand() < 0.3 ? '#ff8a5c' : null, 0.7);
    for (let i = 0; i < 20; i++) bush(b, rand, -2.3 - rand() * 0.9, sandAt(-2.6) + 0.02, -(i + rand()) * 2.4, 0.26 + rand() * 0.24, null, 0.7);
    if (bare) return b.build(materials);
    const ground = (x, paint) => { const before = b.parts, part = new Map(); b.parts = part; paint(); b.parts = before; const y = sandAt(x); for (const [m, list] of part) { for (const g of list) g.translate(0, y, 0); if (!b.parts.has(m)) b.parts.set(m, []); b.parts.get(m).push(...list); } };
    for (const z of [-7, -31]) ground(-3.2, () => palm(b, rand, -3.2 - rand() * 0.6, z - rand() * 2, 5.4 + rand() * 1.2, (rand() - 0.5) * 0.8));
    ground(-2.1, () => { for (const z of [-19, -43]) gullPost(b, -2.1, z); });
    const places = [-13, -25, -37];
    [[kiosk, net, 'surf'], [guard, 'palms', boat], ['surf', kiosk, 'almond'], [net, boat, guard]][number % 4].forEach((make, i) => {
        const z = places[i] - rand() * 2;
        if (make === 'surf') ['#e2412c', '#1fa39a', '#ffc247', '#d9368a'].forEach((c, k) => surfboard(b, -4.2, z + 1.4 - k * 0.95, c, (k % 2 ? 1 : -1) * 0.08));
        else if (make === 'palms') for (const [x, dz, h] of [[-6.5, 0, 6.4], [-7.4, 2.1, 5]]) ground(x, () => palm(b, rand, x, z + dz, h, rand() - 0.5));
        else if (make === 'almond') ground(-5, () => almond(b, rand, -5, z));
        else if (make === kiosk) kiosk(b, rand, -5, z);
        else make(b, make === net ? -6.5 : -5.4, z);
    });
    for (let i = 0; i < 4; i++) { const x = -8 - rand() * 2.6; ground(x, () => b.at(0, 0, () => parasolAt(b, x, -5 - i * 12 - rand() * 4, i + number))); }
    return b.build(materials);
}
// O guarda-sol da orla já conta com a areia 25 cm abaixo do zero.
function parasolAt(b, x, z, i) { const had = new Map([...b.parts].map(([k, v]) => [k, v.length])); parasol(b, x, z, i); for (const [k, list] of b.parts) list.slice(had.get(k) || 0).forEach(g => g.translate(0, 0.25, 0)); }

// Veleiros no mar e, ao longe, a Ilha Feia e o Itacolomi, que passam bem devagar.
export function createOffshore(materials, fine) {
    const b = new Batch(fine), root = new THREE.Group();
    for (const [x, z, s, c] of [[-95, 6, 0.9, '#fff6e4'], [-130, -46, 1.1, '#ffd8b0'], [-110, -100, 0.9, '#fff6e4']]) {
        const sail = new THREE.Shape([[0, 0], [0, 6], [-3.4, 0.4]].map(([u, v]) => new THREE.Vector2(u * s, v * s))), jib = new THREE.Shape([[0.3, 0.3], [0.3, 5], [2, 0.5]].map(([u, v]) => new THREE.Vector2(u * s, v * s)));
        b.add('matte', new THREE.ShapeGeometry(sail).rotateY(Math.PI / 2), c, x, 0.5, z); b.add('matte', new THREE.ShapeGeometry(jib).rotateY(Math.PI / 2), '#e2412c', x, 0.5, z);
        b.add('matte', new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), '#8a3a26', x, 0.3, z, 0, 0, 0, 0.9 * s, 1 * s, 3 * s);
    }
    root.add(b.build(materials)); root.children[0].children.forEach(m => { m.castShadow = false; });
    return root;
}
