// Orla da Praia do Gravatá: mar à esquerda, comércio à direita. Medidas iguais às das regras
// (faixas a cada 2,1 m, pista de 6,8 m). A pista avança para -Z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as tex from './textures.js';
import { worldMaterial, openingDepth, shared, BEND, FOG } from './atmosphere.js';
import { cornerAt, END, TURN, STREET } from './corner.js';

export const CHUNK = 48;

export function createMaterials() {
    const std = o => worldMaterial(new THREE.MeshStandardMaterial(o));
    const surface = (t, repeatX, repeatY, o) => {
        for (const k of ['map', 'bump']) { t[k].repeat.set(repeatX, repeatY); }
        return std({ map: t.map, bumpMap: t.bump, ...o });
    };
    const plaster = tex.plaster(), leaf = tex.frond(), shop = tex.shopWindow(), signs = tex.signs(), facade = tex.facade(), front = tex.facadeSign();
    return {
        road: surface(tex.asphalt(), 1, 1, { roughness: 0.7, bumpScale: 0.5, vertexColors: true }),
        walk: surface(tex.promenade(), 1, 1, { roughness: 0.66, bumpScale: 1.6, vertexColors: true }),
        deck: surface(tex.planks(), 1, 1, { roughness: 0.6, bumpScale: 2, vertexColors: true }),
        sand: surface(tex.sand(), 1, 1, { roughness: 0.95, bumpScale: 3, vertexColors: true }),
        wall: std({ map: plaster.map, bumpMap: plaster.bump, bumpScale: 1, roughness: 0.88, vertexColors: true }),
        matte: std({ roughness: 0.72, vertexColors: true }),
        gloss: std({ roughness: 0.24, metalness: 0.05, vertexColors: true }),
        metal: std({ roughness: 0.28, metalness: 0.85, vertexColors: true }),
        glass: std({ color: '#5f7c8c', roughness: 0.07, metalness: 0.75, envMapIntensity: 1.5 }),
        paint: std({ roughness: 0.6, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
        hazard: worldMaterial(new THREE.MeshBasicMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
        glow: std({ vertexColors: true, roughness: 0.6, emissive: '#ff8a30', emissiveIntensity: 0.75 }),
        shop: std({ map: shop, emissiveMap: shop, emissive: '#ffffff', emissiveIntensity: 0.85, roughness: 0.16 }),
        leaf: std({ map: leaf, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.55, vertexColors: true }),
        mural: std({ map: tex.murals(), roughness: 0.85 }),
        sign: std({ map: signs, emissiveMap: signs, emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.85 }),
        facade: std({ map: facade, emissiveMap: facade, emissive: '#ffffff', emissiveIntensity: 0.5, roughness: 0.25 }),
        facadeSign: std({ map: front, emissiveMap: front, emissive: '#ffffff', emissiveIntensity: 0.45, roughness: 0.6 }),
        coin: std({ map: tex.coinFace(), roughness: 0.25, metalness: 0.55, emissive: '#ff9d1e', emissiveIntensity: 0.28 })
    };
}

// Junta todas as peças do mesmo material numa malha só: poucas chamadas de desenho no celular.
export class Batch {
    // street: peças da avenida, que somem no vão da esquina (ver OPENING em atmosphere.js).
    constructor(fine = true, street = false) { this.parts = new Map(); this.fine = fine; this.street = street; this.anchor = null; }
    // Tudo o que paint juntar conta como um objeto só, plantado em x, z.
    at(x, z, paint) { this.anchor = [x, z]; paint(); this.anchor = null; }
    add(material, geometry, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
        const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
        g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
        for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
        const count = g.attributes.position.count, c = new THREE.Color(color), colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        g.computeBoundingBox(); const box = g.boundingBox, [ax, az] = !this.street ? [0, 0] : this.anchor || [(box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2], anchors = new Float32Array(count * 2);
        for (let i = 0; i < count; i++) { anchors[i * 2] = ax; anchors[i * 2 + 1] = az; }
        g.setAttribute('anchor', new THREE.BufferAttribute(anchors, 2));
        if (material === 'wall') worldUV(g, 0.28);
        if (!this.parts.has(material)) this.parts.set(material, []);
        this.parts.get(material).push(g);
        return g;
    }
    box(material, color, w, h, d, x, y, z, rx, ry, rz) { return this.add(material, new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz); }
    // Canto arredondado só onde dá para notar; peça fina vira caixa simples.
    round(material, color, w, h, d, r, x, y, z, rx, ry, rz) {
        const g = Math.min(w, h, d) < (this.fine ? 0.13 : 0.3) ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 1, r);
        return this.add(material, g, color, x, y, z, rx, ry, rz);
    }
    // Versão repetível: uma malha instanciada por material, com até max cópias.
    instances(materials, max) {
        const group = this.build(materials), meshes = group.children.map(m => {
            const i = new THREE.InstancedMesh(m.geometry, m.material, max);
            i.castShadow = m.castShadow; i.receiveShadow = m.receiveShadow; i.frustumCulled = false; i.count = 0;
            i.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return i;
        });
        group.clear(); group.add(...meshes);
        let used = 0;
        return {
            group,
            begin() { used = 0; },
            put(matrix) { if (used < max) { for (const m of meshes) m.setMatrixAt(used, matrix); used++; } },
            end() { for (const m of meshes) { m.count = used; m.visible = used > 0; m.instanceMatrix.needsUpdate = true; } }
        };
    }
    build(materials) {
        const group = new THREE.Group(), depth = this.street && openingDepth();
        for (const [name, list] of this.parts) {
            const m = new THREE.Mesh(mergeGeometries(list), materials[name]);
            m.frustumCulled = false; m.receiveShadow = !['glow', 'hazard'].includes(name);
            m.castShadow = !['road', 'walk', 'sand', 'deck', 'paint', 'glow', 'hazard'].includes(name);
            if (this.street && m.castShadow) m.customDepthMaterial = depth;
            group.add(m); list.forEach(g => g.dispose());
        }
        return group;
    }
}

function worldUV(g, scale) {
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
        if (ay > ax && ay > az) uv.setXY(i, p.getX(i) * scale, p.getZ(i) * scale);
        else if (ax > az) uv.setXY(i, p.getZ(i) * scale, p.getY(i) * scale);
        else uv.setXY(i, p.getX(i) * scale, p.getY(i) * scale);
    }
}

// Piso horizontal subdividido ao longo de Z, para acompanhar a curvatura.
export function floor(batch, material, color, x1, x2, y1, y2, length, uvWidth, uvLength, turn = false) {
    const g = new THREE.PlaneGeometry(1, 1, 4, 24), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5, x = x1 + (x2 - x1) * u;
        p.setXYZ(i, x, y1 + (y2 - y1) * u, -v * length);
        if (turn) uv.setXY(i, x / uvWidth, v * length / uvLength); else uv.setXY(i, x / uvWidth, v * length / uvLength);
    }
    g.computeVertexNormals();
    batch.at(-50, 0, () => batch.add(material, g, color)); // o piso não some inteiro na esquina: é recortado
}

export function signPlane(row, w, h) {
    const g = new THREE.PlaneGeometry(w, h), n = tex.SIGNS.length, uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / n);
    return g;
}

export function palm(b, rand, x, z, height, lean) {
    const rings = 16, points = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; points.push(new THREE.Vector3(x + lean * t * t * 1.3, t * height, z + Math.sin(t * 2) * 0.25)); }
    const curve = new THREE.CatmullRomCurve3(points);
    // Anéis do tronco: cada gomo é um cone curto, mais largo em cima.
    for (let i = 0; i < rings; i++) {
        const a = curve.getPointAt(i / rings), c = curve.getPointAt((i + 1) / rings), mid = a.clone().lerp(c, 0.5), dir = c.clone().sub(a), r = 0.2 - i / rings * 0.085 + (i === 0 ? 0.06 : 0);
        const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
        b.add('matte', new THREE.CylinderGeometry(r * 1.08, r * 0.9, dir.length() * 1.04, 9), i % 2 ? '#8d6748' : '#a07a57', mid.x, mid.y, mid.z, e.x, e.y, e.z);
    }
    const top = curve.getPointAt(1), count = 15;
    for (let i = 0; i < count; i++) {
        const angle = i / count * Math.PI * 2 + rand() * 0.3, ring = i % 3, length = 2.5 + rand() * 0.7, rise = [0.95, 0.5, 0.05][ring], segments = 7;
        for (const half of [-1, 1]) {
            const g = new THREE.PlaneGeometry(1, 1, segments, 1), p = g.attributes.position, uv = g.attributes.uv;
            for (let k = 0; k < p.count; k++) {
                const t = uv.getX(k), s = uv.getY(k), out = length * (t - 0.16 * t * t), y = rise * t * 1.7 - (1.6 + rise * 0.7) * t * t, side = s * half * 0.56;
                p.setXYZ(k, out, y - s * 0.24, side);
                uv.setXY(k, t, 0.5 + s * half * 0.5);
            }
            if (half < 0) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) { const q = ix[k]; ix[k] = ix[k + 1]; ix[k + 1] = q; } }
            g.computeVertexNormals();
            b.add('leaf', g, ring === 2 ? '#d8c98a' : ring ? '#ffffff' : '#e6ffc8', top.x, top.y, top.z, 0, angle, 0);
        }
    }
    for (let i = 0; i < 4; i++) b.add('matte', new THREE.SphereGeometry(0.14, 10, 8), i % 2 ? '#7a5a2c' : '#8f8a3c', top.x + Math.cos(i * 1.6) * 0.18, top.y - 0.16, top.z + Math.sin(i * 1.6) * 0.18);
}

// Arbusto: esfera amassada com folhas claras por fora e escuras nas dobras, mais flores.
// Sem flower vira moita de restinga; squash achata.
export function bush(b, rand, x, y, z, r, flower, squash = 1) {
    const g = new THREE.IcosahedronGeometry(r, (flower && r > 0.4 ? 4 : flower ? 2 : 1) + (b.fine ? 1 : 0)), p = g.attributes.position, seen = new Map(), shade = [];
    for (let i = 0; i < p.count; i++) {
        const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
        if (!seen.has(key)) seen.set(key, rand());
        const k = seen.get(key), s = 0.72 + k * 0.42; shade.push(k); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s);
    }
    // Mantém a normal da esfera: a luz passa macia e só a cor desenha as folhas.
    const c = b.add('matte', g, '#ffffff', x, y, z, 0, 0, 0, 1, squash, 1).attributes.color, dark = new THREE.Color('#1d4a26'), light = new THREE.Color('#7fbf4e'), t = new THREE.Color();
    for (let i = 0; i < c.count; i++) { t.copy(dark).lerp(light, shade[i]); c.setXYZ(i, t.r, t.g, t.b); }
    for (let i = 0, n = !flower ? 0 : r > 0.4 ? 16 : 7; i < n; i++) {
        const a = rand() * Math.PI * 2, h = rand() * 1.1 - 0.25, s = Math.sqrt(Math.max(0, 1 - h * h)) * r;
        b.add('matte', new THREE.IcosahedronGeometry(r * 0.1 + 0.022, 0), flower, x + Math.cos(a) * s, y + h * r, z + Math.sin(a) * s);
    }
}

