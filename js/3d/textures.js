// Texturas procedurais: tudo é pintado em canvas na abertura, sem baixar imagens.
import * as THREE from 'three';

export function random(seed) {
    return () => {
        seed = (seed + 0x6D2B79F5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Ruído fractal que repete sem emenda; devolve uma função (u, v) => 0..1.
export function tileNoise(seed, cells = 4, octaves = 4) {
    const layers = [];
    const rand = random(seed);
    for (let o = 0; o < octaves; o++) {
        const n = cells << o;
        layers.push({ n, grid: Float32Array.from({ length: n * n }, rand) });
    }
    return (u, v) => {
        let sum = 0, amp = 0.5, total = 0;
        for (const { n, grid } of layers) {
            const x = (u - Math.floor(u)) * n, y = (v - Math.floor(v)) * n;
            const x0 = Math.floor(x) % n, y0 = Math.floor(y) % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
            let fx = x - Math.floor(x), fy = y - Math.floor(y);
            fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
            const a = grid[y0 * n + x0] + (grid[y0 * n + x1] - grid[y0 * n + x0]) * fx;
            const b = grid[y1 * n + x0] + (grid[y1 * n + x1] - grid[y1 * n + x0]) * fx;
            sum += (a + (b - a) * fy) * amp; total += amp; amp *= 0.5;
        }
        return sum / total;
    };
}

function finish(canvas, { srgb = true, repeat = true } = {}) {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    return t;
}

export function draw(w, h, paint, options) {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    paint(canvas.getContext('2d'), w, h);
    return finish(canvas, options);
}

// paint(u, v) => [r, g, b] em 0..255
export function pixels(size, paint, options) {
    return draw(size, size, ctx => {
        const image = ctx.createImageData(size, size);
        for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i += 4) {
            const c = paint(x / size, y / size);
            image.data[i] = c[0]; image.data[i + 1] = c[1]; image.data[i + 2] = c[2]; image.data[i + 3] = 255;
        }
        ctx.putImageData(image, 0, 0);
    }, options);
}

const mix = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Massa do nacho: marcas triangulares em baixo-relevo, poros e manchas de forno. Devolve { map, normal }.
// u dá a volta no corpo (0,5 = frente) e v sobe da base ao topo.
export function nacho() {
    const W = 1024, H = 512, big = tileNoise(11, 5, 4), fine = tileNoise(12, 40, 3), rand = random(13), height = new Float32Array(W * H), stain = new Float32Array(W * H);
    const pits = [];
    const face = (center, s, t, r) => pits.push({ u: center + s * 0.15, v: t, r, n: 3, turn: rand() * 6.3 });
    for (const [s, t, r] of [[-0.68, 0.47, 0.05], [0.62, 0.46, 0.036], [0.3, 0.44, 0.022], [-0.77, 0.18, 0.045], [-0.62, 0.11, 0.028], [0.7, 0.15, 0.052], [0.05, 0.95, 0.03], [0.82, 0.62, 0.026]]) face(0.5, s, t, r);
    for (const [s, t, r] of [[-0.45, 0.7, 0.05], [-0.5, 0.5, 0.05], [0.55, 0.14, 0.058], [-0.65, 0.16, 0.036], [0.6, 0.74, 0.028], [0.1, 0.62, 0.02]]) face(1, s, t, r);
    for (const c of [0.25, 0.75]) for (const [s, t, r] of [[-0.2, 0.74, 0.04], [0.15, 0.48, 0.042], [-0.25, 0.3, 0.03], [0.2, 0.1, 0.035], [0.05, 0.9, 0.026]]) face(c, s, t, r);
    for (let i = 0; i < 90; i++) pits.push({ u: rand(), v: rand(), r: 0.005 + rand() * 0.009, n: 0, turn: 0 });
    for (const { u, v, r, n, turn } of pits) {
        // Uma volta mede cerca de 2,2 m e a altura 0,95 m; r está em metros.
        const px = W / 2.2, py = H / 0.95, R = Math.ceil(r * 1.8 * Math.max(px, py));
        const cx = Math.round(u * W), cy = Math.round((1 - v) * H);
        for (let y = Math.max(0, cy - R); y <= Math.min(H - 1, cy + R); y++) for (let x = cx - R; x <= cx + R; x++) {
            const dx = (x - cx) / px, dy = (y - cy) / py, a = Math.atan2(dy, dx) + turn, d = Math.hypot(dx, dy);
            const limit = n ? r * 0.62 / Math.cos(((a % (Math.PI * 2 / n)) + Math.PI * 2 / n) % (Math.PI * 2 / n) - Math.PI / n) : r;
            const k = d / Math.min(limit, r * 1.05), i = y * W + ((x % W) + W) % W;
            const hole = 1 - smooth(0.35, 1.0, k);
            height[i] = Math.min(height[i], -hole * (n ? 1 : 0.55)); stain[i] = Math.max(stain[i], (1 - smooth(0.9, 1.25, k)) * (n ? 0.75 : 0.45));
        }
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x / W, v = y / H; height[y * W + x] += (big(u * 2, v) - 0.5) * 0.7 + (fine(u * 2, v) - 0.5) * 0.16; }
    const paint = fill => draw(W, H, c => {
        const image = c.createImageData(W, H);
        for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) { const k = fill(x, y); image.data[i] = k[0]; image.data[i + 1] = k[1]; image.data[i + 2] = k[2]; image.data[i + 3] = 255; }
        c.putImageData(image, 0, 0);
    }, { srgb: fill === color });
    const color = (x, y) => {
        const u = x / W, v = y / H;
        let c = mix3([236, 148, 18], [250, 172, 34], smooth(0.3, 0.7, big(u * 2, v)));
        c = mix3(c, [220, 122, 20], smooth(0.58, 0.8, fine(u * 2, v)) * 0.3);
        return mix3(c, [200, 100, 18], stain[y * W + x] * 0.72);
    };
    const normal = (x, y) => {
        const at = (i, j) => height[Math.max(0, Math.min(H - 1, j)) * W + (i + W) % W];
        const dx = (at(x + 1, y) - at(x - 1, y)) * 1.5, dy = (at(x, y + 1) - at(x, y - 1)) * 1.5, n = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        return [(-dx * n * 0.5 + 0.5) * 255, (dy * n * 0.5 + 0.5) * 255, (n * 0.5 + 0.5) * 255];
    };
    return { map: paint(color), normal: paint(normal) };
}

export function asphalt() {
    const wide = tileNoise(21, 3, 4), grit = tileNoise(22, 128, 2), rand = random(23);
    const map = pixels(512, (u, v) => {
        const g = 66 + wide(u, v) * 40 + (grit(u, v) - 0.5) * 30;
        return [g, g * 0.99, g * 1.05];
    });
    const ctx = map.image.getContext('2d');
    ctx.strokeStyle = '#33303a88'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 5; i++) {
        let x = 60 + rand() * 390, y = 60 + rand() * 390;
        ctx.beginPath(); ctx.moveTo(x, y);
        for (let k = 0; k < 7; k++) { x += (rand() - 0.5) * 46; y += rand() * 20; ctx.lineTo(x, y); }
        ctx.stroke();
    }
    return { map, bump: pixels(512, (u, v) => { const g = grit(u, v) * 255; return [g, g, g]; }, { srgb: false }) };
}

