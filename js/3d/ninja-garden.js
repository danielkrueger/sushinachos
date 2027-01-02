// Jardim japonês à noite do Sushi Ninja: céu com lua, montanhas, torii, cerejeiras, lanternas e o balcão de sushi.
// 1 unidade = 1 metro; a câmera fica em z = 7,2 olhando para -Z. Nada aqui passa na frente do plano das comidas (ver ninja.js).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Batch } from './shore.js';
import * as tex from './textures.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), { lerp, clamp, smoothstep } = THREE.MathUtils;
const MIST = new THREE.Color(0.026, 0.022, 0.078);
// Vento e brilho compartilhados por árvores, pétalas e lanternas. flow soma o vento, para a força mudar sem dar salto.
const air = { uTime: { value: 0 }, uFlow: { value: 0 }, uWind: { value: 1 }, uLamps: { value: 1 } };

// ---- Texturas ----
function blossoms() {
    const rand = tex.random(8);
    return tex.draw(256, 256, c => {
        for (let i = 0; i < 46; i++) {
            const a = rand() * 6.3, d = Math.sqrt(rand()) * 98, r = 15 + rand() * 11, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, turn = rand() * 6.3;
            c.fillStyle = ['#ffd9e8', '#ffb6d2', '#fff0f6', '#f792bb'][Math.floor(rand() * 4)];
            for (let k = 0; k < 5; k++) { const b = turn + k * 1.2566; c.beginPath(); c.ellipse(x + Math.cos(b) * r * 0.52, y + Math.sin(b) * r * 0.52, r * 0.5, r * 0.36, b, 0, 7); c.fill(); }
            c.fillStyle = '#d8447f'; c.beginPath(); c.arc(x, y, r * 0.17, 0, 7); c.fill();
        }
    }, { repeat: false });
}
function paperLantern() {
    return tex.draw(512, 256, (c, w, h) => {
        const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#a51f12'); g.addColorStop(0.5, '#ff6a2c'); g.addColorStop(1, '#b3240f'); c.fillStyle = g; c.fillRect(0, 0, w, h);
        for (let y = 8; y < h; y += 18) { c.fillStyle = 'rgba(80,8,4,.5)'; c.fillRect(0, y, w, 3); c.fillStyle = 'rgba(255,214,140,.3)'; c.fillRect(0, y + 3, w, 3); }
        c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '120px "Fredoka One", "Arial Black", sans-serif';
        for (const x of [w * 0.25, w * 0.75]) { c.fillStyle = '#ffe9b8'; c.beginPath(); c.arc(x, h / 2, 76, 0, 7); c.fill(); c.fillStyle = '#2b0d0a'; c.font = '84px "Fredoka One", "Arial Black", sans-serif'; c.fillText('SN', x, h / 2 + 6); }
    });
}
function glowDot() {
    return tex.draw(64, 64, c => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.42)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }, { repeat: false });
}

