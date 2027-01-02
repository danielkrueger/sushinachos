// O mascote em cima do skate: a prancha e as poses. O boneco é o de mascot.js; aqui só entram poses novas, e nada disso muda regra ou colisão.
// Origem no chão, no meio da prancha; o bico aponta para +X e o rosto fica entre +Z (câmera) e +X (sentido do movimento).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createMascot } from './mascot.js';

const { lerp, clamp, smoothstep } = THREE.MathUtils;
const V = (x, y, z) => new THREE.Vector3(x, y, z), X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const LENGTH = 1.36, WIDTH = 0.31, DECK = 0.185, WHEEL = 0.062, AXLE = 0.37; // DECK: altura da lixa com as rodas no chão
const THIGH = 0.145, SHIN = 0.13, SOLE = 0.117; // pernas de mascot.js
const LOOK = 0.5; // giro do tronco para o lado do movimento: o rosto fica em três quartos
const arc = t => Math.sin(clamp(t, 0, 1) * Math.PI);

// Tábua de contorno arredondado com bico e rabeta levantados.
function plank(length, width, thick, y) {
    const g = new THREE.BoxGeometry(length, thick, width, 56, 1, 10), p = g.attributes.position, r = width / 2, flat = length / 2 - r;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), out = Math.max(0, Math.abs(x) - flat) / r, kick = Math.max(0, Math.abs(x) - 0.4);
        p.setXYZ(i, x, p.getY(i) + y + kick * kick * 1.15 + kick * 0.12, p.getZ(i) * Math.sqrt(Math.max(0.0004, 1 - out * out)));
    }
    g.computeVertexNormals(); return g;
}

function createBoard() {
    const std = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const wood = std('#c98a4c', 0.55), edge = std('#ffa552', 0.5), grip = std('#0d0c0f', 1), metal = std('#a9b0b8', 0.35, 0.8), wheel = std('#ffc91f', 0.4), hub = std('#f09a14', 0.5), bolt = std('#d8dde2', 0.3, 0.8);
    const root = new THREE.Group(), flip = new THREE.Group(), wheels = []; flip.position.y = DECK; root.add(flip);
    const add = (g, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };
    // Lateral laranja, madeira embaixo e lixa por cima, um dedo para dentro da borda.
    grip.envMapIntensity = 0.25;
    add(plank(LENGTH, WIDTH, 0.034, -0.018), [edge, edge, edge, wood, edge, edge], flip); add(plank(LENGTH - 0.045, WIDTH - 0.045, 0.006, 0.001), grip, flip);
    for (const s of [-1, 1]) {
        add(new RoundedBoxGeometry(0.17, 0.022, 0.13, 2, 0.008), metal, flip, s * AXLE, -0.046, 0);
        add(new THREE.CylinderGeometry(0.026, 0.045, 0.06, 12), metal, flip, s * AXLE, -0.082, 0); add(new THREE.CylinderGeometry(0.019, 0.019, 0.31, 10).rotateX(Math.PI / 2), metal, flip, s * AXLE, WHEEL - DECK, 0);
        for (const bx of [-0.055, 0.055]) for (const bz of [-0.04, 0.04]) add(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 8), bolt, flip, s * AXLE + bx, 0.005, bz);
        for (const z of [-1, 1]) {
            const w = new THREE.Group(); w.position.set(s * AXLE, WHEEL - DECK, z * 0.137); flip.add(w); wheels.push(w);
            add(new THREE.CylinderGeometry(WHEEL, WHEEL, 0.06, 24).rotateX(Math.PI / 2), wheel, w); add(new THREE.CylinderGeometry(0.02, 0.02, 0.066, 16).rotateX(Math.PI / 2), metal, w);
            // Três marcas deixam ver a roda girar.
            for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3; add(new THREE.BoxGeometry(0.022, 0.01, 0.063), hub, w, Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0).rotation.z = a; }
        }
    }
    return { root, flip, wheels };
}