// Amendoeira-da-praia: tronco torto e copa em camadas largas e achatadas.
export function almond(b, rand, x, z) {
    const h = 3.5 + rand() * 0.5;
    b.add('matte', new THREE.CylinderGeometry(0.1, 0.17, h, 8), '#6f5646', x + 0.12, h / 2, z, 0, 0, -0.07);
    for (let i = 0; i < 5; i++) { const a = i * 1.26 + rand() * 0.4; b.add('matte', new THREE.CylinderGeometry(0.03, 0.07, 1.7, 6), '#6f5646', x + 0.25 + Math.cos(a) * 0.65, h + 0.1, z + Math.sin(a) * 0.65, Math.sin(a) * 1.05, 0, -Math.cos(a) * 1.05); }
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + rand() * 0.4; bush(b, rand, x + 0.25 + Math.cos(a) * 1.25, h + 0.42 + (i % 2) * 0.24, z + Math.sin(a) * 1.25, 1, null, 0.3); }
    bush(b, rand, x + 0.25, h + 0.92, z, 1.15, null, 0.34);
}

// Poste claro e alto com dois braços curvos, como uma gaivota.
export function gullPost(b, x, z) {
    b.add('matte', new THREE.CylinderGeometry(0.06, 0.12, 7.4, 10), '#d9d6cd', x, 3.7, z); b.round('matte', '#e9e4d8', 0.42, 0.2, 0.42, 0.04, x, 0.2, z);
    for (const s of [-1, 1]) {
        const arm = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 7.1, 0), new THREE.Vector3(s * 0.5, 7.15, 0), new THREE.Vector3(s * 1.35, 7.85, 0));
        b.add('matte', new THREE.TubeGeometry(arm, 8, 0.05, 6), '#d9d6cd', x, 0, z);
        b.add('glow', new THREE.SphereGeometry(0.15, 12, 8), '#ffe2a8', x + s * 1.02, 7.42, z, 0, 0, s * 0.6, 1.7, 0.5, 0.8);
    }
}

// Poste de luz com a base pintada, e a fiação que corre de um ao outro. span: distância entre postes.
function wiring(b, length, span) {
    const x = 3.98, sag = z => { const t = (((-z - span / 2) % span) + span) % span / span; return Math.sin(t * Math.PI) * 0.55; };
    for (let z = -span / 2; z > -length; z -= span) {
        b.add('matte', new THREE.CylinderGeometry(0.1, 0.15, 8.6, 10), '#8d8378', x, 4.3, z);
        ['#c8432f', '#f4efe4', '#3f7fc0'].forEach((color, i) => b.add('matte', new THREE.CylinderGeometry(0.165 - i * 0.004, 0.17 - i * 0.004, 0.5, 10), color, x, 0.5 + i * 0.5, z));
        b.box('matte', '#6a5a4c', 1.5, 0.1, 0.1, x, 8.2, z); b.add('matte', new THREE.CylinderGeometry(0.2, 0.2, 0.6, 10), '#9a9c9c', x + 0.32, 7.1, z);
    }
    const step = length / 16;
    for (const [dx, y] of [[-0.65, 8.28], [0, 8.28], [0.65, 8.28], [0, 6.7]]) for (let i = 0; i < 16; i++) {
        const z1 = -i * step, y1 = y - sag(z1), y2 = y - sag(z1 - step);
        // Cada pedaço conta junto com o próximo poste: sem ele, o fio some inteiro em vez de ficar solto no ar.
        const pole = -span / 2 - span * Math.ceil((step / 2 - z1 - span / 2) / span);
        b.at(3.75, pole, () => b.box('matte', '#2a2528', 0.025, 0.025, Math.hypot(step, y2 - y1), x + dx, (y1 + y2) / 2, z1 - step / 2, Math.atan2(y2 - y1, step), 0, 0));
    }
}

// Prédio alto de trás, branco e azul, com sacadas e quina arredondada.
function tower(b, x, z, floors, color) {
    const w = 11, d = 10, h = floors * 2.9;
    b.box('wall', '#eef0f0', w, h, d, x, h / 2, z); b.box('wall', color, w * 0.5, h + 2.2, d * 0.5, x, h / 2 + 1.1, z);
    b.add('wall', new THREE.CylinderGeometry(1.9, 1.9, h + 0.9, 18), color, x - w / 2, h / 2 + 0.45, z + d / 2);
    for (let f = 1; f < floors; f++) {
        const y = f * 2.9 + 1.5;
        b.box('glass', '#ffffff', 0.1, 1.35, d * 0.62, x - w / 2 - 0.03, y, z - 0.9); b.box('glass', '#ffffff', w * 0.62, 1.35, 0.1, x + 0.9, y, z + d / 2 + 0.03);
        b.box('wall', color, 0.9, 0.5, d * 0.66, x - w / 2 - 0.4, y - 1.05, z - 0.9); b.box('wall', color, w * 0.66, 0.5, 0.9, x + 0.9, y - 1.05, z + d / 2 + 0.4);
        b.add('glass', new THREE.CylinderGeometry(1.94, 1.94, 1.1, 18), '#ffffff', x - w / 2, y, z + d / 2);
    }
}

// Faixa de pedestres com a placa amarela dos dois lados.
function crossing(b, z) {
    for (let i = 0; i < 7; i++) b.add('paint', new THREE.PlaneGeometry(0.5, 2.6), '#f1ece0', -2.85 + i * 0.95, 0.008, z, -Math.PI / 2);
    for (const x of [-5.42, 3.85]) {
        b.add('matte', new THREE.CylinderGeometry(0.04, 0.04, 2.9, 8), '#b9bcbc', x, 1.45, z + 1.9);
        b.round('matte', '#1c1a1c', 0.86, 0.86, 0.04, 0.02, x, 2.95, z + 1.92, 0, 0, Math.PI / 4); b.round('matte', '#ffb81c', 0.78, 0.78, 0.04, 0.02, x, 2.95, z + 1.94, 0, 0, Math.PI / 4);
        b.add('matte', new THREE.SphereGeometry(0.055, 10, 8), '#1c1a1c', x, 3.2, z + 1.96);
        b.box('matte', '#1c1a1c', 0.09, 0.24, 0.02, x, 3.02, z + 1.97);
        for (const s of [-1, 1]) { b.box('matte', '#1c1a1c', 0.045, 0.24, 0.02, x + s * 0.06, 2.81, z + 1.97, 0, 0, s * 0.38); b.box('matte', '#1c1a1c', 0.04, 0.2, 0.02, x + s * 0.09, 3.02, z + 1.97, 0, 0, s * 0.6); }
    }
}

const WALLS = ['#f2a65a', '#e8705a', '#5fb3a8', '#f3d9a4', '#d9668a', '#3fa9c9', '#f6c04d'];
const TRIMS = ['#1f6f62', '#c8352b', '#26304f', '#e08a22'];

function windowUnit(b, rand, x, y, z, w, h, face, trim) {
    // face 0: virada para a rua (-X); face 1: virada para a câmera (+Z)
    const put = (mat, color, pw, ph, depth, du, dy, out) => face === 0
        ? b.box(mat, color, depth, ph, pw, x - out, y + dy, z + du) : b.box(mat, color, pw, ph, depth, x + du, y + dy, z + out);
    const lit = rand() < 0.3;
    put('matte', '#fff3da', w + 0.24, h + 0.24, 0.1, 0, 0, 0.03);
    put(lit ? 'glow' : 'glass', lit ? '#ffc978' : '#ffffff', w, h, 0.06, 0, 0, 0.07);
    put('matte', '#fff3da', 0.06, h, 0.05, 0, 0, 0.11); put('matte', '#fff3da', w, 0.06, 0.05, 0, h * 0.12, 0.11);
    put('matte', '#fbe6c2', w + 0.44, 0.1, 0.26, 0, -h / 2 - 0.14, 0.1);
    if (face === 0) for (const s of [-1, 1]) {
        put('matte', trim, w * 0.42, h + 0.1, 0.07, s * (w * 0.74 + 0.1), 0, 0.06);
        for (let k = 0; k < 6; k++) put('matte', trim, w * 0.34, 0.05, 0.1, s * (w * 0.74 + 0.1), (k / 5 - 0.5) * h * 0.84, 0.07);
    }
}

export function lantern(b, x, y, z, color, size = 1) {
    b.add('glow', new THREE.SphereGeometry(0.2 * size, 12, 8), color, x, y, z, 0, 0, 0, 1, 1.25, 1);
    for (const s of [-1, 1]) b.add('matte', new THREE.CylinderGeometry(0.1 * size, 0.1 * size, 0.05 * size, 12), '#2a1b1a', x, y + s * 0.245 * size, z);
    b.box('matte', '#2a1b1a', 0.012, 0.3, 0.012, x, y + 0.4 * size, z);
}