// ---- Céu ----
function createSky() {
    const moon = { value: V(0, 0.3, -1) }, size = { value: 0.09 }, heat = { value: 0 };
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(700, 40, 24), new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, uniforms: { uMoon: moon, uSize: size, uHeat: heat, uTime: air.uTime },
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); gl_Position = p.xyww; }',
        fragmentShader: `varying vec3 vDir; uniform vec3 uMoon; uniform float uSize, uHeat, uTime;
            float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
            float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
            float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += noise(p) * a; p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
            void main() {
                vec3 d = normalize(vDir); float h = max(d.y, 0.);
                vec3 color = mix(vec3(.105, .04, .14), vec3(.02, .024, .1), smoothstep(0., .28, h));
                color = mix(color, vec3(.004, .006, .034), smoothstep(.22, .85, h));
                color = mix(color, color * vec3(1.9, .85, .9) + vec3(.03, 0., .01), uHeat * smoothstep(.5, 0., h));
                vec2 cell = vec2(atan(d.x, -d.z), d.y) * 62., id = floor(cell); float star = hash(id);
                color += step(.93, star) * smoothstep(.13 * star, 0., length(fract(cell) - .5)) * (.55 + .45 * sin(uTime * (1. + star * 2.) + star * 90.)) * smoothstep(.05, .25, h) * vec3(.9, .95, 1.2);
                float a = acos(clamp(dot(d, uMoon), -1., 1.)) / uSize;
                vec3 side = normalize(cross(vec3(0, 1, 0), uMoon)), up = cross(uMoon, side); vec2 m = vec2(dot(d, side), dot(d, up)) / uSize;
                float face = smoothstep(1., .965, a);
                float sea = smoothstep(.42, .66, fbm(m * 1.7 + 7.)) * .34 + fbm(m * 7.) * .1;
                color += vec3(.2, .17, .36) * exp(-max(a - 1., 0.) * 1.9) * (1. - face) * .6;
                color = mix(color, vec3(1.3, 1.15, .86) * (1. - sea) * (.82 + .18 * sqrt(max(0., 1. - a * a))), face);
                float veil = smoothstep(.45, .8, fbm(vec2(d.x * 3. + uTime * .006, d.y * 15.) + 3.)) * smoothstep(.02, .12, h) * smoothstep(.6, .25, h);
                color = mix(color, vec3(.09, .055, .16) + vec3(.26, .19, .22) * exp(-a * .5), veil * .5);
                gl_FragColor = vec4(color, 1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    }));
    mesh.frustumCulled = false; mesh.renderOrder = -10;
    return { mesh, moon: moon.value, size, heat };
}

// Serras em camadas, mais claras na base por causa da névoa. peak: [x, altura, largura] desenha o monte nevado.
function ridge(z, width, base, color, mist, seed, peak, trees = 0) {
    const n = trees ? 260 : 150, position = [], colors = [], index = [], noise = tex.tileNoise(seed, 5, 5), top = new THREE.Color(...color), low = new THREE.Color(...mist), snow = new THREE.Color(0.2, 0.21, 0.4);
    for (let i = 0; i <= n; i++) {
        const x = (i / n - 0.5) * width; let y = base * (0.35 + noise(i / n * (trees ? 5 : 1), 0.3) * 1.1) + (i % 2) * trees * (0.5 + noise(i * 0.37, 0.8)), cap = 0;
        if (peak) { const t = Math.abs(x - peak[0]) / peak[2], cone = t < 0.07 ? 1 - Math.sin(x * 0.6) * 0.012 : Math.pow(Math.max(0, 1.07 - t), 2.1); y = Math.max(y, peak[1] * cone); cap = smoothstep(y / peak[1], 0.5, 0.56) * y * (0.42 + noise(i / n * 3, 0.7) * 0.25); }
        const rows = [[y, cap ? snow : top], [y - Math.max(0.01, cap * 0.62), cap ? snow : top], [y - Math.max(0.02, cap * 0.66), top], [-6, low]];
        for (const [h, c] of rows) { const k = clamp(1 - h / (base * 1.6 + (peak ? peak[1] * 0.5 : 0)), 0, 1), q = c.clone().lerp(low, c === snow ? 0 : k * k); position.push(x, h, z); colors.push(q.r, q.g, q.b); }
        if (i < n) for (let r = 0; r < 3; r++) { const a = i * 4 + r, b = a + 4; index.push(a, a + 1, b, b, a + 1, b + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); g.setIndex(index);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })); m.frustumCulled = false; return m;
}

// ---- Cerejeira: tronco torto e copa feita de cachos de flores ----
function cherry(seed, fine) {
    const rand = tex.random(seed), b = new Batch(fine), group = new THREE.Group(), tips = [];
    const limb = (points, r0, r1) => {
        const curve = new THREE.CatmullRomCurve3(points), g = new THREE.TubeGeometry(curve, 12, 1, 8), p = g.attributes.position, c = V(0, 0, 0);
        for (let i = 0; i < p.count; i++) { const t = Math.floor(i / 9) / 12, r = lerp(r0, r1, t) * (1 + Math.sin(i * 2.4) * 0.07); curve.getPointAt(t, c); p.setXYZ(i, c.x + (p.getX(i) - c.x) * r, c.y + (p.getY(i) - c.y) * r, c.z + (p.getZ(i) - c.z) * r); }
        g.computeVertexNormals(); b.add('bark', g, '#4a3038');
    };
    const crown = V(0.35, 2.5, 0); limb([V(0, -0.1, 0), V(-0.22, 0.8, 0.05), V(0.18, 1.6, -0.05), crown], 0.3, 0.17);
    for (let i = 0; i < 6; i++) { const a = i * 1.047 + rand() * 0.5, r = 1.5 + rand() * 1.3, end = V(crown.x + Math.cos(a) * r, 3.2 + rand() * 1.7, Math.sin(a) * r); limb([crown.clone().setY(2.1), crown.clone().lerp(end, 0.5).add(V(0, 0.35, 0)), end], 0.13, 0.03); tips.push(end); }
    tips.push(V(0.3, 4.7, 0), V(0.3, 3.9, 0.9));
    group.add(b.build({ bark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }) }));
    const position = [], normal = [], uv = [], color = [], index = [], dir = V(0, 0, 0), side = V(0, 0, 0), up = V(0, 0, 0), at = V(0, 0, 0), dark = new THREE.Color('#a8487c'), light = new THREE.Color('#ffe3ef'), c = new THREE.Color();
    for (const tip of tips) for (let i = 0, n = fine ? 46 : 30; i < n; i++) {
        const y = 1 - (i + 0.5) / n * 2, a = i * 2.39996 + seed, s = Math.sqrt(1 - y * y); dir.set(Math.cos(a) * s, y, Math.sin(a) * s); const r = 0.42 + rand() * 0.5;
        at.copy(tip).addScaledVector(dir, r).add(V(0, -Math.max(0, -y) * 0.12, 0)); side.set(-dir.z, 0.01, dir.x).normalize().applyAxisAngle(dir, rand() * 6.3); up.crossVectors(dir, side);
        c.copy(dark).lerp(light, clamp(0.5 + y * 0.42 + rand() * 0.22, 0, 1)); const w = 0.5 + rand() * 0.2, k = position.length / 3;
        for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { position.push(at.x + (side.x * x + up.x * z) * w, at.y + (side.y * x + up.y * z) * w, at.z + (side.z * x + up.z * z) * w); normal.push(dir.x, dir.y * 0.7 + 0.3, dir.z); uv.push((x + 1) / 2, (z + 1) / 2); color.push(c.r, c.g, c.b); }
        index.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    const g = new THREE.BufferGeometry(); for (const [name, list, n] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['color', color, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, n)); g.setIndex(index);
    return { group, flowers: g };
}

// Chuva de pétalas: o lugar de cada uma sai do tempo e do vento, sem custo por pétala no processador.
function createPetals(max) {
    const quad = new THREE.PlaneGeometry(0.1, 0.075, 2, 1), p = quad.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) * 0.5);
    const g = new THREE.InstancedBufferGeometry(); g.index = quad.index; g.setAttribute('position', p); g.setAttribute('uv', quad.attributes.uv);
    const seed = new Float32Array(max * 4), rand = tex.random(61); for (let i = 0; i < seed.length; i++) seed[i] = rand(); g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
        uniforms: air, side: THREE.DoubleSide, transparent: true, depthWrite: false,
        vertexShader: `attribute vec4 seed; uniform float uTime, uFlow; varying vec2 vUv; varying float vShade;
            void main() {
                float s = .6 + seed.w * .8, t = uTime * (1.4 + seed.w * 2.2) + seed.x * 40.;
                vec3 at = vec3(mod(seed.x * 26. + uFlow * s + sin(t * .5) * .5, 26.) - 13., mod(seed.y * 9. - uTime * .55 * s - uFlow * .12, 9.) - .1, 1.6 - seed.z * 17.);
                float a = t, b = t * .7 + seed.y * 9.;
                mat3 spin = mat3(cos(a), 0., -sin(a), 0., 1., 0., sin(a), 0., cos(a)) * mat3(1., 0., 0., 0., cos(b), sin(b), 0., -sin(b), cos(b));
                vec3 n = spin * vec3(0., 0., 1.); vShade = .5 + .5 * abs(n.y) + .25 * abs(n.z); vUv = uv;
                gl_Position = projectionMatrix * viewMatrix * vec4(at + spin * position, 1.);
            }`,
        fragmentShader: `varying vec2 vUv; varying float vShade;
            void main() { vec2 p = (vUv - .5) * 2.; if (p.x * p.x + p.y * p.y * 1.1 > 1. || p.x > .72 - abs(p.y) * .1 + abs(p.y) * .5) discard; gl_FragColor = vec4(mix(vec3(.95, .4, .62), vec3(1., .74, .86), vUv.x) * vShade, .92);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    }));
    m.frustumCulled = false; return m;
}

