// Céu, sol, névoa e a curvatura da pista (só visual), compartilhados por todos os materiais do cenário.
import * as THREE from 'three';

// Sol baixo sobre o mar, à frente e à esquerda. A luz usa um ângulo um pouco mais alto para as sombras não sumirem no horizonte.
export const SUN = new THREE.Vector3(-0.358, 0.084, -0.934).normalize();
export const SUN_LIGHT = new THREE.Vector3(-0.5, 0.5, -0.7).normalize();

export const shared = {
    uSun: { value: SUN },
    uFogSun: { value: new THREE.Color(0.95, 0.38, 0.16) },
    uFogCool: { value: new THREE.Color(0.55, 0.34, 0.36) },
    uFogDensity: { value: 0.0040 },
    uCurve: { value: 0 },   // desvio lateral ao longe
    uHill: { value: 0 },    // altura das ondulações
    uTravel: { value: 0 },  // distância percorrida, para as ondulações correrem com a pista
    uTime: { value: 0 },
    uSky: { value: null },
    uTurn: { value: new THREE.Vector2(1, 0) },  // cosseno e seno do giro do céu nas curvas
    uFar: { value: 185 }                         // distância em que a rua termina de sumir na névoa
};
const SUN_BASE = SUN.clone(), LIGHT_BASE = SUN_LIGHT.clone();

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

// Injeta curvatura e névoa num material padrão. As sombras continuam calculadas no mundo plano.
export function worldMaterial(material) {
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, shared);
        shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\n${BEND}\nvarying vec3 vRay;`)
            .replace('#include <project_vertex>', `
                vec4 mvPosition = vec4(transformed, 1.);
                #ifdef USE_INSTANCING
                    mvPosition = instanceMatrix * mvPosition;
                #endif
                mvPosition = bendWorld(modelMatrix * mvPosition);
                vRay = mvPosition.xyz - cameraPosition;
                mvPosition = viewMatrix * mvPosition;
                gl_Position = projectionMatrix * mvPosition;`);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', `#include <common>\n${FOG}\nuniform float uFar;\nvarying vec3 vRay;`)
            .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb = applyHaze(gl_FragColor.rgb, vRay);\ngl_FragColor.rgb = mix(gl_FragColor.rgb, applyHaze(gl_FragColor.rgb, vRay * 5.), smoothstep(uFar * .6, uFar, length(vRay)));\n#include <tonemapping_fragment>');
    };
    material.customProgramCacheKey = () => 'orla';
    return material;
}

const SKY_FRAGMENT = `
varying vec2 vUv;
uniform vec3 uSun;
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
    vec3 horizon = mix(vec3(.55, .34, .36), vec3(.95, .38, .16), pow(side, 8.));
    vec3 middle = mix(vec3(.27, .29, .50), vec3(.66, .36, .33), side);
    vec3 top = vec3(.05, .14, .42);
    vec3 color = mix(horizon, middle, smoothstep(0., .2, h));
    color = mix(color, top, smoothstep(.12, .8, h));
    color += vec3(.42, .17, .05) * pow(sunny, 40.) + vec3(.9, .42, .13) * pow(sunny, 420.);
    // Nuvens altas e esticadas, acesas por baixo e pelo lado do sol.
    vec2 p = dir.xz / (h + .16) * vec2(1.1, 1.5) + 4.;
    float body = fbm(p * 1.1);
    float cover = smoothstep(.50, .72, body) * smoothstep(.02, .12, h);
    float lit = clamp((fbm(p * 1.1 + normalize(uSun.xz) * .16) - body) * -4. + .55, 0., 1.);
    vec3 cloud = mix(vec3(.34, .22, .36), vec3(1.5, .68, .38), lit * (.45 + .55 * side));
    color = mix(color, cloud, cover * .88);
    // Abaixo do horizonte: chão quente que rebate luz nos objetos.
    color = mix(color, vec3(.46, .29, .19), smoothstep(0., -.08, dir.y));
    gl_FragColor = vec4(color, 1.);
}`;

export function createSky(renderer, scene) {
    const target = new THREE.WebGLRenderTarget(2048, 1024, { type: THREE.HalfFloatType, depthBuffer: false });
    target.texture.wrapS = THREE.RepeatWrapping;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
        uniforms: { uSun: shared.uSun }, depthTest: false,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: SKY_FRAGMENT
    }));
    quad.frustumCulled = false;
    const temp = new THREE.Scene(); temp.add(quad);
    renderer.setRenderTarget(target); renderer.render(temp, new THREE.Camera()); renderer.setRenderTarget(null);
    quad.geometry.dispose(); quad.material.dispose();

    const pmrem = new THREE.PMREMGenerator(renderer);
    target.texture.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = pmrem.fromEquirectangular(target.texture).texture;
    pmrem.dispose();
    shared.uSky.value = target.texture;

    const dome = new THREE.Mesh(new THREE.SphereGeometry(800, 48, 24), new THREE.ShaderMaterial({
        uniforms: shared, side: THREE.BackSide, depthWrite: false,
        vertexShader: `varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); gl_Position = p.xyww; }`,
        fragmentShader: `${FOG} varying vec3 vDir; uniform sampler2D uSky;
            void main() {
                vec3 d = normalize(vDir);
                vec3 s = skyDirection(d);
                vec3 c = textureLod(uSky, vec2(atan(s.z, s.x) * .15915494 + .5, asin(clamp(s.y, -1., 1.)) * .31830989 + .5), 0.).rgb;
                c += vec3(6., 3.3, 1.2) * smoothstep(.99935, .9996, dot(d, uSun));
                gl_FragColor = vec4(c, 1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    }));
    dome.frustumCulled = false; dome.renderOrder = -10;
    scene.add(dome);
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
    return sun;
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