function building(b, rand, zc, width, index) {
    const front = 6.7, depth = 7, floors = 1 + Math.floor(rand() * 3) + (index % 2), h = 3.5 + floors * 2.7, x = front + depth / 2;
    const color = WALLS[index % WALLS.length], trim = TRIMS[(index * 3 + 1) % TRIMS.length], row = index % 6;
    b.round('wall', color, depth, h, width, 0.09, x, h / 2, zc);
    b.round('wall', '#8a5a4a', depth + 0.12, 0.55, width + 0.12, 0.05, x, 0.27, zc);
    b.round('wall', '#fff0d2', depth + 0.3, 0.2, width + 0.2, 0.06, x, 3.3, zc);
    for (let f = 1; f < floors; f++) b.round('wall', '#fff0d2', depth + 0.14, 0.1, width + 0.1, 0.04, x, 3.45 + f * 2.7, zc);
    if (index % 3 === 1) {
        // Beiral de telha com pontas erguidas, nosso toque japonês.
        b.round('wall', color, depth - 1.5, 1.15, width - 0.1, 0.05, x + 0.72, h + 0.5, zc);
        for (let i = 0; i < 4; i++) b.box('matte', i % 2 ? '#a5432f' : '#b9503a', 0.62, 0.1, width + 0.5, front - 0.65 + i * 0.5, h + 0.02 + i * 0.27, zc, 0, 0, 0.5);
        for (let k = 0; k <= Math.floor(width / 0.42); k++) b.add('matte', new THREE.CylinderGeometry(0.075, 0.075, 2.25, 7), '#c9603f', front + 0.1, h + 0.5, zc - width / 2 + k * 0.42, 0, 0, -1.07);
        for (const s of [-1, 1]) b.round('matte', '#7e2f25', 2.5, 0.2, 0.2, 0.07, front + 0.05, h + 0.6, zc + s * (width / 2 + 0.18), 0, 0, 0.5);
    } else {
        b.round('wall', '#fff0d2', depth + 0.4, 0.3, width + 0.3, 0.08, x, h, zc);
        b.round('wall', color, depth - 0.3, 0.7, width - 0.4, 0.08, x, h + 0.4, zc);
        if (rand() < 0.6) { b.add('matte', new THREE.CylinderGeometry(0.9, 0.9, 1.3, 16), '#5c86b8', x + 0.6, h + 1.3, zc + 1); b.add('matte', new THREE.ConeGeometry(0.98, 0.3, 16), '#4a6f9c', x + 0.6, h + 2.1, zc + 1); }
    }
    // Térreo: vitrine acesa, porta e letreiro.
    const bay = width * 0.3;
    for (const s of [-1, 1]) {
        const wz = zc + s * width * 0.27;
        // Em parte das casas, um dos lados é muro pintado em vez de vitrine.
        if (s > 0 && index % 3 === 0) {
            const g = new THREE.PlaneGeometry(width * 0.36, 2.5), uv = g.attributes.uv;
            for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / 2 + (index % 2 ? 0 : 0.5));
            b.add('mural', g, '#ffffff', front - 0.05, 1.8, wz + width * 0.03, 0, -Math.PI / 2, 0); continue;
        }
        b.box('matte', trim, 0.14, 2.1, bay + 0.24, front - 0.02, 1.42, wz);
        b.add('shop', new THREE.PlaneGeometry(bay, 1.8), '#ffffff', front - 0.11, 1.45, wz, 0, -Math.PI / 2, 0);
        for (const k of [-0.5, 0, 0.5]) b.box('matte', trim, 0.07, 1.8, 0.07, front - 0.14, 1.45, wz + k * bay);
        b.box('matte', '#5a3426', 0.1, 0.55, bay * 0.86, front - 0.12, 0.86, wz);
        b.round('matte', '#a65a36', 0.42, 0.4, bay, 0.05, front - 0.32, 0.26, wz);
        for (let k = 0; k < 5; k++) bush(b, rand, front - 0.32, 0.54, wz + (k / 4 - 0.5) * bay * 0.84, 0.24, ['#ff5f8f', '#ffc247', '#fff0e0'][k % 3]);
    }
    b.box('matte', '#fff0d2', 0.12, 2.5, width * 0.19, front - 0.03, 1.25, zc);
    b.round('gloss', trim, 0.1, 2.25, width * 0.145, 0.03, front - 0.08, 1.15, zc);
    b.add('metal', new THREE.SphereGeometry(0.05, 10, 8), '#ffd27a', front - 0.16, 1.1, zc + width * 0.05);
    b.round('matte', '#3a221d', 0.14, 0.95, width * 0.64, 0.04, front - 0.1, 3.88, zc);
    b.add('sign', signPlane(row, width * 0.6, 0.78), '#ffffff', front - 0.18, 3.88, zc, 0, -Math.PI / 2, 0);
    // Toldo listrado com barra em meia-lua.
    const stripes = Math.round(width / 0.62), sw = (width - 0.5) / stripes;
    for (let i = 0; i < stripes; i++) {
        const sz = zc - width / 2 + 0.25 + (i + 0.5) * sw, c = i % 2 ? '#fff2d4' : trim;
        b.box('matte', c, 1.55, 0.06, sw, front - 0.72, 2.98, sz, 0, 0, 0.36);
        b.add('matte', new THREE.CylinderGeometry(sw / 2, sw / 2, 0.05, 14, 1, false, 0, Math.PI), c, front - 1.45, 2.7, sz, 0, 0, Math.PI / 2 * -1);
    }
    for (const s of [-0.42, 0, 0.42]) lantern(b, front - 1.15, 2.28, zc + s * width, index % 2 ? '#ff5a3c' : '#ffe2a8', 0.95);
    // Andares de cima.
    for (let f = 0; f < floors; f++) {
        const y = 5.15 + f * 2.7; if (y + 0.9 > h) break;
        const balcony = (index + f) % 2 === 0, n = 3;
        for (let k = 0; k < n; k++) windowUnit(b, rand, front, y, zc + (k - 1) * width * 0.31, 0.95, 1.4, 0, trim);
        for (let k = 0; k < 2; k++) windowUnit(b, rand, front + 1.9 + k * 2.9, y, zc + width / 2, 1, 1.35, 1, trim);
        if (balcony) {
            b.round('wall', '#fff0d2', 0.95, 0.14, width * 0.92, 0.04, front - 0.45, y - 1.05, zc);
            for (let k = 0; k <= 16; k++) b.box('matte', '#3b2b33', 0.035, 0.75, 0.035, front - 0.86, y - 0.62, zc + (k / 16 - 0.5) * width * 0.9);
            b.round('matte', '#3b2b33', 0.07, 0.06, width * 0.92, 0.02, front - 0.86, y - 0.24, zc);
            for (let k = 0; k < 6; k++) bush(b, rand, front - 0.92, y - 0.86 - rand() * 0.12, zc + (k / 5 - 0.5) * width * 0.82, 0.26, index % 2 ? '#ff4f8a' : '#ff8a4a');
        }
    }
}

// Varal de papel picado atravessando a rua.
export function papelPicado(b, z) {
    const colors = ['#e0377a', '#ffb52e', '#1fa39a', '#f2552c', '#7b4fc0', '#58a83e'], n = 17;
    const at = t => [-5.3 + t * 12, 5.1 + t * 0.5 - Math.sin(t * Math.PI) * 0.95];
    for (let i = 0; i < n; i++) {
        const [x1, y1] = at(i / n), [x2, y2] = at((i + 1) / n), x = (x1 + x2) / 2, y = (y1 + y2) / 2, angle = Math.atan2(y2 - y1, x2 - x1);
        b.box('matte', '#4a3530', Math.hypot(x2 - x1, y2 - y1), 0.018, 0.018, x, y, z, 0, 0, angle);
        const shape = new THREE.Shape(), w = 0.27, h = 0.48;
        shape.moveTo(-w, 0); shape.lineTo(w, 0); shape.lineTo(w, -h);
        for (let k = 0; k < 4; k++) { const sx = w - k * w / 2; shape.quadraticCurveTo(sx - w / 8, -h - 0.13, sx - w / 4, -h - 0.07); shape.quadraticCurveTo(sx - w * 3 / 8, -h - 0.13, sx - w / 2, -h); }
        for (const [hx, hy, r] of [[0, -0.25, 0.085], [-0.16, -0.14, 0.04], [0.16, -0.14, 0.04], [-0.16, -0.38, 0.04], [0.16, -0.38, 0.04]]) { const hole = new THREE.Path(); hole.absarc(hx, hy, r, 0, Math.PI * 2, true); shape.holes.push(hole); }
        const g = new THREE.ShapeGeometry(shape, b.fine ? 4 : 2);
        const tilt = Math.sin(i * 2.3) * 0.28;
        b.add('matte', g, colors[i % colors.length], x, y, z, tilt, 0, angle);
        b.add('matte', g, colors[i % colors.length], x, y, z - 0.004, tilt, Math.PI, -angle);
    }
}

export function parasol(b, x, z, i) {
    const pair = [['#e8432f', '#fff4dc'], ['#1b8f9c', '#fff4dc'], ['#ffb52e', '#fff4dc']][i % 3], ground = -0.25;
    b.add('matte', new THREE.CylinderGeometry(0.035, 0.035, 2.5, 8), '#f2e3c4', x, ground + 1.2, z, 0, 0, 0.08);
    for (let k = 0; k < 10; k++) b.add('matte', new THREE.ConeGeometry(1.5, 0.6, 2, 1, true, k * Math.PI / 5, Math.PI / 5), pair[k % 2], x - 0.1, ground + 2.45, z, 0, 0, 0.1);
    for (let k = 0; k < 10; k++) b.add('matte', new THREE.ConeGeometry(1.48, 0.58, 2, 1, true, k * Math.PI / 5, Math.PI / 5).scale(-1, 1, 1), pair[k % 2], x - 0.1, ground + 2.43, z, 0, 0, 0.1);
    for (const s of [-0.75, 0.75]) {
        b.round('matte', pair[0], 0.6, 0.08, 1.35, 0.03, x + s, ground + 0.34, z + 0.5);
        b.round('matte', pair[0], 0.6, 0.08, 0.75, 0.03, x + s, ground + 0.58, z + 1.42, -0.7);
        for (const k of [0, 1]) for (const q of [-0.25, 0.25]) b.box('matte', '#f2e3c4', 0.05, 0.34, 0.05, x + s + q, ground + 0.16, z + k * 1.1);
    }
}

