// Céu, sol, névoa e a curvatura da pista (só visual), compartilhados por todos os materiais do cenário.
import * as THREE from 'three';
import { END } from './corner.js';

// Sol baixo sobre o mar, à frente e à esquerda. A luz usa um ângulo um pouco mais alto para as sombras não sumirem no horizonte.
export const SUN = new THREE.Vector3(-0.358, 0.084, -0.934).normalize();
export const SUN_LIGHT = new THREE.Vector3(-0.5, 0.5, -0.7).normalize();

export const shared = {
    uSun: { value: SUN },
    uFogDensity: { value: 0.0040 },
    uCurve: { value: 0 },   // desvio lateral ao longe
    uHill: { value: 0 },    // altura das ondulações
    uTravel: { value: 0 },  // distância percorrida, para as ondulações correrem com a pista
    uTime: { value: 0 },
    uSky: { value: null },
    uTurn: { value: new THREE.Vector2(1, 0) },  // cosseno e seno do giro do céu nas curvas
    uStreet: { value: new THREE.Matrix4().makeTranslation(0, 0, 1e5) }, // do mundo para a avenida, com a esquina do restaurante na origem; longe quando não há esquina
    uFar: { value: 185 }                         // distância em que a rua termina de sumir na névoa
};
const SUN_BASE = SUN.clone(), LIGHT_BASE = SUN_LIGHT.clone();

// Um ambiente por etapa, na ordem em que a entrega avança: ida, volta, ida, volta. As idas usam uma trilha e as voltas, outra. As cores viram uniforms com o mesmo nome;
// pares são [longe do sol, perto do sol]. lamps: força das luzes de lojas, postes e lanternas.
// music: trilha da etapa, um dos nomes de SONGS em js/audio.js.
export const MOODS = [
    { name: 'Fim de tarde', music: 'corrida', sun: 0.084, density: 0.004, light: ['#ffb869', 4.4], fill: ['#ffb9a0', 1.15], env: 1, lamps: 1, rays: 0.5, wet: 0, uCover: 0.5, uStars: 0, uDeep: 1,
        uFogCool: [0.55, 0.34, 0.36], uFogSun: [0.95, 0.38, 0.16], uMidCool: [0.27, 0.29, 0.5], uMidSun: [0.66, 0.36, 0.33], uTop: [0.05, 0.14, 0.42], uHalo: [0.42, 0.17, 0.05], uCore: [0.9, 0.42, 0.13],
        uCloudDark: [0.34, 0.22, 0.36], uCloudLit: [1.5, 0.68, 0.38], uGround: [0.46, 0.29, 0.19], uDisc: [6, 3.3, 1.2], uRay: [1.25, 0.72, 0.32], uPath: [1.1, 0.34, 0.06], uGlint: [4.8, 2, 0.5], uFoam: [1.5, 1.16, 0.92] },
    { name: 'Pôr do sol', music: 'seaside', sun: 0.034, density: 0.0042, light: ['#ff8a52', 3.7], fill: ['#e8a0b8', 1.2], env: 1.05, lamps: 1.5, rays: 0.5, wet: 0, uCover: 0.47, uStars: 0.15, uDeep: 0.75,
        uFogCool: [0.4, 0.2, 0.32], uFogSun: [1.02, 0.27, 0.09], uMidCool: [0.2, 0.15, 0.4], uMidSun: [0.7, 0.22, 0.28], uTop: [0.035, 0.05, 0.26], uHalo: [0.48, 0.13, 0.03], uCore: [0.9, 0.3, 0.07],
        uCloudDark: [0.24, 0.11, 0.27], uCloudLit: [1.65, 0.42, 0.28], uGround: [0.36, 0.2, 0.18], uDisc: [6.5, 2.3, 0.5], uRay: [1.3, 0.52, 0.2], uPath: [1.15, 0.24, 0.04], uGlint: [5, 1.4, 0.35], uFoam: [1.4, 0.88, 0.78] },
    { name: 'Noite na orla', music: 'corrida', sun: 0.15, density: 0.0042, light: ['#a9c4ff', 1.9], fill: ['#ffb27a', 1.3], env: 1.7, lamps: 2.1, rays: 0.15, wet: 0, uCover: 0.56, uStars: 1, uDeep: 0.3,
        uFogCool: [0.07, 0.085, 0.18], uFogSun: [0.16, 0.22, 0.38], uMidCool: [0.035, 0.05, 0.14], uMidSun: [0.07, 0.1, 0.23], uTop: [0.01, 0.018, 0.07], uHalo: [0.03, 0.04, 0.07], uCore: [0.1, 0.13, 0.19],
        uCloudDark: [0.04, 0.05, 0.1], uCloudLit: [0.2, 0.24, 0.36], uGround: [0.1, 0.08, 0.1], uDisc: [1.9, 2.05, 2.3], uRay: [0.5, 0.65, 1], uPath: [0.16, 0.24, 0.42], uGlint: [1.5, 1.9, 2.6], uFoam: [0.34, 0.42, 0.6] },
    { name: 'Chuva na orla', music: 'seaside', sun: 0.15, density: 0.006, light: ['#c9d6e6', 1.5], fill: ['#ffd0a8', 0.9], env: 1.15, lamps: 1.8, rays: 0, wet: 1, uCover: 0.28, uStars: 0, uDeep: 0.6,
        uFogCool: [0.33, 0.38, 0.43], uFogSun: [0.46, 0.47, 0.48], uMidCool: [0.24, 0.28, 0.34], uMidSun: [0.33, 0.35, 0.39], uTop: [0.14, 0.17, 0.23], uHalo: [0.05, 0.05, 0.05], uCore: [0.08, 0.08, 0.07],
        uCloudDark: [0.16, 0.19, 0.24], uCloudLit: [0.44, 0.46, 0.5], uGround: [0.24, 0.24, 0.25], uDisc: [0, 0, 0], uRay: [0, 0, 0], uPath: [0.34, 0.37, 0.4], uGlint: [0.7, 0.76, 0.82], uFoam: [0.8, 0.86, 0.9] }
];
for (const [key, value] of Object.entries(MOODS[0])) if (key.startsWith('u')) shared[key] = { value: Array.isArray(value) ? new THREE.Color(...value) : value };

