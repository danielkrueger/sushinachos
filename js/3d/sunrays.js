// Último passe da imagem: raios de sol recortados por palmeiras e prédios, tom e cor final.
// A fonte é a própria cena: só o céu perto do sol passa do limite de brilho, então o que está na frente vira sombra no raio.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { SUN, shared } from './atmosphere.js';

const VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const quad = (uniforms, fragmentShader) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false }));

export class SunRaysPass extends Pass {
    constructor(camera) {
        super();
        this.camera = camera; this.needsSwap = false; this.strength = 0.5;
        this.a = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }); this.b = this.a.clone();
        const image = { value: null }, sun = { value: new THREE.Vector2() }, aspect = { value: 1 };
        this.u = { image, sun, aspect, reach: { value: 0 }, rays: { value: null }, power: { value: 0 }, uRay: shared.uRay };
        this.mask = quad(this.u, `varying vec2 vUv; uniform sampler2D image; uniform vec2 sun; uniform float aspect;
            void main() {
                vec3 c = texture2D(image, vUv).rgb; vec2 d = (vUv - sun) * vec2(aspect, 1.);
                gl_FragColor = vec4(smoothstep(1.7, 3.2, max(c.r, max(c.g, c.b))) * (1. - smoothstep(.07, .2, length(d))));
            }`);
        this.blur = quad(this.u, `varying vec2 vUv; uniform sampler2D rays; uniform vec2 sun; uniform float reach;
            void main() {
                vec2 move = (sun - vUv) * reach / 12.; float s = 0.;
                for (int i = 0; i < 12; i++) s += texture2D(rays, vUv + move * float(i)).r;
                gl_FragColor = vec4(s / 12.);
            }`);
        this.final = quad(this.u, `varying vec2 vUv; uniform sampler2D image, rays; uniform float power; uniform vec3 uRay;
            void main() {
                vec3 c = texture2D(image, vUv).rgb;
                if (power > 0.) c += uRay * texture2D(rays, vUv).r * power;
                gl_FragColor = vec4(c, 1.);
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }`);
    }
    setSize(w, h) { this.a.setSize(w >> 2, h >> 2); this.b.setSize(w >> 2, h >> 2); this.u.aspect.value = w / h; }
    render(renderer, writeBuffer, readBuffer) {
        const u = this.u, p = new THREE.Vector3().copy(SUN).multiplyScalar(500).add(this.camera.position), ahead = this.camera.getWorldDirection(new THREE.Vector3()).dot(SUN) > 0.1;
        p.project(this.camera); u.sun.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
        // Some aos poucos quando o sol sai do quadro.
        const out = Math.max(Math.abs(p.x), Math.abs(p.y));
        u.power.value = ahead ? this.strength * (1 - THREE.MathUtils.smoothstep(out, 0.95, 1.25)) : 0;
        u.image.value = readBuffer.texture;
        const draw = (target, pass, rays, reach) => { u.rays.value = rays; u.reach.value = reach; renderer.setRenderTarget(target); pass.render(renderer); };
        if (u.power.value > 0) {
            draw(this.a, this.mask, null, 0);
            draw(this.b, this.blur, this.a.texture, 0.075);
            draw(this.a, this.blur, this.b.texture, 0.9);
        }
        draw(null, this.final, this.a.texture, 0);
    }
    dispose() { this.a.dispose(); this.b.dispose(); for (const q of [this.mask, this.blur, this.final]) { q.material.dispose(); q.dispose(); } }
}

// Versão sem passe de imagem, para a qualidade baixa: clarão com raios fixos no céu, coberto pelo que estiver na frente.
export function createGlare(scene) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(520, 520), new THREE.ShaderMaterial({
        uniforms: { uRay: shared.uRay }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec2 vUv; uniform vec3 uRay; void main() {
            float d = length(vUv), a = atan(vUv.y, vUv.x), beams = .55 + .25 * sin(a * 9. + 1.) + .2 * sin(a * 23.);
            gl_FragColor = vec4(uRay * .8 * pow(max(0., 1. - d), 3.) * beams * .3, 1.);
        }`
    }));
    m.frustumCulled = false; scene.add(m);
    return { mesh: m, update(camera) { m.position.copy(SUN).multiplyScalar(600).add(camera.position); m.quaternion.copy(camera.quaternion); } };
}
