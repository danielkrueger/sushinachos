// Efeitos do Sushi Ninja, gerados na hora (sem arquivos). js/audio.js os registra com addEffects e entrega as ferramentas:
//   ctx e out (saída dos efeitos), tone(frequência, duração, onda, volume, atraso, frequência final) e vibrate(padrão).
// As notas ficam na escala da música (mi menor pentatônica), para o combo soar afinado com ela.
const NOTES = [659.26, 783.99, 880, 987.77, 1174.66, 1318.51, 1567.98, 1760];
const vary = k => 1 + (Math.random() - 0.5) * 2 * k;
let hiss = null;

// Ruído por um filtro que vai de uma frequência a outra; rise é o tempo até o auge.
function sweep({ ctx, out }, volume, length, from, to, { offset = 0, rise = 0.004, sharp = 1, type = 'bandpass' } = {}) {
    if (!hiss || hiss.sampleRate !== ctx.sampleRate) { hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const data = hiss.getChannelData(0); for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1; }
    const start = ctx.currentTime + offset, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = hiss; source.loop = true; filter.type = type; filter.Q.value = sharp;
    filter.frequency.setValueAtTime(from, start); filter.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(0.001, start); gain.gain.exponentialRampToValueAtTime(volume, start + rise); gain.gain.exponentialRampToValueAtTime(0.001, start + length);
    source.connect(filter).connect(gain).connect(out); source.start(start, Math.random() * 0.8); source.stop(start + length + 0.02);
}

export const effects = {
    // Passada no ar: bem mais baixa que o corte, porque toca o tempo todo.
    'ninja-swish': kit => sweep(kit, 0.3 * vary(0.2), 0.17, 900 * vary(0.2), 3200 * vary(0.2), { rise: 0.06, sharp: 1.6 }),
    // Corte: estalo fino e o miolo macio; count sobe a nota a cada peça do mesmo gesto.
    'ninja-slice'(kit, count = 1) {
        const note = NOTES[Math.min(count, NOTES.length) - 1];
        sweep(kit, 0.95 * vary(0.15), 0.11, 5200 * vary(0.18), 1500 * vary(0.18), { sharp: 1.2 }); sweep(kit, 0.8, 0.09, 520 * vary(0.2), 240, { offset: 0.015, sharp: 2 });
        kit.tone(note * vary(0.004), 0.13, 'triangle', 0.16, 0.01); if (count > 1) kit.tone(note * 2, 0.16, 'sine', 0.07, 0.02);
    },
    'ninja-coin'(kit) { sweep(kit, 0.5, 0.08, 6000, 3000); kit.tone(987.77, 0.1, 'sine', 0.26); kit.tone(1318.51, 0.3, 'sine', 0.26, 0.07); kit.tone(2637, 0.22, 'sine', 0.07, 0.07); },
    'ninja-combo'(kit, count = 2) { const from = Math.min(count, 5) - 1; for (let i = 0; i < 3; i++) kit.tone(NOTES[from + i], 0.16, 'triangle', 0.17, i * 0.06); },
    'ninja-level'(kit) { [0, 2, 3, 5].forEach((n, i) => kit.tone(NOTES[n] / 2, 0.24, 'triangle', 0.15, i * 0.08)); },
    'ninja-miss'(kit) { kit.tone(329.63, 0.16, 'triangle', 0.3, 0, 293.66); kit.tone(246.94, 0.3, 'triangle', 0.3, 0.13, 164.81); kit.vibrate(30); },
    'ninja-break'(kit) {
        sweep(kit, 1.5, 0.16, 4200, 900, { sharp: 0.6 }); sweep(kit, 0.9, 0.5, 7000, 3800, { type: 'highpass', offset: 0.01, sharp: 0.5 }); kit.tone(190, 0.16, 'square', 0.14, 0, 70);
        for (let i = 0; i < 7; i++) kit.tone(2100 + Math.random() * 3200, 0.12 + Math.random() * 0.14, 'sine', 0.11, 0.03 + i * 0.045 * vary(0.5));
        kit.vibrate([40, 20, 60]);
    }
};