// Clarões em volta das luzes: dão o brilho em todos os níveis gráficos, mesmo sem pós-processamento.
function createHalos(list) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(h => h.at), 3)); g.setAttribute('size', new THREE.Float32BufferAttribute(list.map(h => h.size), 1)); g.setAttribute('tint', new THREE.Float32BufferAttribute(list.flatMap(h => new THREE.Color(h.color).toArray()), 3));
    const scale = { value: 800 }, gain = { value: 0.5 }, m = new THREE.Points(g, new THREE.ShaderMaterial({
        uniforms: { ...air, scale, gain, map: { value: glowDot() } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'attribute float size; attribute vec3 tint; uniform float scale, uTime, uLamps; varying vec3 vTint; void main() { vTint = tint * uLamps * (.93 + .07 * sin(uTime * 5. + position.x * 9. + position.z * 4.)); vec4 p = modelViewMatrix * vec4(position, 1.); p.z += .25; gl_Position = projectionMatrix * p; gl_PointSize = size * (.8 + .2 * uLamps) * scale / -p.z; }',
        fragmentShader: 'varying vec3 vTint; uniform sampler2D map; uniform float gain; void main() { gl_FragColor = vec4(vTint * texture2D(map, gl_PointCoord).a * gain, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'
    }));
    m.frustumCulled = false; m.renderOrder = 3; return { mesh: m, scale, gain };
}