export function createChunk(materials, number, fine) {
    const variant = number + 6, b = new Batch(fine, true), rand = tex.random(900 + variant * 17), L = CHUNK;
    // ---- Pisos ----
    floor(b, 'road', '#ffffff', -3.4, 3.4, 0, 0, L, 4, 4);
    floor(b, 'walk', '#ffffff', 3.62, 6.9, 0.14, 0.14, L, 3.3, 3.2);
    floor(b, 'wall', '#b8483a', -5.4, -3.62, 0.03, 0.03, L, 4, 4); // ciclovia vermelha
    floor(b, 'deck', '#ffffff', -8, -5.4, 0.14, 0.14, L, 2.6, 1.6);
    floor(b, 'sand', '#ffffff', -13.2, -8, -0.3, -0.22, L, 5.2, 6);
    floor(b, 'sand', '#b98f68', -18.5, -13.2, -1.05, -0.3, L, 5.2, 6);
    floor(b, 'wall', '#7da05a', 6.9, 60, 0.05, 0.05, L, 1, 1);
    b.box('deck', '#8a6a5a', 0.1, 0.5, L, -8.02, -0.1, -L / 2);
    for (let i = 0; i < 24; i++) {
        const z = -(i + 0.5) * 2, c = i % 2 ? '#f6ead2' : '#e9dabd';
        b.round('matte', c, 0.24, 0.24, 1.97, 0.05, 3.51, 0.05, z); b.round('matte', c, 0.24, 0.24, 1.97, 0.05, -3.51, 0.05, z); b.box('matte', '#efe9dc', 0.2, 0.3, 2, -5.42, 0.05, z);
    }
    // ---- Pintura da pista ----
    const stripe = (x, z, w, d, color, y = 0.006) => b.add('paint', new THREE.PlaneGeometry(w, d), color, x, y, z, -Math.PI / 2);
    for (let z = 2.5; z < L; z += 4.8) for (const x of [-1.05, 1.05]) stripe(x, -z, 0.11, 2.2, '#fff1cc');
    for (const x of [-3.16, 3.16]) for (let i = 0; i < 12; i++) stripe(x, -(i + 0.5) * 4, 0.1, 4, '#ffc247');
    for (let z = 2; z < L; z += 4) stripe(-4.5, -z, 0.09, 1.9, '#ffc21a', 0.036);
    if (number === 1) crossing(b, -23);
    // ---- Lado da praia ----
    for (let i = 0; i < 24; i++) {
        const z = -i * 2;
        b.round('matte', '#4f3226', 0.16, 1.1, 0.16, 0.03, -7.85, 0.66, z);
        b.round('matte', '#6b4331', 0.2, 0.09, 2, 0.03, -7.85, 1.18, z - 1); b.box('matte', '#4f3226', 0.06, 0.07, 2, -7.85, 0.34, z - 1);
        for (const s of [-1, 1]) b.box('matte', '#5e3b2b', 0.06, 0.08, 1.24, -7.85, 0.72, z - 1 + s * 0.5, s * 0.64);
    }
    for (const z of [-21, -45]) b.at(-6.5, z, () => almond(b, rand, -6.5, z));
    for (const z of [-9, -33]) b.at(-5.75, z, () => palm(b, rand, -5.75 - rand() * 0.3, z, 5.6 + rand() * 1.3, -0.5 - rand() * 0.5));
    for (const z of [-3, -27]) b.at(-5.42, z, () => gullPost(b, -5.42, z));
    // Bancos compridos de madeira encostados no guarda-corpo.
    for (const z of [-15, -38]) {
        b.round('matte', '#8f452c', 0.56, 0.5, 6, 0.03, -7.4, 0.39, z); b.round('matte', '#a9573a', 0.64, 0.07, 6.1, 0.02, -7.4, 0.67, z);
        for (let k = 1; k < 12; k++) b.box('matte', '#5f2c1d', 0.02, 0.46, 0.025, -7.12, 0.39, z - 3 + k * 0.5);
    }
    // Restinga entre o deck e a areia.
    for (let i = 0; i < 18; i++) bush(b, rand, -8.7 - rand() * 1.1, -0.12, -(i + rand()) * 2.6, 0.45 + rand() * 0.4, null, 0.75);
    // Poucos guarda-sóis, para não tapar o reflexo do sol na água.
    for (let i = 0; i < 2; i++) parasol(b, -10.5 - rand() * 1.9, -8 - i * 24 - rand() * 5, i + variant);
    // ---- Lado do comércio ----
    for (let i = 0; i < 5; i++) b.at(7, -(i + 0.5) * 9.6, () => building(b, rand, -(i + 0.5) * 9.6, 8.7 + rand() * 0.5, variant * 5 + i));
    for (const z of [-9.6, -28.8, -48]) b.at(4.35, z, () => {
        b.round('matte', '#b5603a', 0.8, 0.6, 0.8, 0.06, 4.35, 0.42, z);
        bush(b, rand, 4.35, 0.95, z, 0.52, '#ff6a8a'); bush(b, rand, 4.2, 0.84, z + 0.22, 0.34, '#ffc247');
    });
    wiring(b, L, 24);
    tower(b, 21, -12 - rand() * 6, 9 + number % 3, ['#8fb0d8', '#d9b48c', '#9cc4bd'][number % 3]);
    if (number % 2 === 0) tower(b, 24, -36, 7 + number, '#c9d3dc');
    for (const z of [-14, -38]) b.at(5, z, () => papelPicado(b, z));
    return b.build(materials);
}

// ---- Mar, espuma e morros: uma vez só, não se repetem ----
export function createSea(scene) {
    // O mar gira junto com a avenida na esquina do restaurante: as contas dele são no espaço da avenida, com câmera, sol e avanço próprios.
    const own = { uEye: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3() }, uTurn: { value: new THREE.Vector2(1, 0) }, uTravel: { value: 0 } };
    const uniforms = { ...shared, ...own, uWaves: { value: tex.waves() } }, group = new THREE.Group();
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1500, 900, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
        uniforms,
        vertexShader: 'varying vec3 vWorld; void main() { vWorld = position + vec3(-500., -.72, -380.); gl_Position = projectionMatrix * modelViewMatrix * vec4(vWorld, 1.); }',
        fragmentShader: `${FOG}
            uniform vec3 uEye; uniform sampler2D uWaves, uSky; uniform float uTime, uTravel, uCurve, uFar, uDeep; uniform vec3 uPath, uGlint, uFoam; varying vec3 vWorld;
            void main() {
                vec2 p = vec2(vWorld.x, vWorld.z - uTravel);
                vec3 ray = vWorld - uEye; float d = length(ray); vec3 view = ray / d;
                vec3 a = texture2D(uWaves, p * .045 + uTime * vec2(.012, .02)).xyz * 2. - 1.;
                vec3 b = texture2D(uWaves, p * .13 - uTime * vec2(.03, .012)).xyz * 2. - 1.;
                vec3 c = texture2D(uWaves, p * .011 + uTime * .004).xyz * 2. - 1.;
                vec2 slope = (a.xy * .5 + b.xy * .38 + c.xy * .5) / (1. + d * .006);
                vec3 n = normalize(vec3(slope.x, 1.25, slope.y));
                float fresnel = .04 + .96 * pow(1. - max(dot(n, -view), 0.), 4.);
                vec3 r = reflect(view, n); r.y = abs(r.y) + .01; r = normalize(r);
                vec3 sky = textureLod(uSky, vec2(atan(skyDirection(r).z, skyDirection(r).x) * .15915494 + .5, asin(r.y) * .31830989 + .5), 0.).rgb;
                float shore = smoothstep(-75., -14., vWorld.x);
                vec3 deep = mix(vec3(.012, .11, .17), vec3(.05, .36, .36), shore * .9);
                deep = (deep + vec3(.06, .14, .11) * max(slope.x + .2, 0.)) * uDeep;
                vec3 color = mix(deep, sky * vec3(.46, .45, .56), clamp(fresnel, 0., .92));
                // Caminho de luz em linha com o sol, alargando perto da praia e quebrado em lampejos pelas ondas.
                vec2 look = normalize(ray.xz), low = normalize(uSun.xz);
                float off = low.x * look.y - low.y * look.x + slope.x * .05, near = 1. / (1. + d * .03);
                float path = exp(-pow(off / (.055 + .07 * near), 2.)) * step(0., dot(look, low));
                float ripple = texture2D(uWaves, p * vec2(.1, .34) + uTime * vec2(.02, .05)).y * .6 + texture2D(uWaves, p * vec2(.31, .9) - uTime * vec2(.04, .03)).y * .4;
                float glint = path * smoothstep(.5, .66, ripple + path * .06);
                color = mix(color, uPath, path * .6) + uGlint * glint * mix(.55, 1., near);
                // Não há mar debaixo da rua: nas descidas a pista fica abaixo da água e seria coberta por ela.
                float ahead = max(0., -vWorld.z), side = vWorld.x - uCurve * ahead * ahead / (1. + ahead * .012), land = smoothstep(-14., 10., side);
                if (side > -12. && ahead < uFar) discard;
                // Mar mexido do Gravatá: linhas de onda quebrando uma atrás da outra até a areia.
                float crest = 0., calm = 1. / (1. + d * .007), bend = (texture2D(uWaves, vec2(p.y * .006, .3)).x - .5) * 16. + (texture2D(uWaves, p * .05).x - .5) * 5.;
                float lace = smoothstep(.3, .62, texture2D(uWaves, p * .16 + uTime * .01).x * .6 + texture2D(uWaves, p * .41).y * .4);
                for (int i = 0; i < 4; i++) {
                    float phase = fract(float(i) * .25 + uTime * .022), behind = -23. - 52. * (1. - phase) + bend - side;
                    float gap = smoothstep(.36, .56, texture2D(uWaves, vec2(p.y * .011 + float(i) * .37, .7)).y);
                    crest += smoothstep(-.5, .1, behind) * (smoothstep(1.6, .2, behind) + smoothstep(8., 0., behind) * lace * .6) * gap * smoothstep(0., .2, phase) * smoothstep(1., .9, phase);
                }
                color = mix(color, uFoam * .85, clamp(crest, 0., 1.) * calm * .85);
                gl_FragColor = vec4(mix(applyHaze(color, ray * .45), applyHaze(color, ray * 6.), land), 1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    }));
    sea.frustumCulled = false; group.add(sea); scene.add(group);

    const strip = new THREE.PlaneGeometry(1, 1, 24, 90), p = strip.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, -22 + (p.getX(i) + 0.5) * 8, 0, 16 - (p.getY(i) + 0.5) * 290);
    const foam = new THREE.Mesh(strip, new THREE.ShaderMaterial({
        uniforms, transparent: true, depthWrite: false,
        vertexShader: `${BEND} uniform vec3 uEye; varying vec3 vRay; varying vec2 vShore;
            void main() {
                vShore = vec2(position.x, position.z - uTravel);
                vec4 p = vec4(position, 1.); p.y = position.x < -18.5 ? -.69 : mix(-1.0, -.36, (position.x + 18.5) / 5.3) + .05;
                p.y = max(p.y, -.69); p = bendWorld(p); vRay = p.xyz - uEye; gl_Position = projectionMatrix * modelViewMatrix * p;
            }`,
        fragmentShader: `${FOG} uniform sampler2D uWaves; uniform float uTime, uDeep; uniform vec3 uFoam; varying vec3 vRay; varying vec2 vShore;
            void main() {
                float n = texture2D(uWaves, vShore * vec2(.09, .05)).x + texture2D(uWaves, vShore * .21 + uTime * .02).y - 1.;
                float edge = -15.3 + sin(uTime * .7 + vShore.y * .05) * .5 + n * 1.5;
                float wet = smoothstep(edge + .05, edge - .25, vShore.x);
                float line = smoothstep(.6, 0., abs(vShore.x - edge + .25));
                float roll = 0.;
                for (int i = 0; i < 2; i++) { float c = edge - 1.8 - float(i) * 2.1 - sin(uTime * .5 + float(i) * 2.) * .5 + n; roll += smoothstep(.42, 0., abs(vShore.x - c)) * .8; }
                float lace = smoothstep(.35, .62, texture2D(uWaves, vShore * .33).x + n * .2);
                float foam = clamp(line + roll * (.45 + lace), 0., 1.);
                vec3 color = mix(vec3(.13, .40, .38) * min(uDeep, 1.2), uFoam, foam);
                float fade = smoothstep(-22., -19., vShore.x);
                gl_FragColor = vec4(applyHaze(color, vRay), max(foam * .95, wet * .5) * fade);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    }));
    foam.frustumCulled = false; foam.renderOrder = 2; group.add(foam); group.matrixAutoUpdate = false;
    return { group, ...own };
}