export const BEND = `
uniform float uCurve, uHill, uTravel;
vec4 bendWorld(vec4 p) {
    float d = max(0., -p.z);
    float far = d * d / (1. + d * .012);
    p.x += uCurve * far;
    float land = smoothstep(-17., -9., p.x - uCurve * far);
    p.y += uHill * land * (sin((d + uTravel) * .045) - sin(uTravel * .045)) * smoothstep(0., 40., d);
    return p;
}`;
export const FOG = `
uniform vec3 uSun, uFogSun, uFogCool;
uniform float uFogDensity;
uniform vec2 uTurn;
vec3 skyDirection(vec3 d) { return vec3(d.x * uTurn.x + d.z * uTurn.y, d.y, d.z * uTurn.x - d.x * uTurn.y); }
vec3 applyHaze(vec3 color, vec3 ray) {
    float d = length(ray);
    float amount = 1. - exp(-pow(d * uFogDensity, 1.5));
    float toSun = pow(max(dot(normalize(vec3(ray.x, 0., ray.z)), normalize(vec3(uSun.x, 0., uSun.z))), 0.), 8.);
    return mix(color, mix(uFogCool, uFogSun, toSun), amount);
}`;

// A esquina abre um vão no comércio da avenida: loja, vaso, poste e fio que cairiam nele somem inteiros; o piso é recortado no fragmento.
// anchor é o lugar de cada objeto no trecho (0 em tudo o que não é da avenida). O fio (x 3,75) some até o poste seguinte, para não ficar solto.
// Os limites são quebrados de propósito: um objeto exatamente em cima deles piscaria.
const OPENING = `
uniform mat4 uStreet;
attribute vec2 anchor;
bool inOpening() {
    if (anchor.x < 3.5) return false;
    float ahead = -(uStreet * modelMatrix * vec4(anchor.x, 0., anchor.y, 1.)).z;
    return ahead > ${(-END.s - 5.137).toFixed(3)} && ahead < (anchor.x < 3.7 ? 3.637 : anchor.x < 3.78 ? 42.137 : anchor.x > 15. ? 24.137 : 18.637);
}`;
// A sombra do que some também precisa sumir.
export function openingDepth() {
    const material = new THREE.MeshDepthMaterial();
    material.onBeforeCompile = shader => {
        shader.uniforms.uStreet = shared.uStreet;
        shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${OPENING}`).replace('#include <begin_vertex>', '#include <begin_vertex>\nif (inOpening()) transformed.y -= 60.;');
    };
    return material;
}

// Injeta curvatura e névoa num material padrão. As sombras continuam calculadas no mundo plano.
export function worldMaterial(material) {
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, shared);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\n${BEND}\n${OPENING}\nvarying vec3 vSpot;\nvarying vec3 vRay;`)
            .replace('#include <project_vertex>', `
                vec4 mvPosition = vec4(transformed, 1.);
                #ifdef USE_INSTANCING
                    mvPosition = instanceMatrix * mvPosition;
                #endif
                mvPosition = modelMatrix * mvPosition;
                vSpot = anchor.x == 0. ? vec3(0.) : (uStreet * mvPosition).xyz;
                if (inOpening()) mvPosition.y -= 60.;
                mvPosition = bendWorld(mvPosition);
                vRay = mvPosition.xyz - cameraPosition;
                mvPosition = viewMatrix * mvPosition;
                gl_Position = projectionMatrix * mvPosition;`);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>\n${FOG}\nuniform float uFar;\nvarying vec3 vSpot;\nvarying vec3 vRay;`)
            .replace('#include <clipping_planes_fragment>', `if (vSpot.x > 3.05 && vSpot.y < .5 && vSpot.z > -3.5 && vSpot.z < ${END.s.toFixed(3)}) discard;\n#include <clipping_planes_fragment>`)
            .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = applyHaze(gl_FragColor.rgb, vRay);\ngl_FragColor.rgb = mix(gl_FragColor.rgb, applyHaze(gl_FragColor.rgb, vRay * 5.), smoothstep(uFar * .6, uFar, length(vRay)));\n#include <tonemapping_fragment>');
    };
    material.customProgramCacheKey = () => 'orla';
    return material;
}

