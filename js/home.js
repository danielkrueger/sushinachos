// Página inicial: a rolagem vira uma corrida pela orla. O mascote encolhe da abertura para a rua, corre, pega moedas
// e chega ao restaurante no fim da página. É só enfeite: as moedas daqui não mexem no saldo de SN Coin.
(() => {
    const menu = document.getElementById('menu-screen'), $ = s => menu.querySelector(s);
    const houses = $('.layer-houses'), palms = $('.layer-palms'), lane = $('.lane'), sun = $('.sun'), restaurant = $('.restaurant');
    const street = $('.street'), runner = $('.runner'), sprite = $('.runner-in i'), copy = $('.hero-copy'), content = $('.menu-container');
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, mod = (v, n) => ((v % n) + n) % n;
    const IDLE = 10, CHEER = 11, JUMP = 12; // quadros 0 a 9 de mascote-corrida.webp são a passada

    // ---- Bandeirinhas ----
    const COLORS = ['#ffc533', '#d4255c', '#147a34', '#7a2f95', '#fff6e0', '#0f7571'];
    const FLAG = 'M0 0H38V34L33 40 28.500 34 24 40 19 34 14 40 9.500 34 5 40 0 34ZM19 10a6 6 0 1 0 .01 0ZM7 7a2.500 2.500 0 1 0 .01 0ZM31 7a2.500 2.500 0 1 0 .01 0ZM8 23a2.500 2.500 0 1 0 .01 0ZM30 23a2.500 2.500 0 1 0 .01 0Z';
    const garlands = [...menu.querySelectorAll('.garland')];
    function hangFlags(garland) {
        const width = garland.clientWidth, spans = width < 700 ? 1 : 2, span = width / spans, step = width < 700 ? 40 : 50, sag = 20;
        const drop = x => 4 * sag * (x % span / span) * (1 - x % span / span), points = [];
        let flags = '';
        for (let x = 0; x <= width; x += 8) points.push(`${x},${drop(x).toFixed(1)}`);
        for (let i = 0, x = step * 0.1; x < width; i++, x += step) flags += `<svg class="flag" viewBox="0 0 38 40" style="left:${x}px;top:${drop(x + 19).toFixed(1)}px;--k:${(0.7 + (i * 7 % 5) * 0.15).toFixed(2)}"><path fill="${COLORS[i % COLORS.length]}" fill-rule="evenodd" d="${FLAG}"/></svg>`;
        garland.innerHTML = `<svg width="${width}" height="30"><polyline points="${points.join(' ')}" fill="none" stroke="#2b1a22" stroke-width="3"/></svg>${flags}`;
    }

    // ---- Comidas flutuando: [imagem, x em % da largura, y em % da altura, tamanho, velocidade, giro, x e y no celular, fora do título] ----
    const floats = [['maki', 57, 17, 92, 0.34, 0.05, 9, 48], ['nacho', 91, 24, 104, 0.52, -0.08, 92, 45], ['moeda', 60, 46, 62, 0.72, 0.012], ['nigiri', 3, 78, 118, 0.42, 0.05], ['pimenta', 95, 62, 44, 0.85, -0.1], ['nacho', 1, 128, 84, 0.62, 0.09], ['moeda', 97, 112, 70, 0.46, -0.012], ['maki', 94, 150, 86, 0.66, 0.08]]
        .map(([name, x, y, size, speed, spin, nx = x, ny = y]) => {
            const el = document.createElement('div'); el.className = 'float'; el.innerHTML = `<img src="assets/home/${name}.webp" alt="">`;
            $('.scene').append(el); return { el, x, y, nx, ny, size, speed, spin };
        });

    // ---- Medidas ----
    let width = 0, height = 0, end = 0, big = 0, small = 0, heroX = 0, homeX = 0, tileHouses = 1, tilePalms = 1, coins = [], narrow = false;
    function measure() {
        if (!menu.clientWidth) return; // outra tela aberta
        const resized = width !== menu.clientWidth;
        width = menu.clientWidth; height = menu.clientHeight; end = Math.max(1, menu.scrollHeight - height); narrow = width <= 700;
        const road = street.clientHeight, top = menu.getBoundingClientRect().top - menu.scrollTop;
        const room = height - road * 0.2 - (narrow ? copy.getBoundingClientRect().bottom - top + 8 : height <= 560 ? 84 : 130);
        big = clamp(room / 0.9, 170, narrow ? 400 : 560); small = narrow ? 96 : 138;
        heroX = narrow ? width / 2 : Math.min(width * 0.74, width / 2 + 330);
        runner.style.width = runner.style.height = big + 'px'; runner.style.marginLeft = -big / 2 + 'px';
        tileHouses = houses.clientHeight * 5.376; tilePalms = palms.clientHeight * 1344 / 276;
        const wide = restaurant.clientHeight * 922 / 355; homeX = narrow ? (width - wide) / 2 : width * 0.56 - wide / 2;
        for (const f of floats) { f.px = f.size * (narrow ? 0.66 : clamp(width / 1400, 0.75, 1.15)); f.el.style.width = f.px + 'px'; }
        const first = height * 0.55, count = Math.max(0, Math.floor((end - first - 200) / 150));
        if (count !== coins.length) {
            coins.forEach(c => c.el.remove());
            coins = Array.from({ length: count }, (_, i) => {
                const el = document.createElement('div'); el.className = 'coin-spot'; el.innerHTML = '<img src="assets/home/moeda.webp" alt="">';
                runner.before(el); return { el, at: first + i * 150, high: i % 3 === 2 };
            });
        }
        if (resized) garlands.forEach(hangFlags);
        draw();
    }

    // ---- Quadro: at persegue a rolagem com uma folga, e o laço para quando a página para ----
    let at = menu.scrollTop, speed = 0, swing = 0, back = false, running = false, still = 0;
    const move = (el, x, y, rest = '') => { el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)${rest}`; };
    function draw() {
        const s = clamp(at, 0, end), progress = s / end, t = clamp(s / (height * 0.42), 0, 1), ease = t * t * (3 - 2 * t), world = s * 0.9;
        const last = clamp(1 - (end - s) / (height * 0.5), 0, 1), x = lerp(heroX, lerp(width * (narrow ? 0.2 : 0.13), width * (narrow ? 0.5 : 0.56), last * last), ease);
        move(houses, -mod(world * 0.3, tileHouses), 0); move(palms, -mod(world * 0.55, tilePalms), 0); move(lane, -mod(world, 130), 0);
        move(sun, 0, -s * 0.03, ` rotate(${(s * 0.02).toFixed(2)}deg)`);
        move(restaurant, homeX + (end - s) * 0.9, 0);
        for (const f of floats) move(f.el, (narrow ? f.nx : f.x) / 100 * width - f.px / 2, mod((narrow ? f.ny : f.y) / 100 * height - s * f.speed + 150, height * 1.6 + 150) - 150, ` rotate(${(s * f.spin).toFixed(1)}deg)`);
        let hop = 0;
        for (const c of coins) {
            const away = c.at - s, near = clamp(1 - Math.abs(away) / 120, 0, 1);
            if (c.high) hop = Math.max(hop, Math.sin(near * Math.PI / 2));
            move(c.el, x + away * 0.9 - 17, c.high ? -small * 0.78 : 0); c.el.classList.toggle('got', away <= 6);
        }
        const moving = s > 24;
        runner.classList.toggle('moving', moving);
        if (moving) {
            const frame = hop > 0.05 ? JUMP : still > 8 ? progress > 0.985 ? CHEER : IDLE : Math.floor(mod(s / 15, 10));
            sprite.style.backgroundPosition = `${frame % 5 * 25}% ${Math.floor(frame / 5) * 50}%`;
        }
        move(runner, x, -hop * small * 0.62, ` rotate(${(clamp(speed, -40, 40) * 0.16).toFixed(2)}deg) scale(${(lerp(big, small, ease) / big * (back ? -1 : 1)).toFixed(4)},${(lerp(big, small, ease) / big).toFixed(4)})`);
        for (const g of garlands) g.style.setProperty('--swing', swing.toFixed(2));
    }
    let pull = 0;
    function tick() {
        const target = menu.scrollTop, next = Math.abs(target - at) < 0.4 ? target : lerp(at, target, 0.22);
        speed = next - at; at = next; still = Math.abs(speed) < 0.3 ? still + 1 : 0;
        if (Math.abs(speed) > 0.6) back = speed < 0; else if (still > 8) back = false;
        // As bandeirinhas são empurradas pela rolagem e voltam como pêndulo.
        pull += (-swing * 0.05 - pull * 0.09) + clamp(speed, -40, 40) * 0.06; swing = clamp(swing + pull, -48, 48);
        running = still < 12 || Math.abs(swing) > 0.3 || Math.abs(pull) > 0.05;
        if (!running) { swing = pull = 0; }
        draw();
        if (running && menu.clientWidth) requestAnimationFrame(tick); else running = false;
    }
    const wake = () => { if (!running) { running = true; still = 0; requestAnimationFrame(tick); } };

    $('.play-btn').addEventListener('click', () => document.getElementById('games-title').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' }));
    new ResizeObserver(measure).observe(content); new ResizeObserver(measure).observe(menu);
    // Com menos movimento, o cenário fica parado e o mascote sai junto com a abertura.
    menu.addEventListener('scroll', calm ? () => { runner.style.translate = `0 ${-menu.scrollTop}px`; } : wake, { passive: true });
    if (calm) { coins = []; at = 0; }
    measure(); document.fonts?.ready.then(measure);
})();