// Material do fundo: não acompanha a curva da pista e tem névoa própria, mais leve que a que esconde o fim da rua.
function backdrop(material) {
    const base = material.onBeforeCompile;
    material.onBeforeCompile = shader => {
        base(shader); shader.vertexShader = shader.vertexShader.replace('bendWorld(modelMatrix * mvPosition)', '(modelMatrix * mvPosition)');
        shader.fragmentShader = shader.fragmentShader.replace(/gl_FragColor\.rgb = applyHaze[^\n]*\n[^\n]*uFar[^\n]*\n/, 'gl_FragColor.rgb = applyHaze(gl_FragColor.rgb, vRay * .62);\n');
    };
    material.customProgramCacheKey = () => 'hills';
}

// Fundo de cada sentido: group.children[0] na ida, [1] na volta.
export function createHills(scene) {
    const group = new THREE.Group(), going = new THREE.Group(), coming = new THREE.Group(); group.add(going, coming); scene.add(group);
    const noise = tex.tileNoise(301, 4, 5), material = worldMaterial(new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true }));
    backdrop(material);
    const ridge = (to, x, z, w, d, h, seed) => {
        const g = new THREE.PlaneGeometry(w, d, 70, 22).rotateX(-Math.PI / 2), p = g.attributes.position, colors = [], low = new THREE.Color('#2f5a3a'), high = new THREE.Color('#6f8a4c');
        for (let i = 0; i < p.count; i++) {
            const u = p.getX(i) / w + 0.5, v = p.getZ(i) / d + 0.5, mask = Math.pow(Math.sin(u * Math.PI), 0.7) * Math.sin(v * Math.PI);
            const n = noise(u * 0.9 + seed, v * 0.5 + seed * 2), y = h * mask * (0.25 + n * 1.25);
            p.setY(i, y); const c = low.clone().lerp(high, noise(u * 4, v * 4)); colors.push(c.r, c.g, c.b);
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); g.computeVertexNormals();
        const m = new THREE.Mesh(g, material); m.position.set(x, -1.5, z); to.add(m);
    };
    // Ida: a cidade no fim da praia e uma serra baixa do outro lado da água.
    ridge(going, 110, -330, 260, 90, 24, 0.13); ridge(going, -330, -430, 400, 70, 15, 0.37);
    const rand = tex.random(412), windows = tex.farWindows();
    const far = worldMaterial(new THREE.MeshStandardMaterial({ map: windows, emissiveMap: windows, emissive: '#ffffff', emissiveIntensity: 0.12, roughness: 0.9, vertexColors: true }));
    backdrop(far);
    const b = new Batch(false);
    for (let i = 0; i < 20; i++) { const w = 9 + rand() * 7, h = 12 + rand() * 30 * Math.min(1, 0.3 + i * 0.07); b.box('far', ['#f2efe8', '#cfdbe6', '#e6cfb8', '#c8d6d2'][i % 4], w, h, 10, -14 + i * 7, h / 2 - 1.5, -225 - rand() * 45); }
    going.add(b.build({ far })); going.children.at(-1).children.forEach(m => { m.castShadow = m.receiveShadow = false; });
    // Volta: o morro verde que desce até a água, com as pedras logo depois da ponta.
    ridge(coming, 62, -250, 210, 90, 46, 0.61); ridge(coming, -2, -215, 82, 50, 21, 0.24);
    const stone = new Batch(false);
    for (let i = 0; i < 16; i++) {
        const t = i / 15, r = 1.2 + rand() * 1.6 + Math.sin(t * Math.PI) * 1.8, g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
        for (let k = 0; k < p.count; k++) { const n = 0.8 + 0.4 * noise(p.getX(k) * 0.31 + i * 0.17, p.getY(k) * 0.31 + p.getZ(k) * 0.2); p.setXYZ(k, p.getX(k) * n, p.getY(k) * n, p.getZ(k) * n); }
        g.computeVertexNormals(); stone.add('rock', g, ['#8a7460', '#6f6257', '#a08a70'][i % 3], -62 + t * 22, -0.9, -200 + rand() * 7, 0, rand() * 6, 0, r * 1.5, r * 0.75, r);
    }
    const rocks = stone.build({ rock: material }); rocks.children[0].castShadow = false; coming.add(rocks);
    return group;
}