const SKY_FRAGMENT = `
varying vec2 vUv;
uniform vec3 uSun, uFogCool, uFogSun, uMidCool, uMidSun, uTop, uHalo, uCore, uCloudDark, uCloudLit, uGround;
uniform float uCover, uStars;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += noise(p) * a; p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
void main() {
    float phi = (vUv.x - .5) * 6.2831853, theta = (vUv.y - .5) * 3.1415927;
    vec3 dir = vec3(cos(theta) * cos(phi), sin(theta), cos(theta) * sin(phi));
    float h = max(dir.y, 0.);
    float sunny = max(dot(dir, uSun), 0.);
    float side = max(dot(normalize(dir.xz + 1e-5), normalize(uSun.xz)), 0.);
    vec3 horizon = mix(uFogCool, uFogSun, pow(side, 8.));
    vec3 middle = mix(uMidCool, uMidSun, side);
    vec3 color = mix(horizon, middle, smoothstep(0., .2, h));
    color = mix(color, uTop, smoothstep(.12, .8, h));
    vec3 cell = dir * 330.;
    color += uStars * step(.9975, hash(floor(cell.xy) + floor(cell.z) * 17.)) * smoothstep(.5, .1, length(fract(cell) - .5)) * smoothstep(.04, .3, h) * 1.4;
    color += uHalo * pow(sunny, 40.) + uCore * pow(sunny, 420.);
    // Nuvens altas e esticadas, acesas por baixo e pelo lado do sol.
    vec2 p = dir.xz / (h + .16) * vec2(1.1, 1.5) + 4.;
    float body = fbm(p * 1.1);
    float cover = smoothstep(uCover, uCover + .22, body) * smoothstep(.02, .12, h);
    float lit = clamp((fbm(p * 1.1 + normalize(uSun.xz) * .16) - body) * -4. + .55, 0., 1.);
    vec3 cloud = mix(uCloudDark, uCloudLit, lit * (.45 + .55 * side));
    color = mix(color, cloud, cover * .88);
    // Abaixo do horizonte: chão quente que rebate luz nos objetos.
    color = mix(color, uGround, smoothstep(0., -.08, dir.y));
    gl_FragColor = vec4(color, 1.);
}`;