// Calçadão em ondas de pedra portuguesa, nas cores da casa.
export function promenade() {
    const grit = tileNoise(31, 32, 2), rand = random(32);
    const shade = Array.from({ length: 40 * 40 }, () => 0.86 + rand() * 0.2);
    const stone = (u, v) => {
        const x = u * 40, y = v * 40, fx = x % 1, fy = y % 1;
        return { joint: Math.min(fx, 1 - fx, fy, 1 - fy) < 0.09, tone: shade[Math.floor(y) * 40 + Math.floor(x)] };
    };
    const wave = (u, v) => {
        const x = (Math.floor(u * 40) + 0.5) / 40, y = (Math.floor(v * 40) + 0.5) / 40;
        return Math.sin((y * 2 + Math.sin(x * Math.PI * 2) * 0.22) * Math.PI * 2) > 0.1;
    };
    return {
        map: pixels(512, (u, v) => {
            const s = stone(u, v), c = wave(u, v) ? [196, 92, 62] : [244, 222, 184];
            const k = (s.joint ? 0.74 : s.tone) * (0.92 + grit(u, v) * 0.14);
            return [c[0] * k, c[1] * k, c[2] * k];
        }),
        bump: pixels(512, (u, v) => { const h = stone(u, v).joint ? 60 : 190; return [h, h, h]; }, { srgb: false })
    };
}

