// Ajuste automático da qualidade pelos quadros por segundo.
const LEVELS = ['alta', 'media', 'baixa'];

export function createPace(first) {
    const retried = new Set();
    let level = first, slow = 0;
    return {
        // Recebe a média de dois segundos; devolve o nível para onde descer, ou null. Um engasgo passageiro não conta:
        // abaixo de 48 só desce na segunda medida seguida; abaixo de 30, na primeira.
        measure(fps) {
            slow = fps < 48 ? slow + 1 : 0;
            if (level === 'baixa' || !slow || slow < 2 && fps >= 30) return null;
            slow = 0; return level = LEVELS[LEVELS.indexOf(level) + 1];
        },
        // Na troca de etapa, tenta uma vez cada nível perdido: a lentidão pode ter sido de outro programa.
        better() {
            const up = LEVELS[LEVELS.indexOf(level) - 1];
            if (level === first || retried.has(up)) return null;
            retried.add(up); slow = 0; return level = up;
        }
    };
}

// Resumo de uma partida para as estatísticas: nível gráfico no começo e no fim, trocas e média de quadros por segundo.
export function createTally(first) {
    let level = first, changes = 0, frames = 0, seconds = 0;
    return {
        frame(time) { frames++; seconds += time; },
        change(next) { level = next; changes++; },
        report() {
            const data = { detail_start: first, detail_end: level, detail_changes: changes };
            if (seconds >= 1) data.fps = Math.round(frames / seconds);
            return data;
        }
    };
}