// ---- Objetos de jogo: um modelo por tipo, na origem, com a frente voltada para a câmera ----
// only: monta só estes tipos.
export function createObjects(materials, fine, only) {
    let b;
    const x = 0, z = 0;
    const coin = () => {
        const y = 0, turn = 0;
        for (const s of [0, Math.PI]) b.add('coin', new THREE.CircleGeometry(0.3, 28), '#ffffff', x + Math.sin(turn + s) * 0.045, y, z + Math.cos(turn + s) * 0.045, 0, turn + s, 0);
        b.add('metal', new THREE.TorusGeometry(0.31, 0.055, 10, 32), '#ffb52e', x, y, z, 0, turn, 0);
    };
    // Cacto em vaso de barro.
    const cactus = () => {
        const part = (r, len, px, py, rz = 0) => {
            b.add('matte', new THREE.CapsuleGeometry(r, len, 8, 20), '#3f9a4a', px, py, z, 0, 0, rz);
            for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; b.add('matte', new THREE.CapsuleGeometry(r * 0.17, len, 3, 6), '#66bd58', px + Math.cos(a) * r * 0.94 * Math.cos(rz), py + Math.cos(a) * r * 0.94 * Math.sin(rz), z + Math.sin(a) * r * 0.94, 0, 0, rz); }
        };
        b.add('matte', new THREE.CylinderGeometry(0.48, 0.36, 0.5, 24), '#c8633a', x, 0.25, z); b.add('matte', new THREE.TorusGeometry(0.48, 0.07, 10, 28), '#dd7a4c', x, 0.5, z, Math.PI / 2);
        part(0.29, 1.15, x, 1.25); part(0.15, 0.3, x - 0.42, 1.05, Math.PI / 2); part(0.15, 0.5, x - 0.66, 1.33); part(0.15, 0.3, x + 0.42, 1.3, Math.PI / 2); part(0.15, 0.4, x + 0.66, 1.56);
        for (const [fx, fy, r] of [[0, 2.14, 0.14], [-0.66, 1.75, 0.09], [0.66, 1.93, 0.09]]) {
            for (let k = 0; k < 6; k++) b.add('matte', new THREE.SphereGeometry(r * 0.62, 10, 8), '#ff4d8d', x + fx + Math.cos(k * 1.05) * r * 0.75, fy, z + Math.sin(k * 1.05) * r * 0.75, 0, 0, 0, 1, 0.6, 1);
            b.add('matte', new THREE.SphereGeometry(r * 0.5, 10, 8), '#ffd75a', x + fx, fy + 0.03, z);
        }
    };
    // Cavalete de bambu: pular.
    const barrier = () => {
        const cane = (len, px, py, pz, rx, ry, rz, r = 0.055) => b.add('gloss', new THREE.CylinderGeometry(r, r, len, 12), '#e0b04a', px, py, pz, rx, ry, rz);
        for (const s of [-1, 1]) { cane(1.05, x + s * 0.74, 0.5, z + 0.14, -0.28, 0, 0); cane(1.05, x + s * 0.74, 0.5, z - 0.14, 0.28, 0, 0); }
        for (const y of [0.36, 0.84]) { cane(1.8, x, y, z + 0.1, 0, 0, Math.PI / 2); for (let k = 0; k < 5; k++) b.add('gloss', new THREE.TorusGeometry(0.057, 0.012, 6, 16), '#a87422', x - 0.72 + k * 0.36, y, z + 0.1, 0, Math.PI / 2, 0); }
        for (let k = 0; k < 6; k++) b.box('matte', k % 2 ? '#fff2d4' : '#e2412c', 0.28, 0.34, 0.035, x - 0.7 + k * 0.28, 0.6, z + 0.15);
    };
    // Food truck de sushi: desviar.
    const van = () => {
        const back = z;
        b.round('gloss', '#e2412c', 1.72, 1.95, 3.5, 0.16, x, 1.42, back - 1.75);
        b.round('gloss', '#fff0d2', 1.76, 0.42, 3.54, 0.1, x, 0.86, back - 1.75);
        b.round('gloss', '#b82a20', 1.66, 0.14, 3.3, 0.06, x, 2.44, back - 1.75);
        b.box('matte', '#2b1a1c', 1.5, 0.3, 3.3, x, 0.42, back - 1.75);
        b.round('matte', '#5a1a18', 1.4, 0.86, 0.05, 0.06, x, 1.72, back + 0.0);
        b.add('glass', new THREE.PlaneGeometry(1.2, 0.5), '#ffffff', x, 1.86, back + 0.03);
        b.add('sign', signPlane(7, 1.3, 0.34), '#ffffff', x, 1.42, back + 0.035);
        b.round('metal', '#d8d2c8', 1.74, 0.16, 0.16, 0.05, x, 0.44, back + 0.03);
        for (const s of [-1, 1]) {
            b.add('glow', new THREE.SphereGeometry(0.1, 12, 10), '#ff4a2c', x + s * 0.68, 0.86, back + 0.02, 0, 0, 0, 1, 1, 0.5);
            for (const wz of [-0.75, -2.75]) { b.add('matte', new THREE.CylinderGeometry(0.36, 0.36, 0.26, 24), '#1c1a20', x + s * 0.74, 0.36, back + wz, 0, 0, Math.PI / 2); b.add('metal', new THREE.CylinderGeometry(0.18, 0.18, 0.28, 16), '#d8d2c8', x + s * 0.74, 0.36, back + wz, 0, 0, Math.PI / 2); }
        }
        // Sushi gigante no teto.
        b.add('matte', new THREE.CapsuleGeometry(0.36, 0.75, 8, 20), '#fffaf0', x, 2.78, back - 1.6, Math.PI / 2, 0, 0, 1.15, 1, 0.8);
        b.add('gloss', new THREE.CapsuleGeometry(0.37, 0.95, 8, 20), '#ff7a45', x, 3.03, back - 1.6, Math.PI / 2, 0, 0, 1.15, 1, 0.5);
        for (let k = 0; k < 5; k++) b.add('matte', new THREE.TorusGeometry(0.37, 0.022, 6, 20, Math.PI), '#ffd0ae', x, 3.03, back - 1.0 - k * 0.3, 0, 0.3, 0, 1.17, 0.52, 1);
        b.add('matte', new THREE.CylinderGeometry(0.44, 0.44, 0.26, 24), '#1d2b22', x, 2.9, back - 1.6, Math.PI / 2, 0, 0, 1.02, 1, 0.82);
    };
    // Portal de bambu com cortina noren: deslizar por baixo.
    const arch = () => {
        for (const s of [-1, 1]) { b.add('gloss', new THREE.CylinderGeometry(0.075, 0.085, 2.95, 12), '#c8352b', x + s * 0.88, 1.47, z); b.add('matte', new THREE.CylinderGeometry(0.13, 0.15, 0.22, 12), '#2b1a1c', x + s * 0.88, 0.11, z); }
        b.round('gloss', '#c8352b', 2.2, 0.16, 0.2, 0.05, x, 2.72, z); b.round('matte', '#2b1a1c', 2.45, 0.12, 0.3, 0.05, x, 2.92, z);
        for (let k = 0; k < 4; k++) {
            b.box('matte', k % 2 ? '#fff2d4' : '#26304f', 0.415, 1.3, 0.03, x - 0.645 + k * 0.43, 1.99, z + 0.02);
            // Seta para baixo em cada pano.
            const c = k % 2 ? '#26304f' : '#fff2d4', ax = x - 0.645 + k * 0.43;
            b.box('matte', c, 0.07, 0.42, 0.012, ax, 2.05, z + 0.042);
            for (const s of [-1, 1]) b.box('matte', c, 0.07, 0.25, 0.012, ax + s * 0.075, 1.84, z + 0.042, 0, 0, s * -0.75);
        }
    };
    // Buraco: pular. Borda clara e faixas de aviso com cor própria (hazard), para aparecer até na sombra entre dois food trucks.
    const hole = () => {
        const rim = [[-.95, .1], [-.64, .04], [-.42, -.13], [-.05, .03], [.2, -.08], [.48, .12], [.87, .03], [.78, .4], [1, .66], [.78, .88], [.9, 1.25], [.56, 1.39], [.3, 1.28], [0, 1.54], [-.24, 1.33], [-.64, 1.45], [-.82, 1.12], [-1, .93], [-.82, .58]];
        const flat = (material, wide, deep, color, y) => {
            // Encolhe em direção à borda de perto: sobra parede à mostra no fundo, e o buraco parece fundo.
            const shape = new THREE.Shape(rim.map(([px, pz]) => new THREE.Vector2(px * wide, pz * deep + (1 - deep) * 0.1)));
            b.add(material, new THREE.ShapeGeometry(shape), color, x, y, z, -Math.PI / 2);
        };
        flat('hazard', 1.06, 1.08, '#fff0cf', 0.012); flat('hazard', 0.94, 0.95, '#a8401f', 0.018); flat('hazard', 0.92, 0.82, '#4a160f', 0.024); flat('hazard', 0.9, 0.7, '#050203', 0.03);
        rim.forEach(([px, pz], i) => b.add('matte', new THREE.DodecahedronGeometry(0.07 + (i % 3) * 0.02), i % 2 ? '#fff0d2' : '#d9b48c', x + px * 1.05, 0, z - pz * 1.08, i, i * 2, 0, 1.2, 0.6, 1));
        // Faixa zebrada no chão, antes do buraco.
        for (let k = 0; k < 8; k++) {
            const sx = x - 0.98 + k * 0.245, stripe = new THREE.Shape([[0, 0], [0.245, 0], [0.245, 0.6], [0, 0.6]].map(([px, py]) => new THREE.Vector2(px, py)));
            b.add('hazard', new THREE.ShapeGeometry(stripe), k % 2 ? '#1a1014' : '#ffc21a', sx, 0.014, z + 0.92, -Math.PI / 2);
        }
        // Balizas acesas nos cantos: o sinal alto que se vê de longe.
        for (const s of [-1, 1]) for (const [pz, size] of [[0.24, 1], [-1.62, 0.9]]) {
            const px = x + s * 0.94;
            b.box('matte', '#2b1a1c', 0.24, 0.06, 0.24, px, 0.03, z + pz);
            for (let k = 0; k < 4; k++) b.add('hazard', new THREE.CylinderGeometry(0.08, 0.08, 0.2 * size, 12), k % 2 ? '#1a1014' : '#ffd028', px, (0.16 + k * 0.2) * size, z + pz);
            b.add('hazard', new THREE.SphereGeometry(0.16, 14, 10), '#fff07a', px, 0.98 * size, z + pz);
        }
    };
    // Pimenta-malagueta gigante, balançando no ar.
    const pepper = () => {
        const profile = [[0.001, -0.62], [0.035, -0.55], [0.08, -0.4], [0.125, -0.2], [0.165, 0.02], [0.185, 0.2], [0.17, 0.32], [0.1, 0.38], [0.001, 0.39]].map(([r, h]) => new THREE.Vector2(r, h));
        const bend = geometry => { const p = geometry.attributes.position; for (let i = 0; i < p.count; i++) { const h = 0.4 - p.getY(i); p.setX(i, p.getX(i) + h * h * 0.34 - 0.1); } geometry.computeVertexNormals(); return geometry; };
        b.add('gloss', bend(new THREE.LatheGeometry(profile, 24)), '#f0121a', x, 0, z);
        b.add('matte', new THREE.SphereGeometry(0.16, 16, 10), '#2f9438', x - 0.1, 0.37, z, 0, 0, 0, 1, 0.5, 1);
        b.add('matte', new THREE.CapsuleGeometry(0.035, 0.2, 6, 10), '#4fae3f', x - 0.14, 0.52, z, 0, 0, 0.4);
    };
    const pools = {};
    for (const [kind, make, max] of [['coin', coin, 60], ['cactus', cactus, 8], ['barrier', barrier, 14], ['van', van, 24], ['arch', arch, 14], ['hole', hole, 10], ['pepper', pepper, 2]]) if (!only || only.includes(kind)) { b = new Batch(fine); make(); pools[kind] = b.instances(materials, max); }
    return pools;
}

// Quem espera a entrega, dos dois lados da rua, de braços para o alto e virado para o mascote.
function crowd(materials, list, chefs) {
    const b = new Batch();
    // look: o que muda em quem tem feição própria (bermuda, barba, cabelo comprido, boné...).
    for (const [x, z, height, shirt, hair, look = {}] of list) {
        const skin = look.skin || '#e0a47c', w = look.wide || 1, pants = look.pants || (chefs ? '#3a3f4d' : '#3f5f86'), u = height / 1.8, turn = Math.atan2(x, 9 + z) * 0.6, c = Math.cos(turn), s = Math.sin(turn);
        const put = (geometry, color, px, py, pz, sx = 1, sy = 1, sz = 1) => b.add('matte', geometry, color, x + (px * c - pz * s) * u, py * u, z + (-px * s - pz * c) * u, 0, 0, 0, u * sx, u * sy, u * sz);
        for (const q of [-1, 1]) {
            put(new THREE.CapsuleGeometry(0.1, 0.5, 4, 10), look.short ? skin : pants, q * 0.12 * w, 0.38, 0, look.short ? 0.72 : 1, 1, look.short ? 0.72 : 1); put(new THREE.SphereGeometry(0.12, 12, 8), look.shoes || '#5a3426', q * 0.12, 0.07, 0.05, 1, 0.6, 1.3);
            if (look.short) put(new THREE.CylinderGeometry(0.12, 0.135, 0.34, 12), pants, q * 0.115 * w, 0.66, 0);
            if (look.dog) { put(new THREE.CapsuleGeometry(0.055, 0.3, 4, 10), shirt, q * 0.21, 1.06, 0.14); put(new THREE.SphereGeometry(0.07, 10, 8), skin, q * 0.13, 1, 0.3); }
            else { put(new THREE.CapsuleGeometry(0.062, 0.42, 4, 10), look.tee ? skin : shirt, q * 0.3 * w, 1.5, 0); put(new THREE.SphereGeometry(0.09, 12, 10), shirt, q * 0.27 * w, 1.27, 0); put(new THREE.SphereGeometry(0.085, 12, 10), skin, q * 0.3 * w, 1.82, 0); }
            put(new THREE.SphereGeometry(0.026, 8, 6), '#2b1a1c', q * 0.08, 1.63, 0.2);
        }
        put(new THREE.CapsuleGeometry(0.23, 0.36, 6, 16), shirt, 0, 1.02, 0, w, 1, w); put(new THREE.SphereGeometry(0.215, 18, 14), skin, 0, 1.6, 0);
        put(new THREE.SphereGeometry(0.235, 18, 10, 0, Math.PI * 2, 0, 1.5), hair, 0, 1.64, -0.035); put(new THREE.SphereGeometry(0.05, 10, 8), '#c8433a', 0, 1.52, 0.19, 1.2, 0.5, 0.6);
        if (look.beard) put(new THREE.SphereGeometry(0.222, 18, 10, 0, Math.PI * 2, 1.95, 1.2), look.beard, 0, 1.605, 0.012);
        if (look.long) { // cabelo comprido e ondulado, atrás e dos lados do rosto
            for (const q of [-1, 1]) for (let k = 0; k < 4; k++) put(new THREE.SphereGeometry(0.1, 10, 8), hair, q * (0.19 + (k % 2) * 0.035), 1.6 - k * 0.115, -0.03, 0.8, 1, 0.9);
            put(new THREE.SphereGeometry(0.2, 12, 10), hair, 0, 1.42, -0.12, 1, 1.35, 0.6);
        }
        if (look.fringe) for (const q of [-1, 0, 1]) put(new THREE.SphereGeometry(0.085, 10, 8), hair, q * 0.1, 1.76, 0.14, 1, 0.7, 0.8);
        if (look.cap) { put(new THREE.SphereGeometry(0.245, 18, 10, 0, Math.PI * 2, 0, 1.45), look.cap, 0, 1.67, 0); put(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 16), look.cap, 0, 1.71, 0.2, 1, 1, 1.1); }
        if (look.chain) { // correntinha em U, encostada no peito, com uma cruz
            for (let k = -8; k <= 8; k++) {
                const t = k / 8, px = t * 0.13, py = 1.36 - (1 - t * t) * 0.17, r = 0.23 * w * Math.sqrt(1 - Math.pow(Math.max(0, py - 1.2) / 0.23, 2));
                put(new THREE.SphereGeometry(0.014, 6, 5), look.chain, px, py, Math.sqrt(r * r - px * px) + 0.006);
            }
            put(new THREE.SphereGeometry(0.02, 8, 6), look.chain, 0, 1.135, 0.23 * w + 0.01, 0.6, 2.2, 0.6); put(new THREE.SphereGeometry(0.02, 8, 6), look.chain, 0, 1.15, 0.23 * w + 0.01, 1.6, 0.6, 0.6);
        }
        if (look.dog) { // cachorrinho no colo
            put(new THREE.SphereGeometry(0.15, 12, 10), look.dog, 0, 1.12, 0.3, 1, 1, 0.9); put(new THREE.SphereGeometry(0.115, 12, 10), look.dog, 0.04, 1.3, 0.36);
            for (const q of [-1, 1]) { put(new THREE.ConeGeometry(0.04, 0.09, 8), look.dog, 0.04 + q * 0.07, 1.41, 0.35); put(new THREE.SphereGeometry(0.016, 6, 5), '#2b1a1c', 0.04 + q * 0.04, 1.32, 0.465); }
            put(new THREE.SphereGeometry(0.022, 6, 5), '#2b1a1c', 0.04, 1.285, 0.475);
        }
        if (chefs && !look.owner) { put(new THREE.CylinderGeometry(0.19, 0.17, 0.2, 16), '#fffaf0', 0, 1.88, 0); put(new THREE.SphereGeometry(0.24, 16, 10), '#fffaf0', 0, 2.02, 0, 1, 0.55, 1); }
    }
    return b.build(materials);
}

