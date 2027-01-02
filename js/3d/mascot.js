// Mascote Sushinachos modelado por código a partir de docs/referencias (folha de vistas; não é carregada no jogo).
// Contrato usado pelo resto da cena (um .glb só precisa cumprir o mesmo):
//   createMascot() => { root: Object3D, pose(name, phase, time, dt, turn), heat(k) }
//   turn gira só o tronco, em radianos (olhar para trás); heat avermelha a massa, de 0 a 1 (pimenta).
//   addPoses(rig) => { nome: função } acrescenta poses de outro jogo sem mexer nestas; as do skate ficam em skater.js.
//   poses: idle, run, jump, slide, fall, drop, cheer. phase é a passada na corrida e o progresso (0..1) nas demais.
// Origem entre os pés, 1 unidade = 1 metro, rosto voltado para +Z, 2 m de altura com o chapéu.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as tex from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const { lerp, smoothstep } = THREE.MathUtils;
// Alturas em relação à base do corpo, que fica a HIP do chão.
const HIP = 0.392, BODY_HEIGHT = 0.95, HAT_TILT = -0.21;

// ---- Corpo: placa grossa de nacho, mais estreita em cima ----
function profile(y) {
    const t = y / 1.016, r = 0.075, low = Math.max(0, r - y), inset = r - Math.sqrt(Math.max(0, r * r - low * low));
    return { w: lerp(0.49, 0.232, t) - inset, d: lerp(0.228, 0.19, t) - inset };
}
// Volta em torno do corpo: u = 0 no meio das costas, 0,5 no meio da frente. Os trechos casam com 100 colunas.
function section(u, w, d) {
    const r = Math.min(0.062, d * 0.9), mirror = u > 0.5, k = mirror ? 1 - u : u;
    let x, z;
    const arc = (t, cz, from) => { const a = from + t * Math.PI / 2; x = w - r + Math.sin(a) * r; z = cz - Math.cos(a) * r; };
    if (k <= 0.15) { x = (w - r) * k / 0.15; z = -d; }
    else if (k <= 0.19) arc((k - 0.15) / 0.04, -d + r, 0);
    else if (k <= 0.31) { x = w; z = lerp(-d + r, d - r, (k - 0.19) / 0.12); }
    else if (k <= 0.35) arc((k - 0.31) / 0.04, d - r, Math.PI / 2);
    else { x = (w - r) * (0.5 - k) / 0.15; z = d; }
    return { x: mirror ? x : -x, z: z + Math.sign(z) * 0.014 * (1 - Math.pow(Math.min(1, x / w), 2)) };
}
const frontZ = (x, y) => { const { w, d } = profile(y); return d + 0.014 * (1 - Math.pow(Math.min(1, Math.abs(x) / w), 2)); };

function gridGeometry(cols, rows, point) {
    const position = [], uv = [], index = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
        const p = point(i / cols, j / rows);
        position.push(p.x, p.y, p.z); uv.push(p.u ?? i / cols, p.v ?? j / rows);
        if (i < cols && j < rows) { const a = j * (cols + 1) + i, b = a + cols + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index); g.computeVertexNormals();
    return g;
}

// Emenda as normais da primeira e da última coluna de uma superfície fechada.
function weldSeam(g, cols, rows) {
    const n = g.attributes.normal;
    for (let j = 0; j <= rows; j++) {
        const a = j * (cols + 1), b = a + cols, v = V(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
        n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z);
    }
    return g;
}
const closed = (cols, rows, point) => weldSeam(gridGeometry(cols, rows, point), cols, rows);

function bodyGeometry() {
    return closed(100, 44, (u, v) => {
        // Fundo fechado, canto inferior com linhas densas, lateral reta e topo escondido no chapéu.
        const y = v < 0.02 ? 0 : v < 0.25 ? 0.075 * (1 - Math.cos((v - 0.02) / 0.23 * Math.PI / 2)) : lerp(0.075, BODY_HEIGHT, Math.min(1, (v - 0.25) / 0.72));
        const { w, d } = profile(y), p = section(u, w, d), k = v === 0 || v === 1 ? 0 : 1;
        // Ondulação leve de massa assada; o topo acompanha a inclinação do chapéu.
        const wave = 1 + 0.006 * Math.sin(y * 17 + u * 25) + 0.005 * Math.sin(y * 31 - u * 50);
        return { x: p.x * k * wave, y: y + p.z * k * -HAT_TILT * smoothstep(y, 0.7, BODY_HEIGHT), z: p.z * k * wave, v: y / BODY_HEIGHT };
    });
}