// Tábuas atravessadas; u segue a tábua, v atravessa 8 delas.
export function planks() {
    const grain = tileNoise(41, 4, 4), rand = random(42);
    const tone = Array.from({ length: 8 }, () => 0.8 + rand() * 0.32);
    const wood = (u, v) => {
        const row = Math.floor(v * 8), f = v * 8 - row;
        return { row, gap: f < 0.06 || f > 0.95, g: grain(u * 0.5 + row * 0.37, v * 6) };
    };
    return {
        map: pixels(512, (u, v) => {
            const w = wood(u, v);
            if (w.gap) return [58, 34, 24];
            const k = tone[w.row] * (0.72 + w.g * 0.52);
            return [158 * k, 122 * k, 98 * k];
        }),
        bump: pixels(512, (u, v) => { const w = wood(u, v), h = w.gap ? 0 : 150 + w.g * 90; return [h, h, h]; }, { srgb: false })
    };
}

export function sand() {
    const dune = tileNoise(51, 3, 4), grit = tileNoise(52, 96, 2);
    const ripple = (u, v) => Math.sin((v * 14 + dune(u, v) * 3.2) * Math.PI * 2) * 0.5 + 0.5;
    return {
        map: pixels(512, (u, v) => {
            const k = 0.84 + dune(u, v) * 0.18 + ripple(u, v) * 0.05 + (grit(u, v) - 0.5) * 0.16;
            return [242 * k, 206 * k, 150 * k];
        }),
        bump: pixels(512, (u, v) => { const h = ripple(u, v) * 70 + dune(u, v) * 120 + grit(u, v) * 50; return [h, h, h]; }, { srgb: false })
    };
}

// Reboco claro: multiplica a cor de cada prédio.
export function plaster() {
    const stain = tileNoise(61, 3, 4), grit = tileNoise(62, 48, 3);
    return {
        map: pixels(512, (u, v) => { const k = 205 + stain(u, v) * 44 + (grit(u, v) - 0.5) * 26; return [k, k * 0.99, k * 0.97]; }),
        bump: pixels(512, (u, v) => { const h = grit(u, v) * 255; return [h, h, h]; }, { srgb: false })
    };
}

// Lado de fora da aba: zigue-zague vermelho na volta toda. v = 0 no centro, 1 na borda.
export function hatBrim() {
    return draw(2048, 256, (c, w, h) => {
        c.fillStyle = '#2b8c35'; c.fillRect(0, 0, w, h);
        c.strokeStyle = '#d32a26'; c.lineWidth = 11; c.lineJoin = 'miter'; c.beginPath();
        for (let i = -1; i <= 37; i++) c.lineTo(i * w / 36, h * (1 - (i % 2 ? 0.86 : 0.7)));
        c.stroke();
    });
}

export function headband() {
    return draw(1024, 128, (c, w, h) => {
        c.fillStyle = '#f4f2ec'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#d3232b'; c.beginPath(); c.ellipse(w / 2, h / 2, 41, 49, 0, 0, Math.PI * 2); c.fill();
    });
}

// Interior das lojas visto pela vitrine: prateleiras, luminárias e clientes em silhueta.
export function shopWindow() {
    return draw(512, 256, (c, w, h) => {
        const rand = random(75), g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, '#ffcf7d'); g.addColorStop(0.55, '#e88a3c'); g.addColorStop(1, '#7a3420'); c.fillStyle = g; c.fillRect(0, 0, w, h);
        for (const y of [96, 150]) {
            c.fillStyle = '#6b2f1d'; c.fillRect(20, y, w - 40, 6);
            for (let x = 30; x < w - 40; x += 13 + rand() * 9) { const t = 14 + rand() * 24; c.fillStyle = ['#a8331f', '#2d6b56', '#f6e2b0', '#5b2a1c', '#d9762a'][Math.floor(rand() * 5)]; c.beginPath(); c.roundRect(x, y - t, 9, t, 3); c.fill(); }
        }
        for (let x = 64; x < w; x += 128) { c.fillStyle = '#4a2318'; c.fillRect(x - 1, 0, 2, 30); const l = c.createRadialGradient(x, 40, 2, x, 40, 46); l.addColorStop(0, '#fff6cf'); l.addColorStop(1, '#fff0b000'); c.fillStyle = l; c.fillRect(x - 46, 0, 92, 90); }
        c.fillStyle = '#3c1a14';
        for (let i = 0; i < 4; i++) { const x = 50 + i * 125 + rand() * 40, y = 160 + rand() * 14; c.beginPath(); c.arc(x, y, 15, 0, 7); c.fill(); c.beginPath(); c.ellipse(x, y + 54, 27, 42, 0, 0, 7); c.fill(); }
        c.fillRect(0, 226, w, 30);
    }, { repeat: false });
}

