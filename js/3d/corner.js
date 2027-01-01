// Traçado da volta ao restaurante: a avenida da orla, a curva de 90° e a transversal que termina no Sushinachos.
// Só contas, sem desenho. x cresce para o lado do comércio e s é o avanço na avenida, ambos a partir do começo da curva.
export const TURN = 30, STREET = 30; // metros de curva e de transversal até a parada; os obstáculos acabam antes disso
const STEPS = 120, RAMP = 0.2;

// Quanto a curva puxa em cada ponto: entra e sai aos poucos.
const pull = t => Math.max(0, Math.min(1, t / RAMP, (1 - t) / RAMP));
const table = [{ x: 0, s: 0, angle: 0 }];
for (let i = 1; i <= STEPS; i++) {
    const last = table[i - 1], step = TURN / STEPS, angle = last.angle + pull((i - 0.5) / STEPS) * Math.PI / 2 / (1 - RAMP) / STEPS, middle = (last.angle + angle) / 2;
    table.push({ x: last.x + Math.sin(middle) * step, s: last.s + Math.cos(middle) * step, angle });
}
export const END = table[STEPS];

// Posição e direção de quem já andou u metros desde o começo da curva.
export function cornerAt(u) {
    if (u <= 0) return { x: 0, s: u, angle: 0, pull: 0 };
    if (u >= TURN) return { x: END.x + u - TURN, s: END.s, angle: Math.PI / 2, pull: 0 };
    const at = u / TURN * STEPS, i = Math.floor(at), f = at - i, a = table[i], b = table[i + 1], mix = k => a[k] + (b[k] - a[k]) * f;
    return { x: mix('x'), s: mix('s'), angle: mix('angle'), pull: pull(u / TURN) };
}