// Chegada na casa da família: portal torii com letreiro, lanternas e a turma esperando.
export function createGate(materials) {
    const b = new Batch(), root = new THREE.Group(), people = [[-2.9, -6.6, 1.8, '#3fa9c9', '#3b2a20'], [-3, -5.2, 1.15, '#f6c04d', '#6b4a2f'], [-2.8, -3.6, 1.65, '#d9668a', '#2b1a14'], [2.9, -6.3, 1.1, '#e2412c', '#2b211c'], [2.9, -4.9, 1.75, '#58a83e', '#554033'], [3, -3.3, 1.6, '#7b4fc0', '#8a5a34']];
    const groups = [0, 1].map(k => crowd(materials, people.filter((_, i) => i % 2 === k), false));
    for (const s of [-1, 1]) {
        b.add('gloss', new THREE.CylinderGeometry(0.24, 0.3, 6.2, 20), '#d23a26', s * 3.9, 3.1, 0, 0, 0, s * 0.035); b.add('matte', new THREE.CylinderGeometry(0.42, 0.48, 0.6, 20), '#2b1a1c', s * 4, 0.3, 0);
        for (let k = 0; k < 3; k++) lantern(b, s * (1.6 + k * 0.85), 4.05 - (k % 2) * 0.25, 0, k % 2 ? '#ffe2a8' : '#ff5a3c', 1.4);
    }
    b.round('gloss', '#d23a26', 8.6, 0.34, 0.4, 0.08, 0, 4.85, 0);
    for (let k = -6; k <= 6; k++) { b.round('gloss', '#d23a26', 0.86, 0.36, 0.62, 0.05, k * 0.82, 6.15 + k * k * 0.014, 0, 0, 0, k * 0.034); b.round('matte', '#2b1a1c', 0.88, 0.16, 0.84, 0.04, k * 0.84, 6.42 + k * k * 0.015, 0, 0, 0, k * 0.036); }
    b.round('matte', '#3a1512', 5, 0.98, 0.2, 0.05, 0, 5.47, 0.06); for (const s of [0, 1]) b.add('sign', signPlane(8, 4.7, 0.78), '#ffffff', 0, 5.47, s ? -0.06 : 0.18, 0, s * Math.PI, 0);
    for (let i = 0; i < 12; i++) for (let j = 0; j < 3; j++) b.add('paint', new THREE.PlaneGeometry(0.566, 0.5), (i + j) % 2 ? '#fff6e4' : '#2b1a1c', -3.11 + i * 0.566, 0.008, 0.5 - j * 0.5, -Math.PI / 2);
    root.add(b.build(materials), ...groups);
    return { root, cheer: time => cheer(groups, time) };
}
const cheer = (groups, time) => groups.forEach((g, k) => { g.position.y = Math.abs(Math.sin(time * 6 + k * 1.6)) * 0.16; });

// A esquina e a transversal do restaurante. Origem na parada, rua para -Z; +x é o lado de dentro da curva.
export function createCorner(materials, fine) {
    const b = new Batch(fine), far = new Batch(fine), rand = tex.random(4711), lawn = '#7da05a', root = new THREE.Group();
    const local = (x, s) => [END.s - s, STREET + END.x - x]; // da avenida para cá
    // Ponto a "side" metros à direita de quem anda no traçado.
    const beside = (u, side) => { const p = cornerAt(u); return [...local(p.x + Math.cos(p.angle) * side, p.s - Math.sin(p.angle) * side), p.angle]; };
    const arc = side => Array.from({ length: 31 }, (_, i) => beside(i / 30 * TURN, side).slice(0, 2));
    const area = (material, color, points, y, scale) => {
        const g = new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)))), uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * scale, uv.getY(i) * scale);
        b.add(material, g, color, 0, y, 0, -Math.PI / 2);
    };
    const edge = STREET + END.x; // a linha do meio da avenida
    // Pisos: asfalto com a boca arredondada, calçada por dentro da curva, calçada do outro lado e grama.
    area('road', '#ffffff', [local(3.05, 0), ...arc(3.4), [3.4, -4.6], [-3.5, -4.6], [-3.5, edge - 3.05]], 0, 0.25);
    area('wall', lawn, [...arc(6.8), [6.8, -11], [END.s, -11]], 0.05, 1);
    b.add('wall', new THREE.PlaneGeometry(110, 70), lawn, 0, 0.03, -46, -Math.PI / 2);
    const strip = (from, to, count, place) => {
        const g = new THREE.PlaneGeometry(1, 1, 1, count), p = g.attributes.position, uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) { const along = from + (0.5 - p.getY(i)) * (to - from), side = p.getX(i) < 0 ? 3.62 : 6.9, [x, z] = place(along, side); p.setXYZ(i, x, 0.14, z); uv.setXY(i, side / 3.3, along / 3.2); }
        return g;
    };
    const near = strip(0, TURN + STREET + 4.6, 60, beside); near.computeVertexNormals(); flipDown(near); b.add('walk', near, '#ffffff');
    const other = strip(0, edge - 3.5 + 4.6, 4, (along, side) => [-side, edge - 3.5 - along]); other.computeVertexNormals(); flipDown(other); b.add('walk', other, '#ffffff');
    // Meio-fio e pintura.
    const curb = (x, z, angle, i) => b.round('matte', i % 2 ? '#f6ead2' : '#e9dabd', 0.24, 0.24, 1, 0.05, x, 0.05, z, 0, angle, 0);
    for (let i = 0, u = 0.5; u < TURN + STREET + 4.4; i++, u++) { const [x, z, a] = beside(u, 3.51); curb(x, z, Math.PI / 2 - a, i >> 1); }
    for (let i = 0, z = edge - 4; z > -4.4; i++, z--) curb(-3.51, z, 0, i >> 1);
    const stripe = (x, z, w, d, color, turn = 0) => b.add('paint', new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), color, x, 0.006, z, 0, turn);
    for (let u = 2.5; u < TURN + STREET + 2; u += 4.8) for (const side of [-1.05, 1.05]) { const [x, z, a] = beside(u, side); stripe(x, z, 0.11, 2.2, '#fff1cc', Math.PI / 2 - a); }
    for (let u = 0.5; u < TURN + STREET + 4; u++) { const [x, z, a] = beside(u, 3.16); stripe(x, z, 0.1, 1.04, '#ffc247', Math.PI / 2 - a); }
    stripe(-3.16, (edge - 3.5 - 4.4) / 2, 0.1, edge - 3.5 + 4.4, '#ffc247');
    // Lojas dos dois lados; as de lá são as mesmas, giradas meia volta.
    building(b, rand, 22.2, 9.1, 9); building(b, rand, 12.9, 9.1, 16);
    [edge - 11.2, edge - 20.8, edge - 30.4].forEach((z, i) => building(far, rand, -z, 9.1, [12, 20, 3][i]));
    for (const y of [2, 5.15]) for (const x of [-8.4, -11.4]) windowUnit(b, rand, x, y, edge - 6.62, 1, 1.35, 1, '#26304f');
    const pot = (x, z) => { b.round('matte', '#b5603a', 0.8, 0.6, 0.8, 0.06, x, 0.42, z); bush(b, rand, x, 0.95, z, 0.52, '#ff6a8a'); bush(b, rand, x - 0.15, 0.84, z + 0.22, 0.34, '#ffc247'); };
    pot(4.35, 17.5); pot(4.35, 8); for (const k of [16, 25.6, 35.2]) pot(-4.35, edge - k);
    // Pracinha no canto de dentro da curva.
    for (const [u, side] of [[6, 9.4], [14, 10.6], [22, 10.2]]) { const [x, z] = beside(u, side); almond(b, rand, x, z); }
    for (let i = 0; i < 12; i++) { const [x, z] = beside(2 + i * 2.1, 7.5); bush(b, rand, x, 0.2, z, 0.5, i % 2 ? '#ff6a8a' : '#ffc247', 0.8); }
    // Fundo: verde ao lado do quintal e prédios por trás do restaurante.
    for (let i = 0; i < 7; i++) bush(b, rand, -11.4 - rand() * 1.5, 0.2, 6 - i * 2.2, 0.9, i % 2 ? '#ff6a8a' : null, 0.8);
    almond(b, rand, -13.5, 4); almond(b, rand, -13, -5);
    tower(b, 15, -34, 9, '#d9b48c'); tower(b, -17, -30, 7, '#8fb0d8'); tower(b, -1, -52, 11, '#9cc4bd');
    const turned = far.build(materials); turned.rotation.y = Math.PI;
    root.add(b.build(materials), turned);
    return root;
}
// Deixa a face de um piso virada para cima, qualquer que seja o sentido em que foi montado.
function flipDown(g) {
    if (g.attributes.normal.getY(0) > 0) return;
    const i = g.index.array; for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]];
    g.computeVertexNormals();
}