export function createSkater() {
    const board = createBoard(), root = new THREE.Group();
    // Onde a prancha está na pose: centro da lixa em relação ao lugar dela com as rodas no chão.
    const deck = { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, flip: 0 };
    let rig = null;
    const a = V(), b = V(), u = V(), w = V(), side = V(), q = new THREE.Quaternion(), foot = new THREE.Quaternion(), turn = new THREE.Quaternion(), basis = new THREE.Matrix4();

    // Leva a sola a um ponto (x, y, z) e resolve joelho e quadril. As pernas são de borracha: esticam um pouco quando o ponto fica longe.
    function plant(leg, x, y, z, { yaw = 0.95, toe = 0, tilt = 0 } = {}) {
        const { hips } = rig;
        foot.setFromAxisAngle(Z, tilt).multiply(turn.setFromAxisAngle(Y, yaw)).multiply(q.setFromAxisAngle(X, -toe));
        a.set(0, SOLE, 0).applyQuaternion(foot).add(b.set(x, y, z)).sub(hips.position).applyQuaternion(q.copy(hips.quaternion).invert()).sub(leg.hip.position);
        const long = a.length(), stretch = Math.max(1, long / (THIGH + SHIN) * 1.002), m = THIGH * stretch, n = SHIN * stretch, bend = Math.PI - Math.acos(clamp((m * m + n * n - long * long) / (2 * m * n), -1, 1));
        const gamma = Math.atan2(n * Math.sin(bend), m + n * Math.cos(bend)); a.divideScalar(long);
        b.set(leg.side * 0.55 + 0.15, 0.15, 1); b.addScaledVector(a, -b.dot(a)).normalize(); // joelho para a frente e para fora
        u.copy(a).multiplyScalar(Math.cos(gamma)).addScaledVector(b, Math.sin(gamma)); w.copy(b).multiplyScalar(Math.cos(gamma)).addScaledVector(a, -Math.sin(gamma)); u.negate(); side.crossVectors(u, w);
        leg.hip.quaternion.setFromRotationMatrix(basis.makeBasis(side, u, w)); leg.knee.rotation.set(bend, 0, 0);
        leg.knee.position.y = -m; leg.ankle.position.y = -n;
        leg.ankle.quaternion.copy(q.copy(hips.quaternion).multiply(leg.hip.quaternion).multiply(leg.knee.quaternion).invert().multiply(foot));
    }
    // Pé apoiado na lixa, a s metros do meio da prancha.
    const stand = (leg, s, options) => plant(leg, deck.x + Math.cos(deck.pitch) * s, DECK + deck.y + Math.sin(deck.pitch) * s + 0.004, deck.z, { tilt: deck.pitch, ...options });
    // out: abertura do braço (0 caído, 1,57 na horizontal); ahead: para a frente do corpo; bend: cotovelo.
    function arm(i, out, ahead = 0, bend = 0.25, curl = 0.1, twist = 0) {
        const { side: s, shoulder, elbow, hand, fingers } = rig.arms[i];
        shoulder.rotation.set(-ahead, 0, s * out); elbow.rotation.set(-bend * 0.5, 0, s * bend); hand.rotation.set(0, s * -0.25, s * twist); fingers.rotation.set(0, 0, s * -curl);
    }
    const BACK = 0, FRONT = 1;

    const addPoses = parts => {
        rig = parts; const { hips, body, legs } = rig, [back, front] = legs;
        const poses = {
            // Equilibrado: joelhos soltos e braços abertos, acompanhando o balanço.
            ride(phase, time) {
                const sway = Math.sin(time * 2.6);
                hips.position.set(0, DECK + 0.318 + Math.sin(time * 5.2) * 0.005, 0); hips.rotation.z = sway * 0.015;
                body.rotation.set(0.05, LOOK, -0.05 + sway * 0.03);
                stand(back, -0.25); stand(front, 0.25, { yaw: 1.15 });
                arm(BACK, 0.92 + sway * 0.06, -0.1, -0.25); arm(FRONT, 0.95 - sway * 0.06, 0.2, -0.2);
                return 0.85;
            },
            // Remada: o pé de trás desce ao chão ao lado da prancha, empurra e volta. phase vai de 0 a 1 em cada empurrão.
            push(phase) {
                const down = smoothstep(phase, 0, 0.22), drive = smoothstep(phase, 0.2, 0.66), home = smoothstep(phase, 0.68, 1), off = down * (1 - home);
                deck.z = -0.07 * off; hips.position.set(lerp(0, 0.05, off), DECK + 0.318 - 0.1 * off, 0.05 * off); hips.rotation.z = 0.2 * off;
                body.rotation.set(0.1, LOOK + 0.1 * off, -0.05 - 0.36 * off);
                // No fim do empurrão o calcanhar sobe e o pé sai do chão pela ponta.
                const lift = arc((phase - 0.62) / 0.38) * 0.1, x = lerp(lerp(-0.25, -0.06, down), -0.42, drive);
                plant(back, lerp(x, -0.25, home), lerp(DECK + 0.004, 0.005, off) + lift + arc(phase / 0.22) * 0.04, lerp(deck.z, 0.185, off), { yaw: lerp(0.95, 1.4, off), toe: -0.75 * smoothstep(phase, 0.45, 0.7) * (1 - home) });
                stand(front, 0.2, { yaw: lerp(1.15, 1.35, off) });
                const swing = off * lerp(-1, 1, drive);
                arm(BACK, 0.85, -0.25 - swing * 0.35, -0.1, 0.5); arm(FRONT, 1.15, 0.25 + swing * 0.45, 0.25, 0.6);
                return 1;
            },
            // Agachado para o salto: corpo lá embaixo, joelhos dobrados. phase é o quanto já baixou.
            crouch(phase) {
                const k = smoothstep(phase, 0, 1);
                hips.position.set(0, DECK + lerp(0.318, 0.135, k), -0.02 * k); body.rotation.set(0.05 + 0.3 * k, LOOK + 0.05 * k, -0.05 - 0.1 * k); body.scale.set(1 + 0.03 * k, 1 - 0.05 * k, 1 + 0.03 * k);
                stand(back, -0.27); stand(front, 0.27, { yaw: 1.1 });
                arm(BACK, 0.92 - 0.1 * k, -0.1 - 0.75 * k, -0.15); arm(FRONT, 0.95 - 0.15 * k, 0.2 - 0.35 * k, -0.15);
                return 0.95;
            },
            // Abaixado: passa por baixo do andaime e do varal com o corpo jogado para trás, quase deitado sobre a prancha.
            duck(phase, time) {
                const sway = Math.sin(time * 9) * 0.03;
                hips.position.set(0.2, DECK + 0.36, 0); hips.rotation.z = 1.2 + sway; body.rotation.set(0.05, LOOK * 0.6, 0.12);
                stand(back, -0.2); stand(front, 0.3, { yaw: 1.25 });
                arm(BACK, 1.3, -0.2, 0.1); arm(FRONT, 0.45 + sway * 3, 0.5, 0.2);
                return 1;
            },
            // No ar: bico para cima na subida, prancha nivelando na descida. phase: 0 na saída, 0,5 no alto, 1 perto do chão.
            air(phase) {
                const rise = 1 - smoothstep(phase, 0.3, 0.95), pop = smoothstep(phase, 0, 0.12);
                deck.pitch = 0.44 * rise * pop - 0.05 * (1 - rise); deck.y = 0.03 + 0.05 * rise;
                hips.position.set(-0.05 * rise, DECK + lerp(0.2, 0.34, pop) + 0.02 * rise, 0); body.rotation.set(0.04, LOOK, lerp(-0.04, 0.12, rise) - 0.1 * (1 - rise));
                stand(back, -0.27); stand(front, 0.27, { yaw: 1.2 });
                arm(BACK, 1.35 + 0.75 * rise * pop, 0.1, 0.45, -0.1); arm(FRONT, 1.35 + 0.6 * rise * pop, 0.25, 0.4, -0.1);
                return 1;
            },
            // Salto duplo: os pés abrem e a prancha dá uma volta inteira no próprio eixo antes de voltar a eles.
            trick(phase) {
                const open = arc(smoothstep(phase, 0, 1)), k = smoothstep(phase, 0.06, 0.86);
                deck.flip = -k * Math.PI * 2; deck.pitch = 0.16 * open; deck.y = 0.03 - 0.15 * open;
                hips.position.set(0, DECK + 0.3 + 0.15 * open, 0); body.rotation.set(0.1 * open, LOOK - 0.1 * open, 0.07 * open);
                const spread = { tilt: deck.pitch * (1 - open) };
                plant(back, -0.26 - 0.07 * open, DECK + 0.034 + 0.13 * open, 0, { ...spread, toe: -0.5 * open }); plant(front, 0.26 + 0.1 * open, DECK + 0.034 + 0.23 * open, 0.02 * open, { ...spread, yaw: 1.2, toe: 0.35 * open });
                arm(BACK, 1.35 + 0.2 * open, -0.1, 0.05, 0.05); arm(FRONT, 1.35 + 0.35 * open, 0.25, 0.3, 0);
                return 1;
            },
            // Pouso: amortece nos joelhos e sobe de novo, braços na horizontal. phase: 0 no toque, 1 já equilibrado.
            land(phase) {
                const k = Math.sin(Math.pow(clamp(phase, 0, 1), 0.55) * Math.PI);
                hips.position.set(0, DECK + 0.318 - 0.125 * k, 0); body.rotation.set(0.05 + 0.14 * k, LOOK, -0.05 - 0.05 * k); body.scale.set(1 + 0.05 * k, 1 - 0.07 * k, 1 + 0.05 * k);
                stand(back, -0.26); stand(front, 0.26, { yaw: 1.15 });
                arm(BACK, lerp(1, 1.5, k), -0.05, -0.1, 0); arm(FRONT, lerp(1, 1.5, k), 0.25, -0.1, 0);
                return 0.9;
            },
            // Queda: o corpo vai para trás, a perna da frente sobe, o skate escapa e ele termina sentado.
            tumble(phase, time) {
                const back0 = smoothstep(phase, 0, 0.3), sit = smoothstep(phase, 0.42, 0.85), slip = smoothstep(phase, 0.3, 1), dizzy = sit * Math.sin(time * 5) * 0.06;
                deck.x = 0.75 * slip; deck.pitch = 0.38 * back0 * (1 - sit); deck.y = Math.sin(deck.pitch) * AXLE * 0.95; deck.yaw = 0.3 * slip;
                hips.position.set(lerp(0, -0.16, back0) - 0.3 * sit, lerp(DECK + 0.33, 0.12, sit) + arc((phase - 0.15) / 0.6) * 0.1, 0.06 * sit);
                hips.rotation.z = lerp(0.3 * back0, 0.08, sit); body.rotation.set(-0.05 * back0, LOOK, lerp(0.16 * back0, 0.1, sit) + dizzy);
                if (phase < 0.42) stand(back, -0.24); else plant(back, hips.position.x + lerp(0.02, 0.02, sit), lerp(DECK + 0.05, 0.04, sit), lerp(0.05, 0.36, sit), { yaw: lerp(0.95, 0.25, sit), toe: 1.1 * sit });
                plant(front, lerp(0.25, 0.42, back0) - 0.28 * sit, lerp(DECK, DECK + 0.3, back0) * (1 - sit) + 0.05 * sit, lerp(0, 0.1, back0) + 0.24 * sit, { yaw: lerp(1.15, 0.7, sit), toe: 0.75 * back0 + 0.25 * sit });
                const flail = Math.sin(time * 22) * 0.2 * (1 - sit);
                arm(BACK, lerp(0.9, 0.75, sit) + flail, -0.3, -0.1, -0.1); arm(FRONT, lerp(lerp(1, 2.15, back0), 0.8, sit) - flail, 0.2, 0.3, -0.2);
                return 0.9 * (1 - sit);
            },
            // Festa na chegada: desce do skate, fica com os pés no chão e comemora de punhos fechados. phase: 0 a 1 na descida.
            party(phase, time) {
                const k = smoothstep(phase, 0, 1), dance = k * Math.sin(time * 6.5), bounce = k * Math.abs(dance), x = -0.3 * k;
                deck.x = 0.76 * k; deck.z = 0.06 * k; deck.yaw = -0.3 * k;
                hips.position.set(x, lerp(DECK + 0.318, 0.365, k) + arc(phase) * 0.3 - bounce * 0.045, 0); body.rotation.set(-0.05 * k, LOOK * lerp(1, 0.5, k) + dance * 0.1, dance * 0.06);
                const y = lerp(DECK, 0, k) + arc(phase) * 0.2;
                plant(back, x - lerp(0.25, 0.17, k), y, 0, { yaw: lerp(0.95, -0.25, k) }); plant(front, x + lerp(0.25, 0.17, k), y, 0, { yaw: lerp(1.15, 0.4, k) });
                for (const i of [BACK, FRONT]) arm(i, lerp(0.95, 1.85 + dance * 0.14, k), 0.1, 1.05 * k, 2.3 * k, -0.35 * k);
                return 0.35;
            }
        };
        // Toda pose parte da prancha no lugar.
        for (const [name, pose] of Object.entries(poses)) poses[name] = (phase, time) => { Object.assign(deck, { x: 0, y: 0, z: 0, pitch: 0, yaw: 0, flip: 0 }); return pose(phase, time); };
        return poses;
    };

    const mascot = createMascot(addPoses); root.add(mascot.root, board.root);
    const KEYS = ['x', 'y', 'z', 'pitch', 'yaw'], from = { ...deck }, last = { ...deck };
    let current = null, fade = 1, roll = 0;
    return {
        root,
        // speed em metros por segundo, para as rodas.
        pose(name, phase, time, dt, speed = 0) {
            mascot.pose(name, phase, time, dt);
            // A prancha troca de pose no mesmo ritmo do corpo (FADE em mascot.js). A volta inteira do salto duplo termina onde começou.
            if (name !== current) { if (current) { Object.assign(from, last); fade = 0; } current = name; }
            fade = dt > 0 ? Math.min(1, fade + dt / 0.13) : 1; const k = smoothstep(fade, 0, 1);
            for (const key of KEYS) last[key] = lerp(from[key], deck[key], k);
            board.root.position.set(last.x, last.y + DECK, last.z); board.root.rotation.set(0, last.yaw, last.pitch, 'YZX'); board.flip.position.y = 0; board.flip.rotation.x = deck.flip;
            roll -= speed * dt / WHEEL; for (const wheel of board.wheels) wheel.rotation.z = roll;
            // O nó da faixa dá a volta no chapéu e fica sempre atrás da cabeça em relação ao movimento, com as pontas voando para trás.
            const behind = 1.32 - rig.body.rotation.y; rig.knot.position.set(-Math.sin(behind) * 0.224, 0.36, -Math.cos(behind) * 0.224); rig.knot.rotation.y = behind;
        }
    };
}