// Muros pintados da orla: em cima, bolhas e ondas sobre laranja; embaixo, coqueiro em traço branco sobre preto.
export function murals() {
    return draw(1024, 1024, (c, w, h) => {
        const rand = random(77), half = h / 2;
        c.fillStyle = '#d2694a'; c.fillRect(0, 0, w, half);
        ['#e8527a', '#f2a03c', '#7a4aa8', '#2f9fb4'].forEach((color, i) => {
            c.strokeStyle = color; c.lineWidth = 46; c.beginPath();
            for (let x = -20; x <= w + 20; x += 20) c.lineTo(x, half - 30 - i * 40 - Math.sin(x / 150 + i * 0.35) * 62 - x * 0.05);
            c.stroke();
        });
        for (let i = 0; i < 60; i++) { c.fillStyle = ['#1f5fa0', '#35b0ac', '#ffd24a', '#f7f0dc', '#8a3f9c'][i % 5]; c.beginPath(); c.arc(rand() * w, rand() * half * 0.62, 7 + rand() * 24, 0, 7); c.fill(); }
        c.save(); c.translate(0, half); c.beginPath(); c.rect(0, 0, w, half); c.clip();
        c.fillStyle = '#17161c'; c.fillRect(0, 0, w, half);
        c.strokeStyle = '#f4f1ea'; c.lineWidth = 8; c.lineCap = c.lineJoin = 'round';
        const line = (...p) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 4) c.quadraticCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3]); c.stroke(); };
        line(330, 440, 350, 300, 440, 170); line(390, 440, 400, 300, 462, 178);
        for (let i = 1; i < 7; i++) line(336 + i * 15, 440 - i * 38, 362 + i * 14, 452 - i * 38, 388 + i * 10, 436 - i * 38);
        for (const [x, y] of [[-190, 50], [-150, -50], [-40, -120], [90, -110], [190, -40], [200, 70]]) { line(450, 170, 450 + x * 0.55, 130 + y * 0.9, 450 + x, 180 + y); line(450, 170, 450 + x * 0.5, 185 + y * 0.6, 450 + x, 180 + y); }
        c.beginPath(); c.arc(790, 330, 92, Math.PI, 0); c.stroke(); line(40, 330, 180, 300, 300, 335, 320, 340, 330, 338); line(520, 330, 720, 335, 980, 326);
        for (const y of [370, 405, 440]) line(560, y, 700, y - 16, 790, y, 880, y + 16, 980, y);
        for (const [x, y] of [[130, 120], [200, 90], [250, 150]]) line(x, y, x + 14, y - 16, x + 24, y, x + 38, y - 16, x + 50, y);
        c.restore();
    }, { repeat: false });
}

// Janelas dos prédios ao longe, algumas acesas.
export function farWindows() {
    return draw(64, 128, (c, w, h) => {
        const rand = random(78); c.fillStyle = '#e9e6e2'; c.fillRect(0, 0, w, h);
        for (let y = 4; y < h; y += 8) for (let x = 4; x < w; x += 10) { c.fillStyle = rand() < 0.25 ? '#ffd28a' : '#6f8499'; c.fillRect(x, y, 6, 4); }
    });
}