function taperedTube(points, radius, segments = 32, radial = 12) {
    const curve = new THREE.CatmullRomCurve3(points), frames = curve.computeFrenetFrames(segments);
    return closed(radial, segments, (u, v) => {
        const i = Math.round(v * segments), a = u * Math.PI * 2, r = i === 0 || i === segments ? 0.0005 : radius(v, a);
        return curve.getPointAt(v).addScaledVector(frames.normals[i], Math.cos(a) * r).addScaledVector(frames.binormals[i], Math.sin(a) * r);
    });
}

// Superfície de revolução a partir de um perfil [raio, altura].
function lathe(outline, cols, rows) {
    const curve = new THREE.CatmullRomCurve3(outline.map(([r, y]) => V(r, y, 0)), false, 'centripetal');
    return closed(cols, rows, (u, v) => { const p = curve.getPointAt(v), a = u * Math.PI * 2; return { x: -Math.sin(a) * p.x, y: p.y, z: -Math.cos(a) * p.x }; });
}

// Ponta de pano com espessura. rest/fly são curvas de repouso e de corrida; wind (0..1) mistura as duas.
function ribbon({ rest, fly, across, flyAcross = across, width, end, material, seed }) {
    const cols = 8, rows = 14, a = new THREE.CatmullRomCurve3(rest), b = new THREE.CatmullRomCurve3(fly);
    const mesh = new THREE.Mesh(gridGeometry(cols, rows, () => V(0, 0, 0)), material);
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    const p = V(0, 0, 0), q = V(0, 0, 0), side = V(0, 0, 0), ahead = V(0, 0, 0), normal = V(0, 0, 0);
    mesh.userData.update = (time, wind) => {
        const attr = mesh.geometry.attributes.position;
        side.copy(across).lerp(flyAcross, wind).normalize();
        for (let j = 0; j <= rows; j++) {
            const t = j / rows, s = Math.min(t, 0.96);
            a.getPoint(s, p).lerp(b.getPoint(s, q), wind);
            a.getTangent(s, ahead).lerp(b.getTangent(s, q), wind).normalize();
            normal.crossVectors(side, ahead).normalize();
            const flap = Math.sin(t * 7 - time * (2 + wind * 15) + seed) * t * lerp(0.008, 0.07, wind) + Math.sin(t * 5 + seed * 3) * 0.012 * t;
            p.addScaledVector(normal, flap);
            const half = lerp(width, end, t) / 2, thick = t === 1 ? 0.0005 : 0.008;
            for (let i = 0; i <= cols; i++) {
                const angle = i / cols * Math.PI * 2, c = Math.cos(angle), n = Math.sin(angle) * thick + Math.cos(c * 4 + seed) * 0.005;
                attr.setXYZ(j * (cols + 1) + i, p.x + side.x * c * half + normal.x * n, p.y + side.y * c * half + normal.y * n, p.z + side.z * c * half + normal.z * n);
            }
        }
        attr.needsUpdate = true; mesh.geometry.computeVertexNormals();
    };
    return mesh;
}

// Braço ou perna de borracha: um tubo só, que passa pela articulação do meio sem quina.
function hose(parent, material, r0, r1, joints) {
    const cols = 12, rows = 14, mesh = new THREE.Mesh(gridGeometry(cols, rows, () => V(0, 0, 0)), material);
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; parent.add(mesh);
    const pts = joints.map(() => V(0, 0, 0)), p = V(0, 0, 0), t = V(0, 0, 0), n = V(0, 0, 0), b = V(0, 0, 0), inverse = new THREE.Matrix4();
    mesh.userData.update = () => {
        inverse.copy(parent.matrixWorld).invert();
        joints.forEach((joint, i) => pts[i].setFromMatrixPosition(joint.matrixWorld).applyMatrix4(inverse));
        const [start, middle, finish] = pts, control = middle.clone().multiplyScalar(1.7).addScaledVector(start, -0.35).addScaledVector(finish, -0.35);
        n.set(0, 0, 1);
        const attr = mesh.geometry.attributes.position;
        for (let j = 0; j <= rows; j++) {
            const k = j / rows, m = 1 - k;
            p.copy(start).multiplyScalar(m * m).addScaledVector(control, 2 * m * k).addScaledVector(finish, k * k);
            t.copy(control).sub(start).multiplyScalar(m).addScaledVector(finish, k).addScaledVector(control, -k).normalize();
            n.addScaledVector(t, -n.dot(t)).normalize(); b.crossVectors(t, n);
            const r = lerp(r0, r1, k);
            for (let i = 0; i <= cols; i++) {
                const a = i / cols * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r;
                attr.setXYZ(j * (cols + 1) + i, p.x + n.x * c + b.x * s, p.y + n.y * c + b.y * s, p.z + n.z * c + b.z * s);
            }
        }
        attr.needsUpdate = true; mesh.geometry.computeVertexNormals(); weldSeam(mesh.geometry, cols, rows);
    };
    return mesh;
}