// Luz ambiente refletida nos objetos: noite azul com focos quentes e uma janela clara por cima, que dá o brilho molhado do peixe.
function nightLight(renderer) {
    const room = new THREE.Scene(), put = (color, k, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
    room.background = new THREE.Color(0.1, 0.1, 0.22);
    put('#fff2dc', 9, 5, 2.4, -3, 6, 5); put('#9db6ff', 3, 4, 6, 7, 3, -5); put('#ff9448', 5, 2, 2, -7, 0.5, 2); put('#ff9448', 4, 2, 2, 7, 0, 3); put('#3a2438', 1, 14, 14, 0, -6, 0);
    const pmrem = new THREE.PMREMGenerator(renderer), target = pmrem.fromScene(room, 0.03); pmrem.dispose(); room.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); });
    return target.texture;
}

export async function createGarden({ renderer, scene, food, fine, breathe }) {
    scene.environment = nightLight(renderer); scene.environmentIntensity = 0.75; scene.fog = new THREE.FogExp2(MIST, 0.021);
    const sky = createSky(); scene.add(sky.mesh);
    const fuji = ridge(-420, 1700, 14, [0.022, 0.025, 0.1], [0.075, 0.036, 0.13], 3, [0, 47, 118]), near = [ridge(-330, 1500, 15, [0.013, 0.015, 0.06], [0.05, 0.027, 0.1], 14)];
    // Fileira escura de pinheiros onde o chão acaba.
    const pines = ridge(-62, 230, 3, [0.006, 0.01, 0.028], [0.034, 0.029, 0.1], 51, null, 0.9);
    scene.add(fuji, ...near, pines); await breathe();

    // ---- Luzes: principal quente pela frente, lua por trás desenhando o contorno ----
    const key = new THREE.DirectionalLight('#ffd9b8', 1.25); key.position.set(-5, 9, 8.5); key.target.position.set(0, 0.6, -1.5);
    Object.assign(key.shadow.camera, { left: -9, right: 9, top: 8, bottom: -8, near: 1, far: 30 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03; key.shadow.radius = 4;
    const moonlight = new THREE.DirectionalLight('#8ea6ff', 2.6); moonlight.position.set(5, 8, -9); const fill = new THREE.HemisphereLight('#6674d8', '#3a2030', 0.7);
    const lamps = [-1, 1].map(s => { const l = new THREE.PointLight('#ff8a3c', 9, 9, 1.8); l.position.set(s * 3, 2.1, 0.6); return l; });
    scene.add(key, key.target, moonlight, fill, ...lamps);

    const std = o => new THREE.MeshStandardMaterial(o), wood = tex.planks(), paper = paperLantern(), noise = tex.tileNoise(17, 6, 5);
    for (const t of [wood.map, wood.bump]) { t.repeat.set(1, 1); }
    wood.map.wrapS = wood.bump.wrapS = THREE.MirroredRepeatWrapping;
    const moss = tex.pixels(256, (u, v) => { const n = noise(u, v) * 0.6 + noise(u * 3, v * 3) * 0.4, fine = noise(u * 9, v * 9), k = 0.3 + n * 0.6 + fine * 0.45; return [50 * k, 74 * k, 58 * k]; });
    moss.repeat.set(16, 14);
    const M = {
        matte: std({ vertexColors: true, roughness: 0.85 }), gloss: std({ vertexColors: true, roughness: 0.25 }), lacquer: std({ vertexColors: true, roughness: 0.34, emissive: '#5a0c06', emissiveIntensity: 0.35 }),
        wood: std({ map: wood.map, bumpMap: wood.bump, bumpScale: 1.5, vertexColors: true, roughness: 0.42 }), stone: std({ vertexColors: true, roughness: 0.9 }),
        glow: std({ vertexColors: true, roughness: 0.6, emissive: '#ffb057', emissiveIntensity: 1.6 }),
        paper: std({ map: paper, emissiveMap: paper, emissive: '#ffffff', emissiveIntensity: 1, roughness: 0.7 })
    };
    const halos = [], lit = (x, y, z, size, color = '#ff8a3a') => halos.push({ at: [x, y, z], size, color });

    // ---- Chão, caminho de pedras e portal ----
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 80).rotateX(-Math.PI / 2), std({ map: moss, roughness: 0.95 })); ground.position.set(0, 0, -36); ground.receiveShadow = true; scene.add(ground);
    const b = new Batch(fine), rand = tex.random(90), stoneColor = () => ['#6d6f86', '#7d7c92', '#5c6078'][Math.floor(rand() * 3)];
    for (let i = 0; i < 17; i++) for (const s of [-1, 1]) { const w = 0.72 + rand() * 0.2; b.round('stone', stoneColor(), w, 0.14, 0.82, 0.06, s * 0.46 + (rand() - 0.5) * 0.14, 0.03, -0.6 - i * 1.02, 0, (rand() - 0.5) * 0.12, 0); }
    for (let i = 0; i < 34; i++) { const s = i % 2 ? 1 : -1, z = -0.5 - i * 0.55; b.add('stone', new THREE.DodecahedronGeometry(0.2 + rand() * 0.16, 1), stoneColor(), s * (1.28 + rand() * 0.16), 0.06, z, rand() * 3, rand() * 3, 0, 1.2, 0.8, 1); }
    scene.add(b.build(M));

    const torii = new THREE.Group(), t = new Batch(fine), red = '#a5230f', ink = '#1c1420';
    for (const s of [-1, 1]) {
        t.add('lacquer', new THREE.CylinderGeometry(0.2, 0.25, 4.9, 20), red, s * 2, 2.45, 0, 0, 0, s * 0.035); t.add('matte', new THREE.CylinderGeometry(0.31, 0.36, 0.55, 20), ink, s * 2.08, 0.27, 0); t.add('stone', new THREE.CylinderGeometry(0.46, 0.52, 0.2, 20), '#77788e', s * 2.08, 0.08, 0);
    }
    t.round('lacquer', red, 5, 0.26, 0.22, 0.05, 0, 3.95, 0); t.round('lacquer', red, 0.34, 0.66, 0.2, 0.05, 0, 4.42, 0);
    const beam = (color, width, tall, deep, y, lift, material) => { const g = new THREE.BoxGeometry(width, tall, deep, 28, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.abs(p.getX(i)) / (width / 2); p.setY(i, p.getY(i) + Math.pow(k, 2.4) * lift); p.setX(i, p.getX(i) + Math.sign(p.getX(i)) * (k > 0.99 && p.getY(i) > 0 ? 0.1 : 0)); } g.computeVertexNormals(); t.add(material, g, color, 0, y, 0); };
    beam(red, 5.9, 0.28, 0.36, 4.86, 0.3, 'lacquer'); beam(ink, 6.3, 0.17, 0.52, 5.08, 0.33, 'matte');
    t.round('matte', '#2a1216', 0.92, 0.6, 0.12, 0.04, 0, 4.42, 0.08); 
    const plaque = tex.draw(256, 150, (c, w, h) => { c.fillStyle = '#e9b45c'; c.fillRect(0, 0, w, h); c.fillStyle = '#3a120c'; c.font = '124px "Fredoka One", "Arial Black", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('SN', w / 2, h / 2 + 8); }, { repeat: false }), sign = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.41), std({ map: plaque, emissiveMap: plaque, emissive: '#ffffff', emissiveIntensity: 0.35 })); sign.position.set(0, 4.42, 0.145); torii.add(sign);
    // Corda sagrada com papéis dobrados.
    const rope = new THREE.CatmullRomCurve3([-1.9, -1, 0, 1, 1.9].map(x => V(x, 3.55 - 0.32 * (1 - (x / 1.9) ** 2), 0.05))); t.add('matte', new THREE.TubeGeometry(rope, 30, 0.07, 8), '#d8bd84');
    for (const k of [0.17, 0.39, 0.61, 0.83]) { const p = rope.getPointAt(k); for (let i = 0; i < 3; i++) t.box('matte', '#f4f1ff', 0.13, 0.17, 0.015, p.x + (i % 2 ? 0.05 : -0.03), p.y - 0.15 - i * 0.14, 0.07, 0, 0, i % 2 ? 0.25 : -0.25); }
    torii.add(t.build(M)); scene.add(torii); await breathe();

    // ---- Lados do jardim: o mesmo conjunto dos dois lados, que se afasta em tela larga ----
    const flower = std({ map: blossoms(), alphaTest: 0.4, side: THREE.DoubleSide, vertexColors: true, roughness: 0.8, emissive: '#7a2450', emissiveIntensity: 0.14, color: '#d3b3c6' });
    flower.onBeforeCompile = shader => { Object.assign(shader.uniforms, air); shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uWind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat swayPhase = uTime * (1.1 + uWind * .25) + position.x * 1.3 + position.z * 1.7 + modelMatrix[3].x;\ntransformed += vec3(sin(swayPhase), sin(swayPhase * 1.7) * .35, cos(swayPhase * .8) * .5) * .035 * uWind * smoothstep(1.5, 4., position.y);'); };
    const trees = [cherry(3, fine), cherry(12, fine)], wings = [-1, 1].map(() => new THREE.Group()), back = [-1, 1].map(() => new THREE.Group()); await breathe();
    const plant = (to, kind, x, z, size, turn) => { const g = new THREE.Group(), { group, flowers } = trees[kind]; g.add(group.clone(), new THREE.Mesh(flowers, flower)); g.position.set(x, 0, z); g.scale.setScalar(size); g.rotation.y = turn; to.add(g); };
    plant(wings[0], 0, -1.3, -4.6, 1.16, 0.3); plant(wings[1], 1, 1.5, -5.4, 1.22, 2.6);
    plant(back[0], 1, -1.6, -10.5, 1.3, 1.2); plant(back[0], 0, -6, -9, 1.5, 4); plant(back[1], 0, 1.9, -11.5, 1.35, 5.2); plant(back[1], 1, 6.2, -9.5, 1.5, 0.5);

    const toro = (to, x, z, size) => { // lanterna de pedra
        const s = new Batch(fine), c = '#83859c', put = (g, color, y, material = 'stone', turn = Math.PI / 4) => s.add(material, g, color, x, y * size, z, 0, turn, 0, size, size, size);
        put(new THREE.CylinderGeometry(0.34, 0.42, 0.18, 6), c, 0.09); put(new THREE.CylinderGeometry(0.13, 0.17, 0.75, 12), c, 0.5); put(new THREE.CylinderGeometry(0.36, 0.2, 0.16, 6), c, 0.94); put(new THREE.BoxGeometry(0.3, 0.34, 0.3), '#ffb35c', 1.19, 'glow');
        for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.add('stone', new THREE.BoxGeometry(0.08, 0.36, 0.08), c, x + dx * 0.16 * size, 1.19 * size, z + dz * 0.16 * size, 0, 0, 0, size, size, size);
        put(new THREE.CylinderGeometry(0.1, 0.52, 0.26, 6), c, 1.48); put(new THREE.SphereGeometry(0.1, 10, 8), c, 1.67); to.add(s.build(M)); return [x, 1.19 * size, z];
    };
    const path = new THREE.Group(); scene.add(path, ...wings, ...back);
    for (const [x, z, k] of [[-1.95, -2.6, 0.95], [1.95, -2.6, 0.95], [-2, -7.4, 0.95], [2, -7.4, 0.95]]) lit(...toro(path, x, z, k), 1.3);
    // Arbustos podados em bola.
    for (const [side, group] of wings.entries()) {
        const s = new Batch(fine), q = side ? 1 : -1;
        for (const [x, z, r] of [[-0.3, -2.2, 0.55], [0.7, -2.9, 0.75], [2, -2.4, 0.62], [3.2, -3.1, 0.85], [-0.6, -6.6, 0.6]]) {
            const round = new THREE.IcosahedronGeometry(r, fine ? 5 : 3); round.deleteAttribute('normal'); round.deleteAttribute('uv'); const g = mergeVertices(round, 1e-3), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const n = 1 + (noise(p.getX(i) * 1.7 + x, p.getY(i) * 1.7 + p.getZ(i)) - 0.5) * 0.28; p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.82, p.getZ(i) * n); } g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2)); g.computeVertexNormals();
            s.add('matte', g, ['#2c5a48', '#366a4a', '#254c46'][Math.floor(rand() * 3)], q * x, r * 0.45, z);
        }
        group.add(s.build(M));
    }
    await breathe();

    // ---- Lanternas de papel: duas grandes perto do balcão e um varal de cada lado, até o portal ----
    const shell = new THREE.LatheGeometry([[0.1, -0.33], [0.2, -0.3], [0.285, -0.17], [0.31, 0], [0.285, 0.17], [0.2, 0.3], [0.1, 0.33]].map(([r, y]) => new THREE.Vector2(r, y)), 24), lid = mergeGeometries([new THREE.CylinderGeometry(0.13, 0.13, 0.06, 16).translate(0, 0.35, 0), new THREE.CylinderGeometry(0.13, 0.13, 0.06, 16).translate(0, -0.35, 0), new THREE.CylinderGeometry(0.012, 0.012, 0.3, 5).translate(0, 0.5, 0), new THREE.CylinderGeometry(0.035, 0.012, 0.26, 8).translate(0, -0.5, 0)]), dark = std({ color: '#1a1016', roughness: 0.6 });
    const hanging = [], SPOTS = 12, paperMesh = new THREE.InstancedMesh(shell, M.paper, SPOTS), lidMesh = new THREE.InstancedMesh(lid, dark, SPOTS); paperMesh.frustumCulled = lidMesh.frustumCulled = false; scene.add(paperMesh, lidMesh);
    const cords = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#0d0912' })); cords.frustumCulled = false; scene.add(cords);

    // ---- Balcão: madeira clara, tábua, molho e peças de sushi nas pontas ----
    const counter = new Batch(fine), slab = new RoundedBoxGeometry(18, 0.16, 1.5, 3, 0.05), suv = slab.attributes.uv, sp = slab.attributes.position; for (let i = 0; i < suv.count; i++) suv.setXY(i, sp.getX(i) * 0.2, sp.getZ(i) * 0.25 + 0.06);
    counter.add('wood', slab, '#ffd9a8', 0, 0.94, 1.85); counter.box('matte', '#4a1f1c', 18, 0.9, 1.2, 0, 0.42, 1.8); counter.round('lacquer', '#c22c1a', 18, 0.07, 0.07, 0.02, 0, 0.9, 2.6);
    scene.add(counter.build(M));
    const sides = [-1, 1].map(() => new THREE.Group()), board = (to, q) => { const s = new Batch(fine); s.round('wood', '#e9b06c', 1.15, 0.06, 0.5, 0.02, 0, 1.11, 1.75); for (const x of [-0.4, 0.4]) s.box('wood', '#c98b4c', 0.08, 0.07, 0.46, x, 1.05, 1.75); to.add(s.build(M)); };
    board(sides[0]); board(sides[1]);
    const show = (to, id, x, y, z, size, turn) => { const g = food.take(id); g.position.set(x, y, z); g.scale.setScalar(size); g.rotation.set(0, turn, 0); g.traverse(m => { m.castShadow = m.isMesh; }); to.add(g); };
    for (let i = 0; i < 3; i++) { show(sides[0], 'sushi', -0.36 + i * 0.36, 1.215, 1.75, 0.33, 1.15); show(sides[1], 'sashimi', -0.36 + i * 0.36, 1.235, 1.75, 0.33, 0.4); }
    const extras = new Batch(fine), lathe = (material, color, line, x, y, z, k = 1) => extras.add(material, new THREE.LatheGeometry(line.map(([r, h]) => new THREE.Vector2(r, h)), 24), color, x, y, z, 0, 0, 0, k, k, k);
    lathe('gloss', '#2a0f0a', [[0, 0], [0.1, 0], [0.12, 0.04], [0.115, 0.17], [0.05, 0.25], [0.045, 0.3], [0, 0.3]], -0.92, 1.02, 1.6); lathe('gloss', '#d8301c', [[0, 0.29], [0.058, 0.29], [0.058, 0.35], [0, 0.37]], -0.92, 1.02, 1.6);
    lathe('gloss', '#31466f', [[0, 0], [0.07, 0], [0.13, 0.05], [0.14, 0.07], [0.12, 0.06], [0, 0.035]], -0.9, 1.02, 2.05); extras.add('gloss', new THREE.CircleGeometry(0.11, 20).rotateX(-Math.PI / 2), '#1a0805', -0.9, 1.07, 2.05);
    sides[0].add(extras.build(M)); scene.add(...sides); await breathe();

    const petals = createPetals(fine ? 420 : 260); scene.add(petals);
    const halo = createHalos([...halos, ...Array.from({ length: SPOTS }, () => ({ at: [0, 0, 0], size: 1.9, color: '#ff8c3c' }))]), lampAt = halos.length; scene.add(halo.mesh);

    let fire = 0;
    const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), e = new THREE.Euler(), at = V(0, 0, 0), size = V(1, 1, 1);
    return {
        key, petals, halo,
        // half(d): meia largura visível a d metros da câmera. Em tela estreita tudo se aproxima do centro; em larga, abre.
        layout(half, portrait, camera) {
            torii.position.z = portrait ? -11.5 : -9; torii.scale.setScalar(portrait ? 1.02 : 1.12);
            const edge = clamp(half(11.8), 2.9, 7.5); wings[0].position.x = -edge; wings[1].position.x = edge;
            const far = clamp(half(17.5), 4.4, 11); back[0].position.x = -far; back[1].position.x = far;
            const close = half(5.3); sides[0].position.x = -clamp(close - 0.55, 0.78, 4.4); sides[1].position.x = clamp(close - 0.72, 0.95, 3.4); sides[1].visible = close > 1.5;
            lamps.forEach((l, i) => { l.position.x = (i ? 1 : -1) * clamp(half(6.6) * 0.8, 1.3, 4.5); });
            fuji.position.x = -0.06 * half(420); sky.size.value = portrait ? 0.088 : 0.098;
            // A lua fica à direita, atrás do telhado do portal.
            sky.moon.set(half(1) * (portrait ? 0.4 : 0.36), portrait ? 0.335 : 0.3, -1).normalize();
            // Varais: do alto da árvore até o portal, mais as duas lanternas grandes da frente.
            hanging.length = 0; const line = [];
            for (const s of [-1, 1]) {
                const from = V(s * Math.min(edge + 0.5, half(9.5) * 1.15), 5.1, -2.3), to = V(s * 2.6 * torii.scale.x, 5 * torii.scale.x, torii.position.z), curve = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1].map(k => from.clone().lerp(to, k).add(V(0, -Math.sin(k * Math.PI) * 0.75, 0)));
                for (let i = 0; i < 10; i++) line.push(curve[i], curve[i + 1]);
                for (const k of [2, 4, 6, 8]) hanging.push({ at: curve[k].clone().add(V(0, -0.62, 0)), size: 1 });
                const x = s * clamp(half(7.3) * 0.86, 1.35, 5.2); hanging.push({ at: V(x, portrait ? 3.55 : 3.35, -0.1), size: portrait ? 0.95 : 1.25 }); line.push(V(x, 3.6, -0.1), V(x, 9, -0.1));
            }
            cords.geometry.dispose(); cords.geometry = new THREE.BufferGeometry().setFromPoints(line);
            halo.mesh.geometry.attributes.size.needsUpdate = true;
        },
        // heat: 0 até o nível 4, e sobe aos poucos até 1. calm: movimento reduzido.
        update(dt, time, heat, calm) {
            fire += (heat - fire) * Math.min(1, dt * 0.8);
            air.uTime.value = calm ? 1 : time; air.uWind.value = 1 + fire * 2.6; if (!calm) air.uFlow.value += dt * (0.55 + fire * 2.6);
            const glow = 1 + fire * 1.15, flicker = calm ? 1 : 1 + Math.sin(time * 7.3) * 0.03 + Math.sin(time * 11.9) * 0.02; air.uLamps.value = glow; M.paper.emissiveIntensity = 1.05 * glow; M.glow.emissiveIntensity = 1.6 * glow; for (const l of lamps) l.intensity = 9 * glow * flicker;
            sky.heat.value = fire; petals.geometry.instanceCount = Math.round(petals.geometry.attributes.seed.count * (calm ? 0.16 : 0.3 + fire * 0.7));
            const where = halo.mesh.geometry.attributes.position, swing = calm ? 0 : 0.05 + fire * 0.13;
            hanging.forEach((h, i) => {
                const a = Math.sin(time * (1.3 + fire) + i * 1.7) * swing; turn.setFromEuler(e.set(a * 0.5, i * 0.9 + 0.4, a)); at.copy(h.at).add(V(Math.sin(a) * 0.5 * h.size, 0, 0)); matrix.compose(at, turn, size.setScalar(h.size));
                paperMesh.setMatrixAt(i, matrix); lidMesh.setMatrixAt(i, matrix); where.setXYZ(lampAt + i, at.x, at.y, at.z);
            });
            paperMesh.count = lidMesh.count = hanging.length; paperMesh.instanceMatrix.needsUpdate = lidMesh.instanceMatrix.needsUpdate = where.needsUpdate = true;
        }
    };
}