// Chegada na volta: a fachada do Sushinachos do Gravatá fecha o fim da rua, de frente para quem corre.
// Medidas como se vê na tela (x para a direita, +z para a rua). As voltas são espelhadas no CSS, então o grupo é espelhado aqui.
export function createRestaurant(materials) {
    const b = new Batch(), root = new THREE.Group(), L = -6.6, R = 5.5, mid = (L + R) / 2, W = R - L, lime = '#a4d62a', orange = '#ff7434', pink = '#d1338f', black = '#1d1a20';
    // Recorte da textura da fachada, em pixels.
    const pane = (x, y, z, w, h, u, v, uw, vh) => {
        const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (u + uv.getX(i) * uw) / 1024, 1 - (v + (1 - uv.getY(i)) * vh) / 1024);
        b.add('facade', g, '#ffffff', x, y, z);
    };
    // Calçada com a faixa tátil e o meio-fio.
    b.box('matte', '#b9b4ae', 18, 0.17, 4.4, 1.2, 0.085, 2.2); b.box('matte', '#b5564a', 18, 0.02, 0.42, 1.2, 0.18, 3.1); b.box('matte', '#f2ede2', 18, 0.2, 0.2, 1.2, 0.1, 4.45);
    b.box('matte', '#8a4a34', W, 0.06, 2, mid, 0.2, 0.9);
    // À esquerda, um respiro calçado e o prédio claro recuado, para o restaurante não se misturar com as lojas.
    b.box('matte', '#b9b4ae', 12, 0.12, 16, L - 6.3, 0.06, 7.9); b.round('wall', '#e9e4da', 12, 4.4, 5, 0.06, L - 7.4, 2.2, -4.2); b.round('wall', '#cfc8bb', 12.3, 0.25, 5.3, 0.05, L - 7.4, 4.5, -4.2);
    for (const x of [-3.2, -6.4, -9.6]) { b.box('matte', '#8b8f96', 1.5, 1.1, 0.08, L + x, 2.6, -1.68); b.box('glass', '#ffffff', 1.34, 0.94, 0.1, L + x, 2.6, -1.66); }
    b.box('wall', lime, 0.3, 1, 5.6, L - 0.45, 0.5, 1.6); b.round('matte', '#b5603a', 0.8, 0.6, 0.8, 0.06, L - 1.5, 0.42, 0.6);
    for (const [x, h, r] of [[0, 1.7, 0.13], [-0.28, 0.7, 0.09], [0.28, 0.9, 0.09]]) b.add('matte', new THREE.CapsuleGeometry(r, h, 4, 10), '#3f8a44', L - 1.5 + x, 0.75 + h / 2, 0.6);
    // Salão recuado e andar de vidro.
    pane(mid, 1.5, -1.5, W, 2.6, 0, 340, 1024, 420); b.box('matte', '#7a4028', W, 0.08, 1.7, mid, 0.2, -0.7); b.box('matte', '#1f7a4a', W, 0.34, 0.1, mid, 2.5, 0.02);
    for (const x of [L, R]) b.box('wall', pink, 0.14, 2.8, 1.6, x, 1.4, -0.75);
    pane(mid, 3.72, 0, W - 0.5, 1.75, 0, 0, 1024, 340);
    for (let k = 0; k <= 9; k++) b.box('metal', '#c9d2da', k % 3 ? 0.025 : 0.07, 1.75, 0.05, L + 0.25 + k * (W - 0.5) / 9, 3.72, 0.02);
    b.box('wall', '#d8cbb8', W - 0.4, 3.4, 0.2, mid, 4.1, -0.25);
    // Marquise amarela e platibanda laranja, com a moldura do letreiro na frente.
    b.round('gloss', '#ffce3a', W + 0.9, 0.34, 1.9, 0.05, mid, 2.83, 0.75);
    b.round('matte', orange, W + 0.4, 1.5, 0.5, 0.06, mid, 5.3, 0.3, 0.13); b.round('matte', '#ffce3a', 5.75, 1.84, 0.3, 0.05, 0, 5.4, 0.55, 0.13);
    b.add('facadeSign', new THREE.PlaneGeometry(5.5, 1.55), '#ffffff', 0, 5.4, 0.72, 0.13);
    for (let k = 0; k <= 4; k++) b.box('matte', '#26304f', 0.04, 0.75, 0.04, -2.8 + k * 1.4, 6.6, 0.3, 0.5);
    b.box('matte', '#26304f', 5.7, 0.045, 0.045, 0, 6.92, 0.48);
    // Bandeiras na marquise.
    pane(-1.5, 2.95, 1.74, 1.05, 0.7, 0, 760, 400, 264); pane(1.5, 2.95, 1.74, 1.05, 0.7, 420, 760, 401, 264);
    // Varanda: colunas, guarda-corpo, bancos, mesas amarelas e a mureta verde recortada.
    for (const x of [L + 0.1, -4.2, -1.9, 1.9, 3.7, R - 0.1]) b.box('matte', black, 0.09, 2.6, 0.09, x, 1.4, 1.6);
    for (const [x1, x2] of [[L + 0.1, -1.9], [1.9, R - 0.1]]) {
        const w = x2 - x1, x = (x1 + x2) / 2;
        for (const y of [0.72, 1.08]) b.box('matte', black, w, 0.05, 0.05, x, y, 1.6);
        b.round('matte', '#b9713c', w * 0.9, 0.07, 0.42, 0.02, x, 0.66, 1.15); for (const y of [0.88, 1.06]) b.round('matte', '#b9713c', w * 0.9, 0.12, 0.06, 0.02, x, y, 0.92);
        for (let k = 0; k <= 4; k++) for (const z of [0.95, 1.32]) b.box('matte', orange, 0.06, 0.48, 0.06, x + (k / 4 - 0.5) * w * 0.86, 0.42, z);
        b.box('matte', lime, w, 0.24, 0.2, x, 0.3, 1.82);
        for (let k = 0, n = Math.round(w / 0.3); k < n; k++) b.add('matte', new THREE.CylinderGeometry(0.15, 0.15, 0.2, 12), lime, x1 + (k + 0.5) * w / n, 0.42, 1.82, Math.PI / 2);
    }
    for (const x of [-5.6, -4.4, -3.2, 3.2, 4.4]) {
        for (const s of [-1, 1]) b.round('gloss', '#ffc81f', 0.2, 0.95, 0.75, 0.06, x + s * 0.42, 0.7, -0.75);
        b.round('matte', '#8a4a2a', 0.55, 0.06, 0.7, 0.02, x, 0.9, -0.75); lantern(b, x, 2.05, -0.3, x % 2 > 0 ? '#ffe2a8' : '#ff5a3c', 1);
    }
    b.round('gloss', '#22b3ac', 0.9, 0.07, 0.5, 0.02, -1.3, 0.95, 0.5); for (const s of [-1, 1]) b.box('gloss', '#22b3ac', 0.07, 0.75, 0.4, -1.3 + s * 0.38, 0.58, 0.5);
    for (const s of [-1, 1]) b.box('matte', '#c8303c', 0.16, 0.02, 1.5, s * 1.35, 0.24, 1.2, 0, s * 0.35);
    // Quintal rosa: cactos, balanço laranja e varal de lâmpadas.
    b.box('wall', pink, 4.2, 3.5, 0.2, R + 2.1, 1.5, -0.1); b.box('wall', lime, 4.2, 0.14, 0.3, R + 2.1, 3.28, -0.05); b.round('wall', lime, 0.55, 4.1, 0.8, 0.05, R + 4.2, 1.7, 0.2); b.box('matte', lime, 4, 0.3, 0.5, R + 2, 0.3, 0.3);
    for (const [x, h] of [[0.35, 1.9], [0.8, 1.3], [1.6, 1.1], [2.3, 2], [3.1, 1.5], [3.6, 2.1]]) {
        b.add('matte', new THREE.CapsuleGeometry(0.09, h, 4, 8), '#3f8a44', R + x, 0.4 + h / 2, 0.3); b.add('matte', new THREE.CapsuleGeometry(0.06, 0.35, 4, 8), '#4a9a4c', R + x + 0.17, 0.5 + h * 0.6, 0.3, 0, 0, -0.35);
    }
    for (const x of [0.75, 3.25]) for (const s of [-1, 1]) b.box('matte', orange, 0.1, 2.6, 0.1, R + x, 1.42, 1.25 + s * 0.45, s * -0.34);
    b.box('matte', orange, 2.7, 0.11, 0.11, R + 2, 2.66, 1.25); b.round('matte', '#9a4f35', 1.9, 0.08, 0.5, 0.02, R + 2, 0.72, 1.3); b.round('matte', '#9a4f35', 1.9, 0.4, 0.06, 0.02, R + 2, 0.98, 1.06, -0.15);
    for (const s of [-0.85, 0.85]) b.box('matte', '#e9dcc0', 0.025, 1.9, 0.025, R + 2 + s, 1.7, 1.25);
    for (const [s, color] of [[-1, '#2f8fd0'], [-0.84, '#e2412c'], [0.9, '#fff0e0'], [1.04, '#d9468f']]) b.add('matte', new THREE.SphereGeometry(0.13, 10, 8), color, R + 2 + s, 2.62, 1.36);
    for (let k = 0; k <= 10; k++) b.add('glow', new THREE.SphereGeometry(0.055, 8, 6), ['#ffe2a8', '#ff8a5c', '#ffd24d'][k % 3], R + k * 0.4, 3.15 - Math.sin(k / 10 * Math.PI) * 0.32, 0.9);
    // Os donos recebem o mascote: Juliano com a esposa, os dois filhos e o cachorrinho; Jean do outro lado, com a cozinha.
    // O grupo gira meia volta para olhar a rua, então aqui x e z entram com o sinal trocado.
    const white = '#fbf8f2', home = { owner: true, shoes: '#f4f1ea' }, people = [
        [2.2, -3, 1.88, '#2c4078', '#241a17', { ...home, tee: true, short: true, wide: 1.25, beard: '#2b1f1b', pants: '#6d7480' }],
        [1.2, -3.3, 1.7, '#f0d9a8', '#c79a5c', { ...home, long: true, pants: '#3f6ea8', dog: '#fff6e8' }],
        [2.75, -3.3, 1.74, '#a3abb5', '#33221b', { ...home, fringe: true, pants: '#2f3f6e' }],
        [1.7, -4, 1.28, '#b78be0', '#a87a4a', { ...home, long: true, pants: '#5b4a8a' }],
        [-1.95, -3.6, 1.84, white, '#4a3526', { owner: true, tee: true, wide: 1.1, beard: '#7a5236', cap: '#f4f4f2', chain: '#d99a1c', pants: '#20222b', shoes: '#f7f7f5' }],
        [-2.7, -3.1, 1.7, '#fffaf0', '#3b2a20'], [-3.35, -3.4, 1.78, '#e2412c', '#2b1a14']];
    const groups = [0, 1].map(k => crowd(materials, people.filter((_, i) => i % 2 === k), true)); const team = new THREE.Group(); team.add(...groups); team.rotation.y = Math.PI; team.position.y = 0.17; // em cima da calçada
    root.add(b.build(materials), team); root.scale.x = -1;
    return { root, cheer: time => cheer(groups, time) };
}