export function createSky(renderer, scene) {
    const target = new THREE.WebGLRenderTarget(2048, 1024, { type: THREE.HalfFloatType, depthBuffer: false });
    target.texture.wrapS = THREE.RepeatWrapping;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: shared, depthTest: false,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: SKY_FRAGMENT
    }));
    quad.frustumCulled = false;
    const temp = new THREE.Scene(); temp.add(quad);
    const pmrem = new THREE.PMREMGenerator(renderer);
    target.texture.mapping = THREE.EquirectangularReflectionMapping;
    shared.uSky.value = target.texture;
    let environment = null;
    // Repinta o céu e a luz que ele joga na cena.
    const paint = () => {
        SUN.copy(SUN_BASE); renderer.setRenderTarget(target); renderer.render(temp, new THREE.Camera()); renderer.setRenderTarget(null);
        environment?.dispose(); environment = pmrem.fromEquirectangular(target.texture); scene.environment = environment.texture;
    };

    const dome = new THREE.Mesh(new THREE.SphereGeometry(800, 48, 24), new THREE.ShaderMaterial({
        uniforms: shared, side: THREE.BackSide, depthWrite: false,
        vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); gl_Position = p.xyww; }`,
        fragmentShader: `${FOG} varying vec3 vDir; uniform sampler2D uSky; uniform vec3 uDisc;
            void main() {
                vec3 d = normalize(vDir);
                vec3 s = skyDirection(d);
                vec3 c = textureLod(uSky, vec2(atan(s.z, s.x) * .15915494 + .5, asin(clamp(s.y, -1., 1.)) * .31830989 + .5), 0.).rgb;
                c += uDisc * smoothstep(.99935, .9996, dot(d, uSun));
                gl_FragColor = vec4(c, 1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    }));
    dome.frustumCulled = false; dome.renderOrder = -10;
    scene.add(dome);
    return paint;
}

export function createLights(scene) {
    const sun = new THREE.DirectionalLight('#ffb869', 4.4);
    sun.target.position.set(0, 0, -14);
    Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 5, far: 130 });
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.035; sun.shadow.radius = 3;
    // Rebatida rosada vinda de trás da câmera: o mascote é visto de costas, contra o sol.
    const fill = new THREE.DirectionalLight('#ffb9a0', 1.15);
    fill.position.set(6, 7, 14);
    scene.add(sun, sun.target, fill);
    return { sun, fill };
}

// Troca o ambiente inteiro: cores, luzes, lojas acesas e pista molhada.
export function applyMood(mood, scene, { sun, fill }, materials, paintSky) {
    for (const [key, value] of Object.entries(mood)) if (key.startsWith('u')) { if (Array.isArray(value)) shared[key].value.setRGB(...value); else shared[key].value = value; }
    shared.uFogDensity.value = mood.density;
    SUN_BASE.set(-0.358, mood.sun, -0.934).normalize();
    sun.color.set(mood.light[0]); sun.intensity = mood.light[1]; fill.color.set(mood.fill[0]); fill.intensity = mood.fill[1];
    scene.environmentIntensity = mood.env;
    materials.glow.emissiveIntensity = 0.75 * mood.lamps; materials.sign.emissiveIntensity = 0.35 * mood.lamps; materials.coin.emissiveIntensity = 0.28 * mood.lamps;
    materials.shop.emissiveIntensity = 0.85 * Math.min(1.5, mood.lamps);
    materials.road.roughness = mood.wet ? 0.3 : 0.7; materials.walk.roughness = mood.wet ? 0.34 : 0.66;
    paintSky();
}

// Nas curvas a pista continua seguindo para -Z e quem gira é o céu: sol, luz, sombras, reflexos e morros juntos.
// Ângulo positivo leva o sol para a direita da tela.
export function turnSky(angle, scene, light, hills) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const turn = (from, to) => to.set(from.x * c - from.z * s, from.y, from.z * c + from.x * s);
    turn(SUN_BASE, SUN); turn(LIGHT_BASE, SUN_LIGHT);
    shared.uTurn.value.set(c, s);
    light.position.copy(SUN_LIGHT).multiplyScalar(60).add(light.target.position);
    scene.environmentRotation.set(0, -angle, 0);
    hills.rotation.y = -angle;
}

// Curvas da pista: devolve o giro do céu e a curvatura para uma distância percorrida.
// O céu gira só uma parte da curva, para o sol passear sobre o mar sem nunca ficar de frente para a pista.
const CURVE_LENGTH = 430, CURVE_SIZE = 0.31, CURVE_START = 0.36, SKY_SHARE = 0.25;
export function roadAt(distance) {
    const k = Math.PI * 2 / CURVE_LENGTH, x = distance * k - CURVE_START;
    return { turn: SKY_SHARE * CURVE_SIZE * (Math.sin(x) + Math.sin(CURVE_START)), curve: -0.5 * CURVE_SIZE * k * Math.cos(x) };
}
