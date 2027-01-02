// Clima do skate: muda no meio da partida, sem corte. Cores e luzes andam de um ambiente ao outro e o céu antigo some por cima do novo.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { applyMood, shared, MOODS, FOG } from './atmosphere.js';

// Os climas da Entrega; a chuva daqui é de tempestade: céu mais escuro, para os raios aparecerem.
const dim = (mood, k, names) => ({ ...mood, ...Object.fromEntries(names.map(n => [n, mood[n].map(v => v * k)])) });
const CLIMATES = [...MOODS.slice(0, 3), { ...dim(MOODS[3], 0.5, ['uFogCool', 'uFogSun', 'uMidCool', 'uMidSun', 'uTop', 'uHalo', 'uCore', 'uCloudDark', 'uCloudLit', 'uGround', 'uPath', 'uGlint']), name: 'Chuva com raios', density: 0.0045, env: 1.6, lamps: 2.1 }];

const TIME = 4; // segundos da passagem
const a = new THREE.Color(), b = new THREE.Color();
const mix = (from, to, k) => from + (to - from) * k;
const light = (from, to, k) => [a.set(from[0]).lerp(b.set(to[0]), k).getHex(), mix(from[1], to[1], k)];
function blend(from, to, k) {
    const mood = { ...to };
    for (const key of Object.keys(to)) {
        if (key === 'light' || key === 'fill') mood[key] = light(from[key], to[key], k);
        else if (Array.isArray(to[key])) mood[key] = to[key].map((v, i) => mix(from[key][i], v, k));
        else if (typeof to[key] === 'number') mood[key] = mix(from[key], to[key], k);
    }
    return mood;
}

// onLight: o que mais acompanha as luzes, chamado a cada ajuste com o ambiente do instante.
export function createClimate({ scene, renderer, lights, materials, paintSky, calm, onLight }) {
    const old = new THREE.WebGLRenderTarget(1024, 512, { type: THREE.HalfFloatType, depthBuffer: false }); old.texture.wrapS = THREE.RepeatWrapping;
    const copy = new FullScreenQuad(new THREE.ShaderMaterial({
        uniforms: { uSky: shared.uSky }, depthTest: false, depthWrite: false,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: 'varying vec2 vUv; uniform sampler2D uSky; void main() { gl_FragColor = texture2D(uSky, vUv); }'
    }));
    const fade = { value: 0 };
    const dome = new THREE.Mesh(new THREE.SphereGeometry(800, 48, 24), new THREE.ShaderMaterial({
        uniforms: { ...shared, uSky: { value: old.texture }, fade }, side: THREE.BackSide, transparent: true, depthWrite: false,
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); gl_Position = p.xyww; }',
        fragmentShader: `${FOG} varying vec3 vDir; uniform sampler2D uSky; uniform float fade;
            void main() {
                vec3 s = skyDirection(normalize(vDir));
                gl_FragColor = vec4(textureLod(uSky, vec2(atan(s.z, s.x) * .15915494 + .5, asin(clamp(s.y, -1., 1.)) * .31830989 + .5), 0.).rgb, fade);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`
    }));
    dome.frustumCulled = false; dome.renderOrder = -9; dome.visible = false; scene.add(dome);

    let stage = 0, mood = CLIMATES[0], from = null, age = 0;
    const show = (now, paint) => { applyMood(now, scene, lights, materials, paint); onLight(now, now.wet > 0.35); };
    const self = {
        get stage() { return stage; }, get mood() { return mood; },
        set(next) { stage = next; mood = CLIMATES[next]; from = null; dome.visible = false; show(mood, paintSky); },
        change(next) {
            if (calm) { self.set(next); return; }
            const target = renderer.getRenderTarget(); renderer.setRenderTarget(old); copy.render(renderer); renderer.setRenderTarget(target);
            from = mood; stage = next; mood = CLIMATES[next]; age = 0; fade.value = 1; dome.visible = true;
            show(mood, paintSky); show(from, () => {});
        },
        update(dt) {
            if (!from) return;
            age += dt; const k = THREE.MathUtils.smoothstep(age, 0, TIME);
            fade.value = 1 - k; show(k < 1 ? blend(from, mood, k) : mood, () => {});
            if (k >= 1) { from = null; dome.visible = false; }
        }
    };
    return self;
}
