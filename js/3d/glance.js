// De vez em quando o mascote olha para trás, para o jogador. É só desenho: o controle continua respondendo igual.
const TIME = 1.25, CLEAR = 1.7; // duração da olhada e segundos de pista livre que ela exige
const ease = t => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

// A cada quadro devolve quanto o corpo virou, de 0 (para a frente) a 1 (para a câmera).
export function createGlance(random = Math.random) {
    let wait = 7 + random() * 5, left = 0, turn = 0;
    return (rules, dt) => {
        const free = rules.state === 'playing' && !rules.intro && !rules.jump && !rules.jumpVelocity && rules.slide <= 0 && !rules.turboTime && !rules.pepperTime;
        if (free) wait -= dt;
        if (left > 0) left = free ? left - dt : 0;
        else if (free && wait <= 0 && !rules.objects.some(o => !['coin', 'pepper'].includes(o.kind) && o.z > 0 && o.z < rules.speed * CLEAR)) { left = TIME; wait = 15 + random() * 10; }
        // Pulo, deslize ou turbo no meio da olhada: volta para a frente na hora.
        const target = left > 0.25 ? 1 : 0;
        turn = target > turn ? Math.min(1, turn + dt / 0.25) : Math.max(0, turn - dt / (free ? 0.25 : 0.1));
        return ease(turn);
    };
}