// Folha de palmeira com recorte: u ao longo da nervura, v atravessado.
export function frond() {
    return draw(512, 256, (c, w, h) => {
        const rand = random(81), mid = h / 2;
        for (let i = 0; i < 74; i++) for (const side of [-1, 1]) {
            const t = i / 74, x = 8 + t * (w - 70);
            const len = (Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.14)) * 0.82 + 0.16) * (mid - 6) * (0.86 + rand() * 0.14);
            const tone = 0.72 + rand() * 0.4;
            c.fillStyle = `rgb(${92 * tone},${150 * tone},${52 * tone})`;
            c.beginPath(); c.moveTo(x, mid - side * 1); c.quadraticCurveTo(x + 20, mid + side * len * 0.55, x + 46, mid + side * len);
            c.quadraticCurveTo(x + 28, mid + side * len * 0.42, x + 11, mid); c.fill();
        }
        c.strokeStyle = '#b9a850'; c.lineWidth = 5; c.beginPath(); c.moveTo(0, mid); c.lineTo(w - 24, mid); c.stroke();
    }, { repeat: false });
}

export const SIGNS = ['SUSHINACHOS', 'TAQUERIA', 'TEMAKERIA', 'PALETAS', 'RAMEN BAR', 'CANTINA', 'PRAIA DO GRAVATÁ', 'SUSHI', 'OBRIGADO, NACHO!'];
export function signs() {
    const colors = [['#c8352b', '#fff1cf'], ['#1f6f62', '#ffe2a0'], ['#26304f', '#ffd9c0'], ['#e0537a', '#fff4e0'],
        ['#3a221d', '#ffb648'], ['#e08a22', '#fff6df'], ['#1b6b7d', '#fff6df'], ['#fff1cf', '#c8352b'], ['#c8352b', '#fff1cf']];
    return draw(1024, 1152, (c, w, h) => {
        const row = h / SIGNS.length;
        SIGNS.forEach((text, i) => {
            c.fillStyle = colors[i][0]; c.fillRect(0, i * row, w, row);
            c.strokeStyle = colors[i][1]; c.lineWidth = 5; c.strokeRect(14, i * row + 12, w - 28, row - 24);
            c.fillStyle = colors[i][1]; c.textAlign = 'center'; c.textBaseline = 'middle';
            c.font = '84px "Fredoka One", "Arial Black", sans-serif';
            c.fillText(text, w / 2, (i + 0.54) * row, w - 80);
        });
    }, { repeat: false });
}

// Letreiro da fachada, recortado da logo oficial. Fica laranja até a imagem chegar.
export function facadeSign() {
    const t = draw(1024, 288, (c, w, h) => { c.fillStyle = '#f05c24'; c.fillRect(0, 0, w, h); }, { repeat: false }), image = new Image();
    image.onload = () => { t.image.getContext('2d').drawImage(image, 0, 0); t.needsUpdate = true; };
    image.src = 'assets/fachada-letreiro.jpg';
    return t;
}

