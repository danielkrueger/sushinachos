// Balão da página inicial que convida a instalar o jogo na tela do celular, com o caminho do Chrome no Android e do Safari no iPhone.
(() => {
    const KEY = 'sushinachosInstall', WAIT = 2500, REST = 14 * 24 * 3600 * 1000; // quem fecha só vê o balão de novo em 14 dias
    const $ = id => document.getElementById(id), tip = $('install-tip'), ua = navigator.userAgent;
    // O iPad se apresenta como Mac, mas tem tela de toque.
    const iphone = /iPhone|iPad|iPod/.test(ua) || /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
    // Desde o Safari 26, no iPhone, o Compartilhar fica dentro do ••• e a Tela de Início, atrás de Ver Mais.
    const nested = /iPhone/.test(ua) && Number(/Version\/(\d+)/.exec(ua)?.[1]) >= 26;
    const android = /Android/.test(ua);
    // Navegador de dentro do Instagram, Facebook etc.: não instala nada, então o convite não aparece.
    const inside = /Instagram|FBAN|FBAV|FB_IAB|TikTok|BytedanceWebview|; wv\)/i.test(ua);
    const installed = navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
    if (installed || inside || !iphone && !android) return;

    const MORE = '<svg class="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.500 12h.01M12 12h.01M17.500 12h.01"/></svg>';
    const DOWN = '<svg class="round" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>';
    const SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 9H5v12h14V9h-3M12 15V3M8 6.500 12 2.500l4 4"/></svg>';
    const ADD = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/></svg>';
    const STEPS = {
        iphone: [
            ...(nested ? [`Toque em ${MORE} ao lado do endereço`] : []),
            `Toque em ${SHARE} <b>Compartilhar</b>`,
            ...(nested ? [`Toque em ${DOWN} <b>Ver Mais</b>`] : []),
            `${nested ? 'Lá embaixo, toque' : 'Role e toque'} em ${ADD} <b>Adicionar à Tela de Início</b>`,
            'Toque em <b>Adicionar</b> e pronto!'
        ],
        android: ['Toque em <b>⋮</b>, ao lado do endereço', 'Toque em <b>Adicionar à tela inicial</b>', 'Toque em <b>Instalar</b> e pronto!']
    };
    const device = iphone ? 'iphone' : 'android';
    let invite = null; // convite do próprio navegador: com ele, o Android instala num toque

    const track = (name, data) => { try { window.umami?.track(name, data); } catch { /* estatística opcional */ } };
    const remember = value => { try { localStorage.setItem(KEY, value); } catch { /* sem armazenamento, só não lembra */ } };
    const read = key => { try { return localStorage.getItem(key); } catch { return null; } };

    function fill() {
        $('install-now').hidden = !invite;
        $('install-steps').hidden = Boolean(invite);
        $('install-steps').innerHTML = STEPS[device].map(step => `<li><span>${step}</span></li>`).join('');
        // No iPhone, o app guarda os dados separados do Safari.
        $('install-note').hidden = !(device === 'iphone' && read('sushinachosPlayerToken'));
    }

    function open(from) {
        if (!tip.hidden) return;
        fill();
        tip.hidden = false;
        track('install_show', { device, from });
    }

    function close() { tip.hidden = true; remember(Date.now()); }

    // Espera o jogador estar na página inicial, sem nenhuma janela por cima.
    function offer() {
        const busy = !$('menu-screen').classList.contains('active') || document.querySelector('.overlay:not(.hidden)');
        if (busy) setTimeout(offer, WAIT); else open('auto');
    }

    addEventListener('beforeinstallprompt', event => { event.preventDefault(); invite = event; fill(); });
    addEventListener('appinstalled', () => { tip.hidden = true; $('install-btn').hidden = true; remember('installed'); track('install_done', { device }); });
    $('install-btn').hidden = false;
    $('install-btn').addEventListener('click', () => open('button'));
    $('install-close').addEventListener('click', close);
    $('install-now').addEventListener('click', () => { const ask = invite; invite = null; close(); ask?.prompt(); });

    const seen = read(KEY);
    if (seen !== 'installed' && !(Date.now() - Number(seen) < REST)) setTimeout(offer, WAIT);
})();