// Junta, dentro de cada osso, as peças de mesmo material: mesmas articulações, menos chamadas de desenho.
function mergeBones(root) {
    const bones = []; root.traverse(o => { if (o.isGroup) bones.push(o); });
    for (const bone of bones) {
        const sets = new Map();
        for (const m of bone.children) {
            if (!m.isMesh || m.children.length || m.userData.update) continue;
            const key = `${m.material.uuid}|${m.castShadow}`;
            if (!sets.has(key)) sets.set(key, []);
            sets.get(key).push(m);
        }
        for (const list of sets.values()) {
            if (list.length < 2) continue;
            const merged = new THREE.Mesh(mergeGeometries(list.map(m => {
                m.updateMatrix();
                return (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
            })), list[0].material);
            merged.castShadow = list[0].castShadow; merged.receiveShadow = true;
            for (const m of list) { bone.remove(m); m.geometry.dispose(); }
            bone.add(merged);
        }
    }
}

export function createMascot(addPoses) {
    const chip = tex.nacho();
    const std = (color, roughness, extra) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
    const M = {
        chip: std('#ffffff', 0.58, { map: chip.map, normalMap: chip.normal }),
        skin: std('#eda024', 0.5),
        hat: std('#2b8c35', 0.46), brim: std('#ffffff', 0.46, { map: tex.hatBrim() }),
        band: std('#ffffff', 0.85, { map: tex.headband() }), cloth: std('#f4f2ec', 0.85),
        frame: std('#141416', 0.42), lens: new THREE.MeshPhysicalMaterial({ color: '#08090c', roughness: 0.14, clearcoat: 0.7, clearcoatRoughness: 0.08 }),
        hair: std('#1b1918', 0.5), sash: std('#e85c14', 0.66),
        shoe: std('#2f9438', 0.42), sole: std('#226f2b', 0.55), cuff: std('#f5bd1c', 0.45),
        mouth: std('#3a070b', 0.7), teeth: std('#fffdf6', 0.3), tongue: std('#d93c46', 0.4)
    };
    const mesh = (geometry, material, parent, x = 0, y = 0, z = 0) => {
        const m = new THREE.Mesh(geometry, material);
        m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
    };
    const group = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
    const ball = (r, material, parent, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = mesh(new THREE.SphereGeometry(r, 24, 18), material, parent, x, y, z); m.scale.set(sx, sy, sz); return m; };
    const moving = [];
    const cloth = (parent, options) => { const r = ribbon(options); parent.add(r); moving.push(r); };

    const root = new THREE.Group(), hips = group(root, 0, HIP, 0), body = group(hips);
    mesh(bodyGeometry(), M.chip, body);

    // ---- Boca aberta com dentes, língua e lábio da própria massa ----
    const top = 0.69, open = 0.2, half = 0.172;
    const edge = v => Math.pow(1 - Math.pow(1 - v, 2.3), 1 / 2.3);
    mesh(gridGeometry(20, 14, (u, v) => { const x = (u * 2 - 1) * half * edge(v), y = top - (1 - v) * open; return { x, y, z: frontZ(x, y) + 0.004 }; }), M.mouth, body).castShadow = false;
    for (let i = 0; i < 6; i++) {
        const x = (i - 2.5) * 0.05, tooth = mesh(new RoundedBoxGeometry(0.0485, 0.085, 0.022, 3, 0.01), M.teeth, body, x, 0.645 + Math.abs(i - 2.5) * 0.003, frontZ(x, 0.64) + 0.008);
        tooth.castShadow = false;
    }
    for (const s of [-1, 1]) ball(0.06, M.tongue, body, s * 0.032, 0.516, frontZ(0, 0.52) + 0.006, 1.05, 0.66, 0.3).castShadow = false;
    const lip = [];
    for (let i = 0; i <= 20; i++) { const a = Math.PI * i / 20, x = -Math.cos(a) * half * 1.06, y = top - Math.pow(Math.sin(a), 0.87) * open * 1.06; lip.push(V(x, y, frontZ(x, y) + 0.002)); }
    mesh(taperedTube(lip, t => 0.012 + 0.014 * Math.sin(t * Math.PI), 44, 10), M.skin, body);

    // ---- Bigode: as pontas passam da largura do corpo e aparecem de costas ----
    for (const s of [-1, 1]) {
        const pts = [V(-0.012, 0.742, 0.232), V(0.07, 0.742, 0.25), V(0.165, 0.705, 0.245), V(0.26, 0.664, 0.222), V(0.34, 0.668, 0.2), V(0.39, 0.715, 0.187), V(0.394, 0.768, 0.18), V(0.372, 0.812, 0.178)].map(p => p.setX(p.x * s));
        const swell = t => t < 0.3 ? lerp(0.038, 0.067, smoothstep(t, 0, 0.3)) : lerp(0.067, 0.005, Math.pow((t - 0.3) / 0.7, 0.85));
        mesh(taperedTube(pts, (t, a) => swell(t) * (1 + 0.05 * Math.cos(a * 7 + t * 5)), 52, 28), M.hair, body);
    }
    ball(0.07, M.skin, body, 0, 0.795, 0.285, 1, 0.95, 0.95);

    // ---- Óculos; as hastes correm por fora do corpo até as costas ----
    const glasses = group(body, 0, 0.872, 0.232), outline = (path, w, h, s) => {
        path.moveTo(-w * s, h * 0.86); path.quadraticCurveTo(-w * 0.98 * s, h, -w * 0.8 * s, h); path.lineTo(w * 0.86 * s, h);
        path.quadraticCurveTo(w * 1.08 * s, h, w * 1.05 * s, h * 0.6); path.lineTo(w * 0.94 * s, -h * 0.5);
        path.quadraticCurveTo(w * 0.86 * s, -h, w * 0.4 * s, -h); path.lineTo(-w * 0.4 * s, -h);
        path.quadraticCurveTo(-w * 0.82 * s, -h, -w * 0.92 * s, -h * 0.3); path.closePath(); return path;
    };
    for (const s of [-1, 1]) {
        const shape = outline(new THREE.Shape(), 0.122, 0.08, s); shape.holes.push(outline(new THREE.Path(), 0.096, 0.059, s));
        const eye = group(glasses, s * 0.147, 0, 0); eye.rotation.y = s * 0.1;
        mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: true, bevelSize: 0.009, bevelThickness: 0.009, bevelSegments: 3, curveSegments: 10 }), M.frame, eye);
        const lens = mesh(new THREE.SphereGeometry(1, 28, 20, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), M.lens, eye, 0, 0, 0.004); lens.scale.set(0.116, 0.08, 0.016); lens.castShadow = false;
        mesh(taperedTube([V(s * 0.27, 0.05, 0.02), V(s * 0.291, 0.046, -0.06), V(s * 0.291, 0.034, -0.24), V(s * 0.285, 0.0, -0.335), V(s * 0.279, -0.05, -0.375)], t => 0.0005 + 0.019 * Math.min(1, (1 - t) * 14), 30, 10), M.frame, glasses);
    }
    mesh(new RoundedBoxGeometry(0.09, 0.034, 0.03, 3, 0.012), M.frame, glasses, 0, 0.042, 0.012);

    // ---- Sombreiro em tigela, inclinado para trás ----
    const hat = group(body, 0, 0.94, -0.012); hat.rotation.x = HAT_TILT;
    mesh(lathe([[0.513, 0.2], [0.47, 0.115], [0.42, 0.06], [0.34, 0.035], [0.262, 0.04], [0.238, 0.075], [0.226, 0.17], [0.206, 0.3], [0.18, 0.42], [0.145, 0.535], [0.1, 0.62], [0.05, 0.658], [0.001, 0.667]], 72, 56), M.hat, hat);
    mesh(lathe([[0.001, -0.022], [0.2, -0.02], [0.33, 0.0], [0.43, 0.04], [0.495, 0.105], [0.527, 0.185], [0.53, 0.203], [0.522, 0.211], [0.513, 0.2]], 96, 40), M.brim, hat);
    const crown = y => lerp(0.206, 0.18, (y - 0.3) / 0.12), strip = [0.295, 0.425];
    mesh(closed(72, 8, (u, v) => {
        const a = u * Math.PI * 2, y = lerp(...strip, v), r = crown(y) + 0.004 + 0.014 * Math.sqrt(Math.max(0, 1 - Math.pow(v * 2 - 1, 6))) + 0.003 * Math.sin(v * 14 + Math.sin(a * 2) * 2);
        return { x: -Math.sin(a) * r, y, z: -Math.cos(a) * r };
    }), M.band, hat);
    const knot = group(hat, 0, 0.36, -0.224); knot.scale.setScalar(1.2);
    ball(0.044, M.cloth, knot, 0, 0, 0, 1, 1.15, 0.8);
    for (const s of [-1, 1]) { const fold = mesh(new THREE.TorusGeometry(0.032, 0.014, 8, 20), M.cloth, knot, s * 0.006, 0, -0.008); fold.rotation.set(0.2, s * 1.1, 0.3); }
    cloth(knot, { rest: [V(0, 0.005, 0), V(0.11, 0.045, -0.035), V(0.22, 0.085, -0.03), V(0.33, 0.145, -0.01)], fly: [V(0, 0.005, 0), V(0.13, 0.06, -0.12), V(0.25, 0.12, -0.27), V(0.35, 0.15, -0.44)], across: V(-0.35, 1, 0.1), width: 0.045, end: 0.125, material: M.cloth, seed: 0.4 });
    cloth(knot, { rest: [V(0, -0.005, 0), V(0.12, -0.02, -0.045), V(0.22, -0.035, -0.05), V(0.325, -0.075, -0.02)], fly: [V(0, -0.005, 0), V(0.1, 0.0, -0.16), V(0.19, 0.03, -0.33), V(0.25, 0.03, -0.52)], across: V(0.15, 1, 0.1), width: 0.045, end: 0.12, material: M.cloth, seed: 2.2 });
    cloth(knot, { rest: [V(0, -0.01, 0), V(0.03, -0.08, -0.035), V(0.065, -0.145, -0.045), V(0.105, -0.215, -0.06)], fly: [V(0, -0.01, 0), V(-0.05, 0.01, -0.13), V(-0.12, 0.04, -0.27), V(-0.18, 0.05, -0.42)], across: V(1, 0.45, 0), flyAcross: V(0.2, 1, 0.1), width: 0.045, end: 0.11, material: M.cloth, seed: 4.1 });

    // ---- Cinto liso atrás, nó e pontas só na frente ----
    mesh(closed(100, 10, (u, v) => {
        const dip = Math.pow(Math.max(0, -Math.cos(u * Math.PI * 2)), 3) * 0.032, y = 0.283 + (v - 0.5) * 0.126 + 0.03 - dip, { w, d } = profile(y);
        const puff = 0.022 * Math.sqrt(Math.max(0, 1 - Math.pow(v * 2 - 1, 6))) + 0.004 * Math.sin(v * 16 + Math.sin(u * 12) * 1.4) * Math.sin(v * Math.PI), p = section(u, w + puff, d + puff);
        return { x: p.x, y, z: p.z };
    }), M.sash, body);
    const bow = group(body, 0, 0.283, frontZ(0, 0.28) + 0.03);
    // Nó: almofada com três dobras do pano passando por cima, na diagonal.
    ball(0.062, M.sash, bow, 0, 0, 0, 1.02, 1.1, 0.6);
    for (let i = -1; i <= 1; i++) {
        const o = i * 0.033, reach = 0.066 - Math.abs(i) * 0.014, at = k => V(k * reach * 0.8 + o * 0.62, k * reach * 0.75 - o * 0.78, 0.04 - k * k * 0.04 - Math.abs(i) * 0.008);
        mesh(taperedTube([at(-1), at(-0.5), at(0), at(0.5), at(1)], t => 0.008 + 0.014 * Math.sin(t * Math.PI), 18, 10), M.sash, bow);
    }
    for (const s of [-1, 1]) cloth(bow, { rest: [V(s * 0.015, -0.03, 0), V(s * 0.05, -0.1, 0.014), V(s * 0.09, -0.175, 0.01), V(s * 0.135, -0.262, 0.004)], fly: [V(s * 0.015, -0.03, 0), V(s * 0.1, -0.075, 0.035), V(s * 0.2, -0.1, 0.05), V(s * 0.3, -0.11, 0.03)], across: V(1, s * 0.42, 0), flyAcross: V(0.35, s * 1, 0), width: 0.06, end: 0.105, material: M.sash, seed: 1 + s });

    // ---- Braços, mãos, pernas e sapatos ----
    const arms = [], legs = [], hoses = [];
    for (const side of [-1, 1]) {
        const shoulder = group(body, side * 0.325, 0.535, 0), elbow = group(shoulder, 0, -0.2, 0), hand = group(elbow, 0, -0.19, 0);
        hoses.push(hose(body, M.skin, 0.049, 0.038, [shoulder, elbow, hand]));
        ball(0.06, M.skin, body, side * 0.322, 0.53, 0);
        hand.scale.setScalar(1.18);
        ball(0.06, M.skin, hand, 0, -0.035, 0, 0.62, 1.05, 0.95);
        const fingers = group(hand, 0, -0.07, 0);
        for (let f = 0; f < 3; f++) { const z = (f - 1) * 0.037; mesh(taperedTube([V(0, 0.03, z * 0.7), V(side * 0.008, -0.025, z), V(side * 0.004, -0.075, z * 1.3), V(side * -0.012, -0.112, z * 1.35)], t => 0.022 * Math.sqrt(Math.max(0.01, 1 - Math.pow(t, 8))), 20, 10), M.skin, fingers); }
        mesh(taperedTube([V(0, 0, 0.03), V(side * -0.022, -0.04, 0.062), V(side * -0.03, -0.085, 0.074), V(side * -0.028, -0.112, 0.07)], t => 0.02 * Math.sqrt(Math.max(0.01, 1 - Math.pow(t, 8))), 18, 10), M.skin, hand);
        arms.push({ side, shoulder, elbow, hand, fingers });

        const hip = group(hips, side * 0.152, 0.03, 0), knee = group(hip, 0, -0.145, 0), ankle = group(knee, 0, -0.13, 0);
        hoses.push(hose(hips, M.skin, 0.044, 0.038, [hip, knee, ankle]));
        mesh(new THREE.TorusGeometry(0.041, 0.018, 12, 28), M.cuff, ankle, 0, 0.005, 0).rotation.x = Math.PI / 2;
        // Sapato de boneco: calcanhar alto e bico redondo, cortado reto na sola.
        const shoe = new THREE.SphereGeometry(1, 36, 26), sp = shoe.attributes.position;
        for (let i = 0; i < sp.count; i++) {
            const z = sp.getZ(i), toe = smoothstep(z, -0.2, 0.9), wide = lerp(0.07, 0.094, smoothstep(z, -0.7, 0.45));
            const dip = 1 - 0.14 * Math.exp(-Math.pow((z - 0.02) / 0.28, 2)) * toe * 2;
            sp.setXYZ(i, sp.getX(i) * Math.pow(Math.max(0.02, 1 - z * z), -0.13) * wide * 1.02, Math.max(-0.03, sp.getY(i) * lerp(0.088, 0.086, toe) * Math.min(1, dip)), z * 0.17);
        }
        shoe.computeVertexNormals(); mesh(shoe, M.shoe, ankle, 0, -0.062, 0.062);
        mesh(closed(40, 6, (u, v) => {
            const a = u * Math.PI * 2, z = -Math.cos(a), wide = lerp(0.072, 0.097, smoothstep(z, -0.7, 0.45)), r = v === 0 || v === 1 ? 0 : v < 0.3 ? 0.97 : 1.03;
            return { x: -Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.74) * wide * r, y: -0.117 + Math.min(1, Math.max(0, (v - 0.17) / 0.66)) * 0.03, z: z * 0.17 * r + 0.062 };
        }), M.sole, ankle);
        legs.push({ side, hip, knee, ankle });
    }
    mergeBones(root);

    const poses = {
        // Parado como na folha: braços abertos para baixo, mãos soltas, pés para fora.
        idle(phase, time) {
            const breathe = Math.sin(time * 2.4);
            body.scale.set(1 - breathe * 0.004, 1 + breathe * 0.007, 1);
            for (const { side, shoulder, elbow, hand, fingers } of arms) {
                shoulder.rotation.set(-0.06, 0, side * (0.98 + breathe * 0.02)); elbow.rotation.set(-0.1, 0, side * -0.44); hand.rotation.set(0, side * -0.25, side * -0.42); fingers.rotation.set(0, 0, 0);
            }
            for (const { side, hip, knee, ankle } of legs) { hip.rotation.set(-0.05, 0, side * 0.02); knee.rotation.set(0.09, 0, 0); ankle.rotation.set(-0.04, side * 0.5, side * -0.02); }
            return 0;
        },
        run(phase) {
            hips.position.y = HIP + 0.07 + Math.abs(Math.cos(phase)) * 0.1;
            hips.rotation.y = Math.sin(phase) * 0.12;
            body.rotation.set(0.2, -Math.sin(phase) * 0.2, Math.cos(phase) * 0.05);
            for (const { side, hip, knee, ankle } of legs) {
                const p = phase + (side > 0 ? Math.PI : 0), lift = Math.max(0, Math.cos(p)), back = Math.max(0, -Math.sin(p));
                hip.rotation.set(-0.25 - Math.sin(p) * 1.15, 0, side * 0.04);
                knee.rotation.set(0.25 + lift * 1.3 + back * 0.35, 0, 0);
                ankle.rotation.set(0.1 + back * 0.5 - Math.max(0, Math.sin(p)) * 0.3, side * 0.08, 0);
            }
            for (const { side, shoulder, elbow, hand, fingers } of arms) {
                const swing = Math.sin(phase + (side > 0 ? 0 : Math.PI));
                shoulder.rotation.set(0.1 - swing * 1.05, 0, side * 0.75); elbow.rotation.set(-1.25 - swing * 0.3, 0, side * -0.2); hand.rotation.set(0, 0, 0); fingers.rotation.set(0, 0, side * -0.9);
            }
            return 1;
        },
        // phase: 0 na saída, 0,5 no alto, 1 perto do chão.
        jump(phase) {
            const tuck = Math.sin(Math.min(1, phase) * Math.PI);
            hips.position.y = HIP + 0.06; body.rotation.set(0.3 - phase * 0.35, 0, 0);
            legs.forEach(({ side, hip, knee, ankle }) => { const lead = side > 0; hip.rotation.set(lead ? -0.5 - tuck * 0.9 : 0.5 - phase * 0.5, 0, side * 0.1); knee.rotation.set(lead ? 0.6 + tuck * 0.7 : 0.9 * tuck + 0.2, 0, 0); ankle.rotation.set(0.35, 0, 0); });
            arms.forEach(({ side, shoulder, elbow, hand, fingers }) => { shoulder.rotation.set(-0.4, 0, side * (1.5 + tuck * 0.75)); elbow.rotation.set(-0.3, 0, side * 0.35); hand.rotation.set(0, 0, 0); fingers.rotation.set(0, 0, side * 0.3); });
            return 0.9;
        },
        // Carrinho: corpo deitado para trás, pés na frente, aba rente ao chão.
        slide(phase, time) {
            hips.position.y = 0.3; hips.position.z = 0.25; hips.rotation.set(-1.32, 0, Math.sin(time * 18) * 0.02);
            legs.forEach(({ side, hip, knee, ankle }) => { hip.rotation.set(side > 0 ? -0.3 : -0.12, 0, side * 0.22); knee.rotation.set(side > 0 ? 0.12 : 0.5, 0, 0); ankle.rotation.set(-0.15, side * 0.2, 0); });
            arms.forEach(({ side, shoulder, elbow, hand, fingers }) => { shoulder.rotation.set(side > 0 ? -2.0 : 0.5, 0, side * 0.9); elbow.rotation.set(-0.5, 0, 0); hand.rotation.set(0, 0, 0); fingers.rotation.set(0, 0, 0); });
            return 1;
        },
        // Batida: voa um pouco para trás e cai sentado, tonto.
        fall(phase, time) {
            const t = Math.min(1, phase), settle = t >= 1 ? Math.sin(time * 5) * 0.06 : 0;
            hips.position.y = lerp(HIP, 0.13, t) + Math.sin(t * Math.PI) * 0.55; hips.position.z = -0.9 * (1 - (1 - t) * (1 - t));
            hips.rotation.x = -0.2 * t - Math.sin(t * Math.PI) * 0.6; body.rotation.set(settle * 0.6, 0, settle);
            legs.forEach(({ side, hip, knee, ankle }) => { hip.rotation.set(-1.35 * t, 0, side * 0.35); knee.rotation.set(0.15, 0, 0); ankle.rotation.set(-0.1, side * 0.3, 0); });
            arms.forEach(({ side, shoulder, elbow, hand, fingers }) => { const up = Math.sin(t * Math.PI); shoulder.rotation.set(0.35 * t - up * 1.2, 0, side * (0.55 + up)); elbow.rotation.set(-0.2, 0, 0); hand.rotation.set(0, 0, 0); fingers.rotation.set(0, 0, 0); });
            return 0.5 * (1 - t);
        },
        drop(phase, time) {
            body.rotation.set(-0.1, 0, Math.sin(time * 20) * 0.08);
            legs.forEach(({ side, hip, knee, ankle }) => { const k = Math.sin(time * 24 + side); hip.rotation.set(-0.5 + k * 0.6, 0, side * 0.1); knee.rotation.set(0.6, 0, 0); ankle.rotation.set(0.3, 0, 0); });
            arms.forEach(({ side, shoulder, elbow, hand, fingers }) => { shoulder.rotation.set(0, 0, side * (2.5 + Math.sin(time * 26 + side) * 0.25)); elbow.rotation.set(0, 0, side * 0.2); hand.rotation.set(0, 0, 0); fingers.rotation.set(0, 0, side * 0.3); });
            return 0.6;
        },
        cheer(phase, time) {
            const hop = Math.abs(Math.sin(time * 6.5));
            hips.position.y = HIP + hop * 0.3; body.rotation.set(-0.06, Math.sin(time * 3.2) * 0.25, 0);
            legs.forEach(({ side, hip, knee, ankle }) => { hip.rotation.set(-0.25 * hop, 0, side * 0.12); knee.rotation.set(0.5 * hop, 0, 0); ankle.rotation.set(0.25 * hop, side * 0.4, 0); });
            arms.forEach(({ side, shoulder, elbow, hand, fingers }) => { shoulder.rotation.set(-0.2, 0, side * (2.35 + Math.sin(time * 13 + side) * 0.2)); elbow.rotation.set(-0.2, 0, side * 0.35); hand.rotation.set(0, 0, 0); fingers.rotation.set(0, 0, side * 0.25); });
            return 0.25;
        }
    };
    if (addPoses) Object.assign(poses, addPoses({ hips, body, arms, legs, knot, HIP }));

    // Ao trocar de pose, parte de onde o corpo estava e chega na nova em FADE segundos.
    const FADE = 0.13, joints = [hips, body, ...arms.flatMap(a => [a.shoulder, a.elbow, a.hand, a.fingers]), ...legs.flatMap(l => [l.hip, l.knee, l.ankle])];
    const last = joints.map(() => ({ q: new THREE.Quaternion(), p: V(0, 0, 0) })), from = joints.map(() => ({ q: new THREE.Quaternion(), p: V(0, 0, 0) }));
    let current = null, fade = 1, wind = 0;
    const HOT = new THREE.Color('#ff3a1e'), chipColor = M.chip.color, skinColor = M.skin.color, plain = { chip: chipColor.clone(), skin: skinColor.clone() };
    return {
        root,
        pose(name, phase = 0, time = 0, dt = 0, turn = 0) {
            hips.position.set(0, HIP, 0); hips.rotation.set(0, 0, 0); body.rotation.set(0, 0, 0); body.scale.set(1, 1, 1);
            const target = poses[name](phase, time);
            if (name !== current) { if (current) { last.forEach((l, i) => { from[i].q.copy(l.q); from[i].p.copy(l.p); }); fade = 0; } else wind = target; current = name; }
            fade = dt > 0 ? Math.min(1, fade + dt / FADE) : 1;
            wind = dt > 0 ? wind + (target - wind) * Math.min(1, dt * 8) : target;
            body.rotation.y += turn;
            const k = smoothstep(fade, 0, 1);
            joints.forEach((j, i) => {
                if (k < 1) { j.quaternion.slerpQuaternions(from[i].q, j.quaternion.clone(), k); if (j === hips) j.position.lerpVectors(from[i].p, j.position.clone(), k); }
                last[i].q.copy(j.quaternion); last[i].p.copy(j.position);
            });
            root.updateMatrixWorld(true);
            for (const h of hoses) h.userData.update();
            for (const c of moving) c.userData.update(time, wind);
        },
        heat(k) { chipColor.lerpColors(plain.chip, HOT, k); skinColor.lerpColors(plain.skin, HOT, k); }
    };
}
