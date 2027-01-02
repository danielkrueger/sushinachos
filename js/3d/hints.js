// Gestos que ensinam a jogar sem texto: aparecem no primeiro obstáculo de cada tipo que está na faixa do mascote.
// Só lê o estado das regras; quem age é sempre o jogador.
const PRIZES = ['coin', 'pepper'];
const WARN = 1.8; // segundos antes do obstáculo em que o gesto aparece, ainda parado
// Segundos antes do obstáculo em que o gesto começa a se mexer. O pulo só vence se sair entre 0,65 e 0,12 s antes e o
// deslize dura 0,8 s: animado antes disso, o gesto ensinaria a agir cedo demais. O desvio vale a qualquer hora.
const ACT = { up: 0.85, down: 0.95, left: WARN, right: WARN };

// Lado da faixa livre mais próxima na fileira do obstáculo; prefere a que não tem nada.
function escape(rules, lane, z) {
    const cost = n => {
        const row = rules.objects.filter(o => o.lane === n && !PRIZES.includes(o.kind) && Math.abs(o.z - z) < 8);
        return row.some(o => o.kind === 'van') ? Infinity : row.length * 10 + Math.abs(n - lane);
    };
    const best = [0, 1, 2].filter(n => n !== lane).sort((a, b) => cost(a) - cost(b))[0];
    return best < lane ? 'left' : 'right';
}

// A cada quadro devolve { way, now } ou null. Um tipo conta como aprendido quando o jogador passa por ele sem bater.
export function createGuide() {
    const learned = new Set(), pending = new Set();
    return rules => {
        for (const o of pending) {
            if (o.checked && !o.hit) learned.add(o.kind);
            if (o.checked || !rules.objects.includes(o)) pending.delete(o);
        }
        if (rules.state !== 'playing' || rules.intro) return null;
        const next = rules.objects.filter(o => !PRIZES.includes(o.kind) && !o.checked && o.lane === rules.targetLane).sort((a, b) => a.z - b.z)[0];
        const left = next ? next.z / rules.speed : Infinity;
        if (left > WARN || learned.has(next.kind)) return null;
        pending.add(next);
        const way = next.kind === 'van' ? escape(rules, next.lane, next.z) : next.kind === 'arch' ? 'down' : 'up';
        // Já está no ar ou deslizando: o gesto sai e só volta se o movimento acabar antes do obstáculo.
        if (way === 'up' && (rules.jump > 0 || rules.jumpVelocity) || way === 'down' && rules.slide > 0) return null;
        return { way, now: left <= ACT[way] };
    };
}

// Gestos do skate: um toque no primeiro vão ou obstáculo, dois no primeiro vão largo e deslizar para baixo no primeiro obstáculo suspenso.
export function createSkateGuide() {
    const learned = new Set(); let watching = null;
    return rules => {
        if (rules.state !== 'playing' || rules.intro) return null;
        // Passou pelo que estava na frente: aprendeu.
        if (watching && rules.x > watching.end) { learned.add(watching.way); watching = null; }
        if (!watching) {
            rules.platforms.forEach((p, i) => {
                const next = rules.platforms[i + 1], edge = p.x + p.width, o = p.obstacle;
                if (watching) return;
                const way = o && SkateRules.HANGING.includes(o.kind) ? 'down' : 'tap';
                // Com um vão antes do obstáculo suspenso, o gesto espera: abaixar ali seria cair.
                if (o && !['gull', 'puddle'].includes(o.kind) && (way === 'tap' || p.x <= rules.x) && o.x - 40 > rules.x && !learned.has(way) && (o.x - 40 - rules.x) / rules.pace < WARN) watching = { way, x: o.x - 40, end: o.x + 40 };
                else if (next && edge > rules.x && !p.ramp && !learned.has(next.wide ? 'twice' : 'tap') && (edge - rules.x) / rules.pace < WARN) watching = { way: next.wide ? 'twice' : 'tap', x: edge, end: next.x };
            });
        }
        if (!watching || watching.way === 'tap' && !rules.grounded || watching.way === 'down' && rules.duck > 0) return null;
        if (watching.way === 'down') return { way: 'down', now: (watching.x - rules.x) / rules.pace < 0.3 };
        // No ar, sobre o vão largo, o segundo toque é pedido no alto do primeiro salto.
        if (!rules.grounded) return rules.jumps < 2 ? { way: 'twice', now: rules.velocity < 120 } : null;
        return { way: watching.way, now: (watching.x - rules.x) / rules.pace < 0.3 };
    };
}

const HAND = `<svg class="r3-trail" viewBox="0 0 60 96"><path d="M12 84 30 66l18 18M12 56l18-18 18 18M12 28l18-18 18 18"/></svg>
<svg class="r3-hand" viewBox="0 0 64 82"><path d="M22 11a7 7 0 0 1 14 0v23a6 6 0 0 1 11 2 6 6 0 0 1 10 4v16c0 13-8 21-20 21h-4c-8 0-12-4-16-10L6 51c-3-5 3-10 8-6l8 7z"/><path d="M36 34v12M47 37v10"/></svg>`;
const KEY = `<div class="r3-key"><svg viewBox="0 0 40 40"><path d="M20 33V8M9 19 20 8l11 11"/></svg></div>`;

// Mãozinha em tela de toque, tecla de seta no computador.
export function createHint(hud, touch, guide = createGuide()) {
    const box = document.createElement('div');
    box.className = 'r3-hint'; box.setAttribute('aria-hidden', 'true'); box.innerHTML = touch ? HAND : KEY; hud.append(box);
    return (rules, x, y, size = 1) => {
        const hint = guide(rules);
        box.classList.toggle('on', Boolean(hint));
        box.classList.toggle('now', Boolean(hint?.now));
        if (!hint) return;
        if (box.dataset.way !== hint.way) box.dataset.way = hint.way;
        box.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)${size === 1 ? '' : ` scale(${size})`}`;
    };
}