// Vidros e interior do restaurante numa textura só. De cima para baixo: andar de cima, salão e bandeiras.
export function facade() {
    return draw(1024, 1024, c => {
        const rect = (color, x, y, w, h) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
        // Andar de cima: vidro azul com o cacto, as listras coloridas e o reflexo do céu.
        const sky = c.createLinearGradient(0, 0, 0, 340); sky.addColorStop(0, '#2c62a8'); sky.addColorStop(1, '#16294a'); rect(sky, 0, 0, 1024, 340);
        rect('#b8862c', 250, 0, 110, 340); rect('#c8953a', 620, 0, 70, 340);
        ['#f6c04d', '#2f8fd0', '#58a83e', '#e2412c', '#8a4fc0'].forEach((color, i) => { for (let k = 0; k < 3; k++) rect(color, 262 + (i + k * 5) * 27, 205, 15, 135); });
        c.strokeStyle = '#4fc0ae'; c.lineCap = 'round'; c.lineWidth = 46; c.beginPath(); c.moveTo(140, 340); c.lineTo(140, 70); c.stroke();
        c.lineWidth = 30; c.beginPath(); c.moveTo(140, 240); c.lineTo(70, 225); c.lineTo(66, 140); c.moveTo(140, 200); c.lineTo(206, 185); c.lineTo(210, 105); c.stroke();
        c.strokeStyle = '#8fe0d0'; c.lineWidth = 4; for (const x of [128, 140, 152]) { c.beginPath(); c.moveTo(x, 335); c.lineTo(x, 65); c.stroke(); }
        for (const x of [730, 880]) { rect('#d8dfe6', x, 70, 110, 80); rect('#31435c', x + 8, 78, 94, 64); rect('#d8dfe6', x + 52, 70, 6, 80); }
        ['#e2412c', '#3aa655', '#d9468f', '#f6c04d'].forEach((color, i) => rect(color, 715 + i * 78, 215, 56, 125));
        c.fillStyle = 'rgba(214,232,255,.2)'; for (const x of [60, 420, 800]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 120, 0); c.lineTo(x - 40, 340); c.lineTo(x - 130, 340); c.fill(); }
        // Salão: faixa verde, parede quente, bar, escada e a porta no meio.
        const warm = c.createLinearGradient(0, 340, 0, 760); warm.addColorStop(0, '#8a4a24'); warm.addColorStop(0.5, '#d98a3c'); warm.addColorStop(1, '#6b3420'); rect(warm, 0, 340, 1024, 420);
        rect('#1f7a4a', 0, 340, 1024, 54);
        rect('#4a2616', 60, 440, 330, 150); for (let j = 0; j < 2; j++) { rect('#c98a4a', 66, 508 + j * 74, 318, 8); for (let i = 0; i < 17; i++) rect(['#e2412c', '#f6c04d', '#3aa655', '#f4efe2', '#2f8fd0'][(i * 3 + j) % 5], 74 + i * 18.5, 462 + j * 74, 10, 46); }
        c.fillStyle = '#8f5730'; c.beginPath(); c.moveTo(650, 760); c.lineTo(900, 394); c.lineTo(960, 394); c.lineTo(720, 760); c.fill();
        for (let i = 0; i < 9; i++) rect('#d9a066', 668 + i * 29, 716 - i * 41, 70, 11);
        rect('#2a1710', 440, 420, 150, 340); rect('#f3a84c', 452, 432, 126, 328); rect('#2a1710', 511, 420, 6, 340);
        for (const x of [110, 250, 395, 620, 800]) { const g = c.createRadialGradient(x, 430, 4, x, 430, 46); g.addColorStop(0, '#fff3c4'); g.addColorStop(0.35, '#ff9a3c'); g.addColorStop(1, 'rgba(255,140,50,0)'); c.fillStyle = g; c.fillRect(x - 46, 384, 92, 92); }
        // Bandeiras do Japão e do México.
        rect('#fbf7ee', 0, 760, 400, 264); c.fillStyle = '#d3202f'; c.beginPath(); c.arc(200, 892, 78, 0, 7); c.fill();
        rect('#0f7a4a', 420, 760, 134, 264); rect('#fbf7ee', 554, 760, 133, 264); rect('#cf2436', 687, 760, 134, 264);
        c.strokeStyle = '#4f7a35'; c.lineWidth = 9; c.beginPath(); c.arc(620, 900, 34, 0.1, 3.05); c.stroke(); c.fillStyle = '#7a4a24'; c.beginPath(); c.ellipse(620, 886, 20, 30, 0.5, 0, 7); c.fill();
    }, { repeat: false });
}

export function coinFace() {
    return draw(256, 256, c => {
        const g = c.createRadialGradient(100, 90, 10, 128, 128, 130);
        g.addColorStop(0, '#ffe98c'); g.addColorStop(1, '#f2a51c');
        c.fillStyle = g; c.fillRect(0, 0, 256, 256);
        c.strokeStyle = '#c87708'; c.lineWidth = 9; c.beginPath(); c.arc(128, 128, 96, 0, Math.PI * 2); c.stroke();
        c.fillStyle = '#a85a05'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = '104px "Fredoka One", "Arial Black", sans-serif'; c.fillText('SN', 128, 136);
    }, { repeat: false });
}

// Normais das ondas a partir do ruído.
export function waves() {
    const a = tileNoise(91, 5, 5), size = 256, e = 1 / size;
    return pixels(size, (u, v) => {
        const dx = (a(u + e, v) - a(u - e, v)) * 11, dy = (a(u, v + e) - a(u, v - e)) * 11;
        const n = 1 / Math.sqrt(dx * dx + dy * dy + 1);
        return [(-dx * n * 0.5 + 0.5) * 255, (-dy * n * 0.5 + 0.5) * 255, (n * 0.5 + 0.5) * 255];
    }, { srgb: false });
}
