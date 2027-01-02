// O que o corte solta no Sushi Ninja: metades, cacos, arroz, gotas, faíscas, pontos e o rastro de luz.
// Tudo vive no plano das comidas (ver ninja.js): medidas em px da tela, y para cima e z na direção de quem joga.
import * as THREE from 'three';
import { disposePiece, grain } from './ninja-food.js';

const Z = new THREE.Vector3(0, 0, 1), BITS = 150, DROPS = 130, SPARKS = 90, FLASHES = 6, TRAIL = 22, SMOOTH = 4;
const spread = n => (Math.random() - 0.5) * 2 * n;
const TINTS = { sushi: ['#7a2c0a', '#a8460f'], sashimi: ['#7a2c0a', '#a8460f'], temaki: ['#7a2c0a', '#a8460f'], special: ['#ffc53a', '#8a4a20'], glass: ['#4cc4f2', '#a8ecff'], plate: ['#dfe7fa', '#3a67d8'] };
const GLOW = { sushi: '#ffb482', sashimi: '#ff8aa0', temaki: '#a8f0b0', special: '#ffd45a', glass: '#8fe4ff', plate: '#ffffff' };

export function createEffects(plane, food, fine) {
    const M = food.materials, pieces = [], turn = new THREE.Quaternion(), matrix = new THREE.Matrix4(), at = new THREE.Vector3(), size = new THREE.Vector3(), tint = new THREE.Color();
    let gravity = 500, top = 400;

    // ---- Grãos e gotas: malhas repetidas de tamanho fixo ----
    function swarm(geometry, material, max, tinted) {
        const mesh = new THREE.InstancedMesh(geometry, material, max), list = Array.from({ length: max }, () => ({ life: 0, total: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), axis: new THREE.Vector3(), spin: 0, size: 1 })); let next = 0;
        mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (tinted) for (let i = 0; i < max; i++) mesh.setColorAt(i, tint.set('#ffffff'));
        mesh.count = 0; plane.add(mesh);
        return {
            add(x, y, z, vx, vy, vz, radius, life, color) {
                const o = list[next]; o.p.set(x, y, z); o.v.set(vx, vy, vz); o.axis.randomDirection(); o.q.random(); o.spin = 4 + Math.random() * 12; o.size = radius; o.life = o.total = life; if (tinted) { mesh.setColorAt(next, tint.set(color)); mesh.instanceColor.needsUpdate = true; } next = (next + 1) % max;
            },
            clear() { for (const o of list) o.life = 0; mesh.count = 0; },
            update(dt, stretch) {
                let last = -1;
                list.forEach((o, i) => {
                    if (o.life > 0) { o.life -= dt; o.v.y -= gravity * dt; o.p.addScaledVector(o.v, dt); last = i; }
                    const k = o.life > 0 ? Math.min(1, o.life / o.total * 3) * o.size : 0, pull = stretch && k ? Math.min(0.9, o.v.length() / 900) : 0;
                    if (pull) turn.setFromUnitVectors(Z, at.copy(o.v).normalize()); else turn.copy(o.q.premultiply(turn.setFromAxisAngle(o.axis, o.spin * dt)));
                    mesh.setMatrixAt(i, matrix.compose(o.p, turn, size.set(k * (1 - pull * 0.35), k * (1 - pull * 0.35), k * (1 + pull))));
                });
                mesh.count = last + 1; mesh.instanceMatrix.needsUpdate = true;
            }
        };
    }
    const bits = swarm(grain(fine), M.rice, BITS, false), drops = swarm(new THREE.SphereGeometry(1, fine ? 12 : 8, fine ? 9 : 6), new THREE.MeshStandardMaterial({ roughness: 0.08, emissive: '#ffffff', emissiveIntensity: 0.05 }), DROPS, true);

    // ---- Faíscas ----
    const sparkGeometry = new THREE.BufferGeometry(), where = new Float32Array(SPARKS * 3), colors = new Float32Array(SPARKS * 4), wide = new Float32Array(SPARKS), scale = { value: 1 };
    for (const [name, array, n] of [['position', where, 3], ['tint', colors, 4], ['size', wide, 1]]) sparkGeometry.setAttribute(name, new THREE.BufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage));
    const sparks = new THREE.Points(sparkGeometry, new THREE.ShaderMaterial({
        uniforms: { scale }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        vertexShader: 'attribute vec4 tint; attribute float size; uniform float scale; varying vec4 vTint; void main() { vTint = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_PointSize = size * scale; }',
        fragmentShader: 'varying vec4 vTint; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vTint.rgb * vTint.a * (smoothstep(1., 0., d) * .3 + smoothstep(.4, .1, d) * .6), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'
    })), sparkList = Array.from({ length: SPARKS }, () => ({ life: 0, total: 1, vx: 0, vy: 0, size: 0 })); let nextSpark = 0;
    sparks.frustumCulled = false; sparks.renderOrder = 6; plane.add(sparks);
    function spark(x, y, vx, vy, radius, life, color) {
        const i = nextSpark, s = sparkList[i]; nextSpark = (nextSpark + 1) % SPARKS; where.set([x, y, 6], i * 3); tint.set(color); colors.set([tint.r, tint.g, tint.b, 1], i * 4); Object.assign(s, { life, total: life, vx, vy, size: radius });
    }

    // ---- Lampejo do corte: um risco fino que abre e some ----
    const flashes = Array.from({ length: FLASHES }, () => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
            uniforms: { k: { value: 1 }, tint: { value: new THREE.Color() } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending,
            vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
            fragmentShader: 'varying vec2 p; uniform float k; uniform vec3 tint; void main() { float w = (1. - p.x * p.x) * (1. - k), line = w * w * .06 / (abs(p.y) + .02) * smoothstep(1., .2, abs(p.y)); float halo = smoothstep(1., 0., length(p * vec2(1.4, 1.))) * (1. - k) * .14; gl_FragColor = vec4(mix(tint, vec3(1.), .5) * line + tint * halo, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'
        })); m.visible = false; m.renderOrder = 7; m.frustumCulled = false; plane.add(m); return { m, life: 0 };
    }); let nextFlash = 0;
    function flash(x, y, angle, length, color) { const f = flashes[nextFlash]; nextFlash = (nextFlash + 1) % FLASHES; f.life = 1; f.m.position.set(x, y, 2); f.m.rotation.z = angle; f.m.scale.set(length, length * 0.42, 1); f.m.material.uniforms.tint.value.set(color); f.m.visible = true; }

    // ---- Pontos ----
    const labels = new Map(), popups = [];
    function label(text, gold) {
        const id = text + gold; if (labels.has(id)) return labels.get(id);
        const c = document.createElement('canvas'); c.width = 192; c.height = 96; const x = c.getContext('2d'); x.font = '68px "Fredoka One", "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = 14; x.strokeStyle = '#5a1f14'; x.strokeText(text, 96, 50); x.fillStyle = gold ? '#ffc247' : '#fff6e0'; x.fillText(text, 96, 50);
        const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; labels.set(id, map); return map;
    }
    const popupShape = new THREE.PlaneGeometry(2, 1);
    function popup(x, y, unit, text, gold) { const m = new THREE.Mesh(popupShape, new THREE.MeshBasicMaterial({ map: label(text, gold), transparent: true, depthWrite: false, fog: false, toneMapped: false, color: new THREE.Color(1.3, 1.3, 1.3) })); m.position.set(x, y, -unit * 1.4); m.renderOrder = 1; plane.add(m); popups.push({ m, life: 1, unit }); }

    // ---- Rastro ----
    const COUNT = (TRAIL - 1) * SMOOTH + 1, trailGeometry = new THREE.BufferGeometry(), path = new Float32Array(COUNT * 6), edge = new Float32Array(COUNT * 4), order = [];
    for (let i = 0; i < COUNT - 1; i++) order.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    trailGeometry.setAttribute('position', new THREE.BufferAttribute(path, 3).setUsage(THREE.DynamicDrawUsage)); trailGeometry.setAttribute('edge', new THREE.BufferAttribute(edge, 2).setUsage(THREE.DynamicDrawUsage)); trailGeometry.setIndex(order);
    const trail = new THREE.Mesh(trailGeometry, new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: 'attribute vec2 edge; varying vec2 vEdge; void main() { vEdge = edge; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec2 vEdge; void main() { float d = abs(vEdge.x), life = vEdge.y; vec3 color = vec3(.05, .5, 1.) * pow(1. - d, 2.) * .8 + vec3(.25, .85, 1.1) * smoothstep(.55, .1, d) * .7 + vec3(.7) * smoothstep(.26, .12, d);
            gl_FragColor = vec4(color, smoothstep(.3, .1, d));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            gl_FragColor *= smoothstep(0., .5, life); }`
    })); trail.frustumCulled = false; trail.renderOrder = 8; trail.visible = false; plane.add(trail);
    const spline = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    // points: o rastro das regras, em px da tela. Curva suave que passa exatamente por eles.
    function drawTrail(points, w, h, shift) {
        const n = Math.min(points.length, TRAIL); trail.visible = n > 1; if (n < 2) return;
        const last = (n - 1) * SMOOTH; let px = 0, py = 0, nx = 0, ny = 0;
        const spot = i => { const k = Math.min(Math.floor(i / SMOOTH), n - 2), t = i / SMOOTH - k, a = points[Math.max(0, k - 1)], b = points[k], c = points[k + 1], d = points[Math.min(n - 1, k + 2)]; return [spline(a.x, b.x, c.x, d.x, t), spline(a.y, b.y, c.y, d.y, t), b.life + (c.life - b.life) * t]; };
        for (let i = 0; i <= last; i++) {
            const [x, y, life] = spot(i), [ax, ay] = spot(Math.min(last, i + 1)), dx = i < last ? ax - x : x - px, dy = i < last ? ay - y : y - py, l = Math.hypot(dx, dy); if (l > 0.01) { nx = -dy / l; ny = dx / l; }
            const tail = Math.min(1, i / last * 1.6), tip = Math.min(1, (last - i) / SMOOTH * 0.7 + 0.25), r = (4 + 15 * Math.max(0, life)) * tail * tip, X = x + shift - w / 2, Y = h / 2 - y;
            path.set([X + nx * r, Y - ny * r, 0, X - nx * r, Y + ny * r, 0], i * 6); edge.set([1, life, -1, life], i * 4); px = x; py = y;
        }
        trailGeometry.setDrawRange(0, last * 6); trailGeometry.attributes.position.needsUpdate = trailGeometry.attributes.edge.needsUpdate = true;
    }

    // ---- Pedaços ----
    function throwPiece(group, x, y, unit, q, v, spins) { group.position.set(x, y, 0); group.quaternion.copy(q); group.scale.setScalar(unit); plane.add(group); const back = new THREE.Mesh(food.shade, M.shade); back.scale.setScalar(unit * 0.72); back.renderOrder = -1; plane.add(back); pieces.push({ group, back, v, spins, age: 0, unit }); }
    const removePiece = i => { const { group, back } = pieces[i]; group.removeFromParent(); back.removeFromParent(); group.userData.inner ? disposePiece(group.userData.inner) : disposePiece(group); pieces.splice(i, 1); };
    const way = new THREE.Vector3(), normal = new THREE.Vector3(), local = new THREE.Vector3();
    function aim(q, dx, dy) { way.set(dx, -dy, 0); if (way.lengthSq() < 1e-6) way.set(1, 0, 0); way.normalize(); normal.set(-way.y, way.x, 0); local.copy(normal).applyQuaternion(turn.copy(q).invert()).normalize(); return Math.atan2(way.y, way.x); }

    return {
        scale,
        setup(h, ratio) { gravity = h * 0.65; top = h / 2; scale.value = ratio; },
        // Corte no rumo do gesto: as metades se afastam e viram a face nova para quem joga.
        slice(item, x, y, q, unit, dx, dy, text, gold) {
            const angle = aim(q, dx, dy), speed = unit * 2.5;
            food.cut(item.id, local).forEach((group, side) => {
                const s = side ? -1 : 1;
                throwPiece(group, x + normal.x * s * unit * 0.04, y + normal.y * s * unit * 0.04, unit, q, new THREE.Vector3(item.vx * 0.55 + normal.x * s * speed + way.x * unit * 0.8, -item.vy * 0.5 + normal.y * s * speed + way.y * unit * 0.8 + unit * 1.2, 0),
                    // Primeiro abre depressa em torno do corte; depois só tomba devagar.
                    [{ axis: way.clone(), total: -s * 1.05, ease: 9 }, { axis: way.clone(), rate: -s * 0.5 }, { axis: Z, rate: s * 1.1 + spread(0.7) }]);
            });
            flash(x, y, angle, unit * 2.1, GLOW[item.id]);
            const burst = (n, put) => { for (let i = 0; i < n; i++) { const a = angle + (Math.random() < 0.5 ? 0 : Math.PI) * (Math.random() < 0.3) + spread(0.9), v = unit * (2 + Math.random() * 6); put(x + spread(unit * 0.35), y + spread(unit * 0.3), spread(unit * 0.3), Math.cos(a) * v + item.vx * 0.3, Math.sin(a) * v + unit * 2.5, spread(unit * 2), i); } };
            if (item.id === 'sushi' || item.id === 'temaki') burst(fine ? 20 : 14, (...p) => bits.add(...p.slice(0, 6), unit * (0.95 + Math.random() * 0.4), 0.8 + Math.random() * 0.5));
            burst(item.isCoin ? 12 : 9, (...p) => drops.add(...p.slice(0, 6), unit * (0.025 + Math.random() * 0.045), 0.7 + Math.random() * 0.4, TINTS[item.id][p[6] % 2]));
            burst(item.isCoin ? 16 : 5, (...p) => spark(p[0], p[1], p[3] * 1.2, p[4], unit * (0.14 + Math.random() * 0.2), 0.3 + Math.random() * 0.35, GLOW[item.id]));
            popup(x, y + unit * 0.9, unit * 0.62, text, gold);
        },
        shatter(item, x, y, q, unit, dx, dy) {
            const angle = aim(q, dx, dy);
            for (const { group: inner, centre } of food.shatter(item.id, local)) {
                const group = new THREE.Group(); inner.position.copy(centre).negate(); group.add(inner); group.userData.inner = inner;
                const out = centre.clone().applyQuaternion(q), a = Math.atan2(out.y, out.x) + spread(0.3), v = unit * (2.5 + Math.random() * 4);
                throwPiece(group, x + out.x * unit, y + out.y * unit, unit, q, new THREE.Vector3(Math.cos(a) * v + way.x * unit * 2, Math.sin(a) * v + way.y * unit * 2 + unit * 2, spread(unit)), [{ axis: new THREE.Vector3().randomDirection(), rate: 3 + Math.random() * 7 }]);
            }
            flash(x, y, angle, unit * 3, '#ffffff'); flash(x, y, angle + 1.2, unit * 1.8, GLOW[item.id]);
            for (let i = 0; i < 34; i++) { const a = Math.random() * 6.3, v = unit * (2 + Math.random() * 9); drops.add(x, y, 0, Math.cos(a) * v, Math.sin(a) * v + unit * 2, spread(unit * 3), unit * (0.02 + Math.random() * 0.05), 0.7 + Math.random() * 0.6, TINTS[item.id][i % 2]); if (i % 2) spark(x, y, Math.cos(a) * v, Math.sin(a) * v, unit * (0.12 + Math.random() * 0.16), 0.3 + Math.random() * 0.3, '#ffffff'); }
        },
        trail: drawTrail,
        update(dt) {
            for (let i = pieces.length - 1; i >= 0; i--) {
                const p = pieces[i]; p.age += dt; p.v.y -= gravity * dt; p.group.position.addScaledVector(p.v, dt); p.back.position.set(p.group.position.x, p.group.position.y, -p.unit);
                for (const s of p.spins) { const a = s.rate === undefined ? s.total * (Math.exp(-(p.age - dt) * s.ease) - Math.exp(-p.age * s.ease)) : s.rate * dt; p.group.quaternion.premultiply(turn.setFromAxisAngle(s.axis, a)); }
                if (p.group.position.y < -top - p.unit * 2) removePiece(i);
            }
            bits.update(dt, false); drops.update(dt, true);
            sparkList.forEach((s, i) => { if (s.life <= 0) { wide[i] = colors[i * 4 + 3] = 0; return; } s.life -= dt; s.vx *= 1 - dt * 2.5; s.vy -= gravity * 0.5 * dt; where[i * 3] += s.vx * dt; where[i * 3 + 1] += s.vy * dt; wide[i] = s.size; colors[i * 4 + 3] = Math.max(0, s.life / s.total); });
            for (const a of Object.values(sparkGeometry.attributes)) a.needsUpdate = true;
            for (const f of flashes) if (f.m.visible) { f.life -= dt * 4.5; f.m.material.uniforms.k.value = 1 - Math.max(0, f.life); if (f.life <= 0) f.m.visible = false; }
            for (let i = popups.length - 1; i >= 0; i--) {
                const p = popups[i]; p.life -= dt * 1.25; p.m.position.y += p.unit * 1.5 * dt; p.m.material.opacity = Math.min(1, p.life * 3); p.m.scale.setScalar(p.unit * Math.min(1, 0.55 + (1 - p.life) * 5));
                if (p.life <= 0) { p.m.removeFromParent(); p.m.material.dispose(); popups.splice(i, 1); }
            }
        },
        clear() {
            for (let i = pieces.length - 1; i >= 0; i--) removePiece(i);
            for (const p of popups.splice(0)) { p.m.removeFromParent(); p.m.material.dispose(); }
            bits.clear(); drops.clear(); for (const s of sparkList) s.life = 0; for (const f of flashes) { f.life = 0; f.m.visible = false; } trail.visible = false;
        },
        get busy() { return pieces.length > 0; }
    };
}
