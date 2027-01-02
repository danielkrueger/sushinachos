// ============================================================
// Chef John Games - Core Engine
// ============================================================

const ChefJohnGames = (() => {
    // ---- State ----
    let currentGame = null;
    let currentGameType = null;
    let animationFrameId = null;
    let lastTime = 0;
    let isPaused = false;
    let finished = false;
    let tutorial = false;
    let totalPoints = 0;
    let bestScores = {};

    // ---- Ranking / telemetry state ----
    let apiSession = null;       // { opened: Promise, data, readyAt } of this play: one-use session from POST /api/session
    let waitingSeed = false;     // the run is on stage but waits for the seed drawn by the server
    let needsReload = false;     // the server already runs a newer version of the run
    const SEED_WAIT = 4000;      // ms; after that the run starts anyway, without being recorded
    let playElapsed = 0;         // seconds of actual gameplay (paused/tutorial time excluded)
    let lastPlayerName = '';     // remembered ranking name, own localStorage key
    let pendingRanking = null;   // { duration, play } captured at game over; play is what the server receives
    let rankingGame = 'runner';
    let rankingPeriod = 'all';
    let quitTracked = false;       // game_quit is sent at most once per play
    let trackedDeliveryStage = -1; // runner stage already reported as runner_delivery

    // ---- Corrida 3D (window.SushinachosRun3D, js/3d/boot.js) ----
    let stage3d = null;            // cenário 3D montado, reaproveitado entre partidas
    const testStage = testStageFrom(location); // teste de clima ou de chegada: etapa em que a corrida começa, ou null
    const testArrival = testStage !== null && new URLSearchParams(location.search).has('chegada');
    const testSkate = testSkateFrom(location); // teste do skate (/?skate=1): 'normal', 'rapido' ou null
    let held = false;              // celular em pé num jogo de tela deitada: nada anda até ele voltar
    let releaseTimer = null;
    const upright = window.matchMedia('(orientation: portrait) and (pointer: coarse)');
    let flat = false;              // o 3D do Ninja falhou: esta partida segue em 2D
    let hasMusic = false;          // a partida atual (jogo 3D) tem música
    let musicMoment = '', musicPace = 'normal';
    let gameOverAt = 0;            // instante em que a tela de fim de jogo abriu
    let runnerTicket = 0;          // descarta a espera de um cenário quando o jogador já saiu ou trocou de modo

    // ---- Campaigns state (window.ChefJohnCampaigns, backend may be absent) ----
    let campaignsData = null;        // last GET /api/campaigns response, or null when unavailable/empty
    let campaignsById = {};          // id -> campaign, from the last fetch
    let campaignCountdownTimer = null;
    let campaignRefreshedOnZero = {}; // { pending: true } once a zeroed countdown triggered a refetch
    let campaignModalCampaignId = null; // campaign currently open in the campaign modal
    let registerContext = null;      // { from: 'campaign'|'gameover', campaignId }
    let couponQueue = [];            // coupons pending the celebratory modal

    // ---- DOM Elements ----
    let screens = {};
    let canvas, ctx;

    // ============================================================
    // TELEMETRY (Umami) - optional, never blocks gameplay
    // ============================================================
    function track(name, data) {
        try { if (window.umami) window.umami.track(name, data); } catch (e) { /* telemetria opcional */ }
    }

    // Jogos com cenário 3D, montado por js/3d/boot.js.
    const is3D = type => type === 'runner' || type === 'skate' || type === 'ninja' && !flat;
    // Jogos que o servidor refaz (lib/runner-replay.js): partem da semente dele e enviam as ações, não os pontos.
    const isReplayed = type => type === 'runner' || type === 'skate';

    // Shared payload for play events; the replayed games also report the stage reached.
    function playStats(score) {
        const data = {
            game: currentGameType,
            score: Math.max(0, Math.floor(score ?? currentGame?.score ?? 0)),
            duration: Math.round(playElapsed * 10) / 10
        };
        if (isReplayed(currentGameType) && currentGame) data.stage = currentGame.stage + 1;
        return data;
    }

    // End of a play: 3D games add their graphics level and frame rate.
    function endStats(score) {
        return { ...playStats(score), ...currentGame?.detail?.() };
    }

    // A play abandoned before game over (menu or closing the page) still reports its time.
    function trackQuit(reason) {
        if (!currentGame || finished || tutorial || quitTracked) return;
        quitTracked = true;
        track('game_quit', { ...endStats(), reason });
    }

    // ---- Platform detection ----
    function isMobilePlatform() {
        return window.matchMedia('(pointer: coarse)').matches ||
               ('ontouchstart' in window) ||
               (navigator.maxTouchPoints > 0) ||
               /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    }

    // ---- Tutorials (Exclusivos para Celular ou PC) ----
    const TUTORIALS = {
        mobile: {
            catcher: {
                icon: '🌮',
                title: 'Festa Mexicana',
                text: 'A festa mexicana está a todo vapor!\n\nArraste o dedo na tela para mover o nacho e pegar as comidas.\nPegue burritos, tacos, tortilhas crocantes e guacamole fresco para ganhar SN Coin.\n⚠️ Evite: 🔥 itens queimados e 🍽️ pratos vazios.\n\nVocê tem 3 vidas. Não deixe as comidas caírem!'
            },
            runner: {
                icon: '🏃',
                title: 'Entrega Sushinachos',
                text: '' // a abertura da corrida só tem o botão de jogar
            },
            skate: {
                icon: '🛹',
                title: 'Nacho no Skate',
                text: 'Toque para saltar e de novo no ar para o salto duplo. Deslize para baixo para se abaixar. Botão ⚡ para o turbo.'
            },
            ninja: {
                icon: '⚔️',
                title: 'Sushi Ninja',
                text: 'Deslize o dedo para cortar. Vários de uma vez: até 4×!\nDeixou cair, perde vida. Cortou prato ou copo, acabou!'
            }
        },
        desktop: {
            catcher: {
                icon: '🌮',
                title: 'Festa Mexicana',
                text: 'A festa mexicana está a todo vapor!\n\nUse as setas ← → do teclado ou arraste com o mouse para mover o nacho.\nPegue burritos, tacos, tortilhas crocantes e guacamole fresco para ganhar SN Coin.\n⚠️ Evite: 🔥 itens queimados e 🍽️ pratos vazios.\n\nVocê tem 3 vidas. Não deixe as comidas caírem!'
            },
            runner: {
                icon: '🏃',
                title: 'Entrega Sushinachos',
                text: '' // a abertura da corrida só tem o botão de jogar
            },
            skate: {
                icon: '🛹',
                title: 'Nacho no Skate',
                text: 'Espaço, ↑, W ou clique: saltar; de novo no ar, salto duplo. ↓ ou S: abaixar. Shift ou T: turbo.'
            },
            ninja: {
                icon: '⚔️',
                title: 'Sushi Ninja',
                text: 'Clique e arraste para cortar. Vários de uma vez: até 4×!\nDeixou cair, perde vida. Cortou prato ou copo, acabou!'
            }
        }
    };

    Object.defineProperty(TUTORIALS, 'catcher', { configurable: true, get: () => (isMobilePlatform() ? TUTORIALS.mobile.catcher : TUTORIALS.desktop.catcher) });
    Object.defineProperty(TUTORIALS, 'runner', { configurable: true, get: () => (isMobilePlatform() ? TUTORIALS.mobile.runner : TUTORIALS.desktop.runner) });
    Object.defineProperty(TUTORIALS, 'skate', { configurable: true, get: () => (isMobilePlatform() ? TUTORIALS.mobile.skate : TUTORIALS.desktop.skate) });
    Object.defineProperty(TUTORIALS, 'ninja', { configurable: true, get: () => (isMobilePlatform() ? TUTORIALS.mobile.ninja : TUTORIALS.desktop.ninja) });

    // ============================================================
    // INITIALIZATION
    // ============================================================

    function init() {
        // Cache screens
        screens.menu = document.getElementById('menu-screen');
        screens.game = document.getElementById('game-screen');
        screens.rewards = document.getElementById('rewards-screen');
        screens.ranking = document.getElementById('ranking-screen');

        canvas = document.getElementById('game-canvas');
        ctx = canvas.getContext('2d');

        // Load saved data
        loadData();
        updatePointsDisplay();

        // Setup all listeners
        setupMenuListeners();
        setupGameListeners();
        setupOverlayListeners();
        setupRewardsListeners();
        setupRankingListeners();
        setupCampaignListeners();

        // Canvas resize
        window.addEventListener('resize', resizeCanvas);
        window.addEventListener('scroll', updateCanvasRect, { passive: true });
        document.addEventListener('visibilitychange', () => { if (document.hidden && currentGame && !isPaused && !finished && !tutorial) pauseGame(); });
        window.addEventListener('pagehide', () => trackQuit('close'));

        const cached = window.ChefJohnCampaigns && window.ChefJohnCampaigns.cachedList();
        if (cached) renderCampaignsStrip(cached);
        refreshCampaigns();
        // Atalho direto para a corrida: /?3d=1
        upright.addEventListener('change', checkOrientation);
        document.getElementById('rotate-menu-btn').addEventListener('click', quitToMenu);
        if (testSkate) startGame('skate');
        else if (testStage !== null || new URLSearchParams(location.search).get('3d') === '1') startGame('runner');
        // e para o Sushi Ninja: /?ninja=3d
        else if (new URLSearchParams(location.search).get('ninja') === '3d') startGame('ninja');
    }

    // /?clima=1 a 4 abre a corrida direto naquele clima, e /?chegada=1 a 4, a 120 m do fim dele. Não valem pontos. Só no servidor de desenvolvimento,
    // reconhecido pelo endereço local; no site publicado o parâmetro é ignorado.
    function testStageFrom({ hostname, search }) {
        const local = isLocal(hostname);
        const query = new URLSearchParams(search), mood = query.get('chegada') ?? query.get('clima');
        return local && /^[1-4]$/.test(mood) ? mood - 1 : null;
    }

    function isLocal(hostname) {
        return /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(hostname);
    }

    // /?skate=1 abre o skate direto, e /?skate=rapido, já na velocidade máxima; com &clima=1 a 4, no começo daquela fase, e com &chegada=1,
    // a 120 m do restaurante. Também só no endereço local, e não vale pontos.
    function testSkateFrom({ hostname, search }) {
        const asked = new URLSearchParams(search).get('skate');
        return isLocal(hostname) && asked !== null ? (asked === 'rapido' ? 'rapido' : 'normal') : null;
    }

    // ============================================================
    // DATA PERSISTENCE
    // ============================================================

    function loadData() {
        try {
            totalPoints = parseInt(localStorage.getItem('sushinachosTotalPoints') || localStorage.getItem('chefJohnTotalPoints') || '0');
            bestScores = JSON.parse(localStorage.getItem('sushinachosBestScores') || localStorage.getItem('chefJohnBestScores') || '{}');
        } catch (e) {
            totalPoints = 0;
            bestScores = {};
        }
        try {
            lastPlayerName = localStorage.getItem('sushinachosPlayerName') || localStorage.getItem('chefJohnPlayerName') || '';
        } catch (e) {
            lastPlayerName = '';
        }
    }

    function saveData() {
        try {
            localStorage.setItem('sushinachosTotalPoints', totalPoints.toString());
            localStorage.setItem('sushinachosBestScores', JSON.stringify(bestScores));
            if (lastPlayerName) localStorage.setItem('sushinachosPlayerName', lastPlayerName);
        } catch (e) {
            // localStorage may be full or unavailable
        }
    }

    function updatePointsDisplay() {
        const el1 = document.getElementById('total-points');
        const el2 = document.getElementById('rewards-total-points');
        if (el1) el1.textContent = totalPoints.toLocaleString('pt-BR');
        if (el2) el2.textContent = totalPoints.toLocaleString('pt-BR');
    }

    // ============================================================
    // SCREEN NAVIGATION
    // ============================================================

    function showScreen(name) {
        Object.values(screens).forEach(s => s.classList.remove('active'));
        if (screens[name]) screens[name].classList.add('active');
    }

    // ============================================================
    // CANVAS MANAGEMENT
    // ============================================================

    function resizeCanvas() {
        if (!screens.game) return;
        updateCanvasRect();
        // Na corrida 3D este canvas só recebe os toques: fica sem pixels para não gastar memória.
        const dpr = screens.game.classList.contains('is-3d') ? 0 : Math.min(window.devicePixelRatio || 1, 2);
        const rect = screens.game.getBoundingClientRect();
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        canvas.style.width = rect.width + 'px';
        canvas.style.height = rect.height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        if (currentGame && currentGame.resize) {
            currentGame.resize(rect.width, rect.height);
            currentGame.render();
        }
    }

    function getCanvasLogicalSize() {
        const rect = screens.game.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
    }

    // ============================================================
    // EVENT LISTENERS
    // ============================================================

    function setupMenuListeners() {
        document.querySelectorAll('.game-btn').forEach(btn => {
            btn.addEventListener('click', () => startGame(btn.dataset.game));
        });
        document.getElementById('rewards-btn').addEventListener('click', showRewards);
        document.getElementById('ranking-btn').addEventListener('click', () => openRanking());
    }

    function setupGameListeners() {
        // Touch events
        canvas.addEventListener('touchstart', handleTouchStart, { passive: false });
        canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
        canvas.addEventListener('touchend', handleTouchEnd, { passive: false });

        // Mouse events (desktop)
        let mouseDown = false;
        canvas.addEventListener('mousedown', (e) => {
            mouseDown = true;
            handlePointerStart(e.clientX, e.clientY);
        });
        canvas.addEventListener('mousemove', (e) => {
            if (mouseDown) handlePointerMove(e.clientX, e.clientY);
        });
        canvas.addEventListener('mouseup', (e) => {
            mouseDown = false;
            handlePointerEnd(e.clientX, e.clientY);
        });
        canvas.addEventListener('mouseleave', (e) => {
            if (mouseDown) {
                mouseDown = false;
                handlePointerEnd(e.clientX, e.clientY);
            }
        });

        canvas.addEventListener('touchcancel', () => { if (currentGame?.onTouchEnd) currentGame.onTouchEnd(0, 0); });
        document.querySelectorAll('[data-control]').forEach(btn => btn.addEventListener('click', () => {
            if (currentGame && !isPaused && !finished && !tutorial) currentGame.onKeyDown(btn.dataset.control);
        }));
        // Keyboard
        document.addEventListener('keydown', handleKeyDown);

        // HUD
        document.getElementById('back-btn').addEventListener('click', () => {
            if (tutorial) quitToMenu();
            else if (currentGame) pauseGame();
        });
        document.getElementById('pause-btn').addEventListener('click', () => {
            if (currentGame) pauseGame();
        });
        const soundBtn = document.getElementById('sound-btn');
        const showSound = () => {
            const muted = window.ChefJohnAudio.isMuted();
            soundBtn.textContent = muted ? '🔇' : '🔊';
            soundBtn.setAttribute('aria-pressed', String(!muted));
        };
        soundBtn.addEventListener('click', () => { window.ChefJohnAudio.setMuted(!window.ChefJohnAudio.isMuted()); showSound(); });
        showSound();
    }

    function setupOverlayListeners() {
        document.getElementById('next-delivery').addEventListener('click',()=>{
            if(currentGame?.state==='delivery'){currentGame.nextStage();document.getElementById('delivery-overlay').classList.add('hidden');}
        });
        document.getElementById('resume-btn').addEventListener('click', resumeGame);
        document.getElementById('quit-btn').addEventListener('click', quitToMenu);
        document.getElementById('retry-btn').addEventListener('click', retryGame);
        document.getElementById('menu-btn').addEventListener('click', quitToMenu);
        document.getElementById('tutorial-start-btn').addEventListener('click', () => {
            if (needsReload) { location.reload(); return; }
            if (!currentGame) {
                // A corrida não abriu (showRunnerProblem): tenta de novo ou volta ao menu.
                if (is3D(currentGameType)) { if (window.SushinachosRun3D?.supported()) prepareRunner(); else quitToMenu(); }
                return;
            }
            document.getElementById('tutorial-overlay').classList.add('hidden');
            tutorial = false;
            track('tutorial_conclude', { game: currentGameType });
            resumeGame();
        });
        document.getElementById('register-invite-btn').addEventListener('click', () => openRegisterModal({ from: 'gameover' }));
    }

    function setupRewardsListeners() {
        document.getElementById('rewards-back').addEventListener('click', () => showScreen('menu'));
    }

    function setupRankingListeners() {
        document.getElementById('ranking-back').addEventListener('click', () => showScreen('menu'));
        document.querySelectorAll('#ranking-game-tabs [data-ranking-game]').forEach(btn => {
            btn.addEventListener('click', () => {
                rankingGame = btn.dataset.rankingGame;
                updateRankingTabsUI();
                loadRanking();
            });
        });
        document.querySelectorAll('#ranking-period-toggle [data-ranking-period]').forEach(btn => {
            btn.addEventListener('click', () => {
                rankingPeriod = btn.dataset.rankingPeriod;
                updateRankingTabsUI();
                loadRanking();
            });
        });
    }

    // ---- Coordinate helpers ----
    let cachedCanvasRect = null;

    function updateCanvasRect() {
        if (canvas) {
            cachedCanvasRect = canvas.getBoundingClientRect();
        }
    }

    function getCanvasCoords(clientX, clientY) {
        if (!cachedCanvasRect) updateCanvasRect();
        return { x: clientX - cachedCanvasRect.left, y: clientY - cachedCanvasRect.top };
    }

    // ---- Touch handlers ----
    // No skate um polegar pode estar no botão do turbo: vale o dedo que está na pista.
    function touchOf(e) {
        return currentGameType === 'skate' && e.targetTouches?.[0] || e.touches[0];
    }

    function handleTouchStart(e) {
        e.preventDefault();
        if (isPaused || held || !currentGame) return;
        updateCanvasRect();
        const t = touchOf(e);
        const c = getCanvasCoords(t.clientX, t.clientY);
        if (currentGame.onTouchStart) currentGame.onTouchStart(c.x, c.y, e);
    }

    function handleTouchMove(e) {
        e.preventDefault();
        if (isPaused || held || !currentGame) return;
        const t = touchOf(e);
        const c = getCanvasCoords(t.clientX, t.clientY);
        if (currentGame.onTouchMove) currentGame.onTouchMove(c.x, c.y, e);
    }

    function handleTouchEnd(e) {
        e.preventDefault();
        if (isPaused || held || !currentGame) return;
        // Pass end coordinates via changedTouches
        let cx = 0, cy = 0;
        if (e.changedTouches && e.changedTouches.length > 0) {
            const c = getCanvasCoords(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
            cx = c.x;
            cy = c.y;
        }
        if (currentGame.onTouchEnd) currentGame.onTouchEnd(cx, cy, e);
    }

    // ---- Mouse/pointer handlers ----
    function handlePointerStart(clientX, clientY) {
        if (isPaused || held || !currentGame) return;
        updateCanvasRect();
        const c = getCanvasCoords(clientX, clientY);
        if (currentGame.onTouchStart) currentGame.onTouchStart(c.x, c.y);
    }

    function handlePointerMove(clientX, clientY) {
        if (isPaused || !currentGame) return;
        const c = getCanvasCoords(clientX, clientY);
        if (currentGame.onTouchMove) currentGame.onTouchMove(c.x, c.y);
    }

    function handlePointerEnd(clientX, clientY) {
        if (isPaused || !currentGame) return;
        const c = getCanvasCoords(clientX, clientY);
        if (currentGame.onTouchEnd) currentGame.onTouchEnd(c.x, c.y);
    }

    // ---- Keyboard handler ----
    // Fim de jogo no teclado: setas para cima e para baixo percorrem os botões, e o Enter vale "Jogar de Novo" se nada mais for escolhido.
    function handleGameOverKey(e) {
        if (!['ArrowUp', 'ArrowDown', 'Enter', ' '].includes(e.key)) return;
        const overlay = document.getElementById('gameover-overlay');
        if (overlay.classList.contains('hidden')) return;
        const inside = overlay.contains(document.activeElement);
        if (['coupon-modal', 'register-modal'].some(id => !document.getElementById(id).classList.contains('hidden'))) {
            // Um aviso aberto por cima não pode acionar o botão que ficou atrás dele.
            if (inside) e.preventDefault();
            return;
        }
        // Tecla ainda apertada da corrida não escolhe nada.
        if (e.repeat || performance.now() - gameOverAt < 500) { e.preventDefault(); return; }
        const retry = document.getElementById('retry-btn');
        if (e.key === 'Enter' || e.key === ' ') {
            if (e.key === 'Enter' && !inside) { e.preventDefault(); retry.click(); }
            return;
        }
        e.preventDefault();
        const buttons = [...overlay.querySelectorAll('button')].filter(b => b.offsetParent);
        const from = buttons.indexOf(inside ? document.activeElement : retry);
        buttons[(from + (e.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length].focus();
    }

    function handleKeyDown(e) {
        if (finished) { handleGameOverKey(e); return; }
        if (!currentGame || tutorial || held) return;
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
        if (e.repeat && isReplayed(currentGameType)) return;
        if (e.key === 'Escape') {
            if (isPaused) resumeGame();
            else pauseGame();
            return;
        }
        if (isPaused) return;
        if (currentGame.onKeyDown) currentGame.onKeyDown(e.key);
    }

    // ============================================================
    // GAME LIFECYCLE
    // ============================================================

    function startGame(gameType) {
        if (window.ChefJohnAudio) window.ChefJohnAudio.unlock();
        currentGameType = gameType;
        tutorial = true;
        needsReload = flat = false;
        track('game_start', { game: gameType });
        showScreen('game');
        screens.game.dataset.game = gameType;
        fillTutorial(gameType);
        document.getElementById('tutorial-overlay').classList.remove('hidden');
        document.getElementById('runner-controls').classList.toggle('hidden', !isReplayed(gameType));
        setStartButton(false);
        useNotch(gameType === 'skate' || gameType === 'ninja' && is3D('ninja'));
        checkOrientation();
        if (is3D(gameType)) prepareRunner();
        else actuallyStartGame();
    }

    // O skate e o Ninja 3D ocupam a tela até as bordas e desviam do recorte pelo CSS; os outros jogos seguem dentro da área segura.
    function useNotch(on) {
        const meta = document.querySelector('meta[name="viewport"]'), plain = meta.content.replace(', viewport-fit=cover', '');
        meta.content = on ? plain + ', viewport-fit=cover' : plain;
    }

    // O skate só anda com a tela deitada. Em pé, um aviso cobre tudo e param movimento, comandos, pontos, tempo e música.
    // Ao deitar, um instante para firmar o aparelho e a partida segue de onde estava. No fim de jogo não há o que segurar.
    const RELEASE = 800; // ms
    function checkOrientation() {
        const stop = currentGameType === 'skate' && !finished && upright.matches;
        document.getElementById('rotate-notice').classList.toggle('hidden', !stop);
        clearTimeout(releaseTimer);
        if (stop) {
            if (!held && window.ChefJohnAudio) window.ChefJohnAudio.pause();
            held = true;
            currentGame?.onTouchEnd?.(0, 0);
            cancelAnimationFrame(animationFrameId);
        } else if (held) {
            if (currentGameType === 'skate') releaseTimer = setTimeout(release, RELEASE);
            else held = false;
        }
    }

    function release() {
        held = false;
        if (!currentGame || finished) return;
        cancelAnimationFrame(animationFrameId);
        lastTime = performance.now();
        if (tutorial) animationFrameId = requestAnimationFrame(previewLoop);
        else if (!isPaused) {
            if (window.ChefJohnAudio) window.ChefJohnAudio.unlock();
            animationFrameId = requestAnimationFrame(gameLoop);
        }
    }

    function fillTutorial(gameType) {
        const platform = isMobilePlatform() ? 'mobile' : 'desktop';
        const tut = (TUTORIALS[platform] && TUTORIALS[platform][gameType]) || TUTORIALS[gameType];
        document.getElementById('tutorial-icon').textContent = tut.icon;
        document.getElementById('tutorial-title').textContent = tut.title;
        document.getElementById('tutorial-text').textContent = tut.text;
    }

    function setStartButton(waiting) {
        const button = document.getElementById('tutorial-start-btn');
        button.disabled = waiting;
        button.textContent = 'Bora jogar! →';
        document.querySelector('.tutorial-content').classList.toggle('loading', waiting); // css/3d.css
    }

    // O cenário é montado com o loading na tela de abertura.
    async function prepareRunner() {
        const run3d = window.SushinachosRun3D, ticket = ++runnerTicket, game = currentGameType;
        fillTutorial(game);
        document.querySelector('.runner-loading').firstChild.data = game === 'ninja' ? 'Montando o jardim…' : 'Montando a orla…';
        if (stage3d && stage3d.game !== game) stage3d = null; // o boot desfaz o cenário do outro jogo
        if (!stage3d) {
            cancelAnimationFrame(animationFrameId);
            if (currentGame) currentGame.destroy();
            currentGame = null;
            screens.game.classList.add('is-3d');
            setStartButton(true);
            const stage = run3d?.supported() ? await run3d.load(screens.game, dropStage3d, game) : null;
            if (ticket !== runnerTicket || !tutorial || currentGameType !== game) return;
            if (stage) stage3d = stage;
            setStartButton(false);
            if (!stage && game === 'ninja') { playFlat(); return; }
            if (!stage) { showRunnerProblem(); return; }
        }
        actuallyStartGame();
    }

    // A corrida não abriu: explica no lugar do tutorial, e o botão tenta de novo ou volta ao menu.
    function showRunnerProblem() {
        const supported = window.SushinachosRun3D?.supported();
        document.getElementById('tutorial-title').textContent = currentGameType === 'skate' ? 'O skate não abriu' : 'A corrida não abriu';
        document.getElementById('tutorial-text').textContent = supported
            ? 'O cenário não carregou. Confira a internet e tente de novo.'
            : 'Este aparelho ou navegador não consegue mostrar a corrida em 3D. Atualize o navegador ou jogue o Sushi Ninja, que funciona normalmente.';
        document.getElementById('tutorial-start-btn').textContent = supported ? 'Tentar de novo' : 'Voltar ao menu';
    }

    // Página aberta antes de uma mudança nas regras: o servidor não conseguiria conferir a corrida.
    function showReload() {
        needsReload = tutorial = isPaused = true;
        cancelAnimationFrame(animationFrameId);
        if (currentGame) currentGame.destroy();
        currentGame = null;
        document.getElementById('tutorial-title').textContent = 'Jogo atualizado';
        document.getElementById('tutorial-text').textContent = 'Saiu uma versão nova do jogo. Recarregue a página para suas partidas valerem.';
        setStartButton(false);
        document.getElementById('tutorial-start-btn').textContent = 'Recarregar';
        document.getElementById('tutorial-overlay').classList.remove('hidden');
    }

    // O navegador tirou o WebGL ou o desenho falhou. No fim de jogo não há o que fazer: a próxima partida monta outro cenário.
    function dropStage3d() {
        const old = currentGame;
        stage3d = null;
        if (!old?.stage3d || finished) return;
        if (!tutorial && !isPaused) pauseGame();
        cancelAnimationFrame(animationFrameId);
        currentGame = null;
        if (currentGameType === 'ninja') playFlat(old);
        else if (tutorial) { old.destroy(); showRunnerProblem(); } else rebuildRunner(old);
    }

    // Sem 3D, o Ninja segue na versão 2D: do começo, ou de onde a partida estava, em pausa.
    function playFlat(old) {
        flat = true;
        useNotch(false);
        if (!old || tutorial) { old?.destroy(); actuallyStartGame(); return; }
        hasMusic = false;
        if (window.ChefJohnAudio) window.ChefJohnAudio.prepareMusic(false);
        screens.game.classList.remove('is-3d');
        const size = getCanvasLogicalSize(), game = new PizzaNinjaGame(canvas, size.width, size.height, handleGameOver);
        for (const key of Object.keys(new NinjaRules(1, 1, null))) if (!['w', 'h', 'onGameOver'].includes(key)) game[key] = old[key];
        const seen = old.detail?.();
        game.detail = () => ({ ...seen, detail_end: '2d' });
        old.destroy();
        currentGame = game;
        resizeCanvas();
    }

    // Monta outro cenário com a partida pausada e continua de onde ela estava; se não der, a partida termina valendo os pontos feitos.
    async function rebuildRunner(old) {
        const ticket = ++runnerTicket, resume = document.getElementById('resume-btn'), label = resume.textContent;
        resume.disabled = true;
        resume.textContent = 'Remontando a orla…';
        const game3d = currentGameType, stage = await window.SushinachosRun3D.load(screens.game, dropStage3d, game3d);
        resume.disabled = false;
        resume.textContent = label;
        if (stage) stage3d = stage;
        if (ticket !== runnerTicket || currentGameType !== game3d) return;
        if (!stage) {
            currentGame = old;
            document.getElementById('pause-overlay').classList.add('hidden');
            handleGameOver(old.score);
            return;
        }
        const Rules = game3d === 'skate' ? SkateRules : RunnerRules, size = getCanvasLogicalSize(), game = stage.createGame(size.width, size.height, handleGameOver);
        for (const key of Object.keys(new Rules(1, 1, null))) if (!['w', 'h', 'onGameOver'].includes(key)) game[key] = old[key];
        game.intro = false;
        old.destroy();
        currentGame = game;
        currentGame.render();
    }

    function actuallyStartGame() {
        cancelAnimationFrame(animationFrameId);
        if (currentGame?.destroy) currentGame.destroy();
        currentGame = null;
        playElapsed = 0;
        pendingRanking = null;
        quitTracked = false;
        trackedDeliveryStage = -1;
        apiSession = null;
        if (window.ChefJohnRanking) {
            const session = { readyAt: 0, data: null, settled: false };
            session.opened = window.ChefJohnRanking.createSession(currentGameType).then(data => {
                if (session.settled) return null; // chegou tarde: a corrida já começou com outra semente
                session.settled = true;
                session.readyAt = performance.now();
                return session.data = data;
            });
            apiSession = session;
        }
        const running = is3D(currentGameType), replayed = isReplayed(currentGameType);
        waitingSeed = replayed && Boolean(apiSession);
        screens.game.classList.toggle('is-3d', running);
        resizeCanvas();
        const size = getCanvasLogicalSize();
        const Game = { catcher: PizzaCatcherGame, ninja: PizzaNinjaGame }[currentGameType];
        currentGame = running ? stage3d.createGame(size.width, size.height, handleGameOver) : new Game(canvas, size.width, size.height, handleGameOver);
        if (flat) currentGame.detail = () => ({ detail_start: '2d', detail_end: '2d', detail_changes: 0 });
        if (replayed) plantRun();
        else currentGame.start();
        hasMusic = running;
        musicMoment = '';
        musicPace = 'normal';
        if (window.ChefJohnAudio) window.ChefJohnAudio.prepareMusic(hasMusic, hasMusic && stage3d.musicFor(currentGame.stage));
        finished = false;
        isPaused = tutorial;
        document.getElementById('game-score').textContent = '0';
        updateRunnerTurboUI();
        currentGame.render();
        lastTime = performance.now();
        if (held) return; // release() retoma
        if (!tutorial) animationFrameId = requestAnimationFrame(gameLoop);
        else if (currentGame?.preview) animationFrameId = requestAnimationFrame(previewLoop);
    }

    // Sem semente do servidor, a corrida sorteia a dela e não pode ser registrada.
    function plantRun(seed) {
        currentGame.start(seed);
        if (currentGameType === 'skate') {
            if (!testSkate) return;
            if (testSkate === 'rapido') { currentGame.passes = 80; currentGame.speed = currentGame.topSpeed(); }
            const meters = testArrival ? SkateRules.LENGTH - 120 : (testStage || 0) * SkateRules.STAGE;
            if (meters) Object.assign(currentGame, { x: meters * 20, stage: currentGame.stageAt(meters * 20), laid: -1, platforms: [{ ...currentGame.platforms[0], x: meters * 20 - 800 }] }).fillCourse();
            return;
        }
        if (testStage !== null) currentGame.stage = testStage;
        if (testArrival) currentGame.distance = currentGame.stageLength() - 120;
    }

    // Segura a corrida na abertura até a semente chegar; true quando ela pode começar.
    function seedArrived(timestamp) {
        const session = apiSession;
        session.limit ??= timestamp + SEED_WAIT;
        if (!session.settled && timestamp < session.limit) return false;
        session.settled = true;
        waitingSeed = false;
        if (session.data?.reload) { showReload(); return false; }
        plantRun(session.data?.seed);
        return true;
    }

    function previewLoop(timestamp) {
        if (!tutorial || held || !currentGame?.preview) return;
        if (apiSession?.data?.reload) { showReload(); return; }
        animationFrameId = requestAnimationFrame(previewLoop);
        currentGame.preview(Math.max(0, Math.min((timestamp - lastTime) / 1000, 0.05)));
        lastTime = timestamp;
    }

    function gameLoop(timestamp) {
        if (!currentGame || isPaused || held) return;

        const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
        lastTime = timestamp;
        if (waitingSeed && !seedArrived(timestamp)) {
            if (currentGame) currentGame.preview(dt);
            if (currentGame) animationFrameId = requestAnimationFrame(gameLoop);
            return;
        }
        playElapsed += dt;

        if (currentGame.advance) currentGame.advance(dt); // a corrida anda em passos fixos
        else currentGame.update(dt);
        if (hasMusic) followMusic();
        const delivering=currentGame.state==='delivery';
        document.getElementById('delivery-overlay').classList.toggle('hidden',!delivering);
        if(delivering&&currentGame.deliveryTitle)document.getElementById('delivery-title').textContent=currentGame.deliveryTitle();
        if(delivering&&currentGameType==='runner'&&trackedDeliveryStage!==currentGame.stage){
            trackedDeliveryStage=currentGame.stage;
            track('runner_delivery',{...playStats(),destination:currentGame.destinationKind()});
        }
        currentGame.render();
        if (!currentGame) return; // o cenário caiu durante o desenho (dropStage3d)

        // Update HUD
        document.getElementById('game-score').textContent =
            currentGame.score.toLocaleString('pt-BR');
        updateRunnerTurboUI();

        if (!finished && !isPaused) animationFrameId = requestAnimationFrame(gameLoop);
    }

    // A música acompanha o estado da corrida; as regras não sabem que ela existe.
    function followMusic() {
        const audio = window.ChefJohnAudio, run = currentGame;
        if (!audio || !run) return;
        const moment = run.state + run.stage;
        if (moment !== musicMoment) {
            const going = musicMoment.startsWith('playing');
            musicMoment = moment;
            musicPace = 'normal';
            // No skate o clima muda sem parar a partida: a música passa de uma para a outra em vez de recomeçar.
            if (run.state === 'playing') audio[going ? 'changeMusic' : 'startMusic'](stage3d.musicFor(run.stage));
            else if (run.state === 'arriving') {
                audio.normalMusic();
                // Freada uniforme até parar: o tempo que falta é o dobro da distância pela velocidade.
                audio.arriveMusic(run.brakeTime ? run.brakeTime() : 2 * (run.stopAt() - run.distance) / run.speed);
            } else if (run.state === 'gameover') audio.crashMusic();
        }
        if (run.state !== 'playing' || !('turboTime' in run)) return; // no skate a música não acelera com o turbo
        // O sopro da volta começa um pouco antes, para o tom cair no instante em que o turbo acaba.
        const boost = Math.max(run.turboTime, run.pepperTime); // a pimenta usa a mesma música do turbo
        const pace = boost > 0.14 ? 'turbo' : boost > 0 ? 'voltando' : 'normal';
        if (pace === musicPace) return;
        musicPace = pace;
        if (pace === 'turbo') audio.turboMusic();
        else if (pace === 'voltando') audio.endTurboMusic(boost);
        else audio.normalMusic();
    }

    function updateRunnerTurboUI() {
        const btn = document.getElementById('runner-turbo');
        if (!btn) return;
        const runner = isReplayed(currentGameType) && currentGame, skate = currentGameType === 'skate';
        const left = runner ? currentGame[skate ? 'boost' : 'turboTime'] : 0;
        const active = left > 0;
        const cooldown = runner ? currentGame[skate ? 'boostWait' : 'turboCooldown'] : 0;
        const small = btn.querySelector('small');
        btn.disabled = !runner || isPaused || finished || tutorial || cooldown > 0 || currentGame.pepperTime > 0;
        btn.classList.toggle('turbo-active', active);
        if (small) small.textContent = active ? `TURBO ${left.toFixed(1)}s` : cooldown > 0 ? `${cooldown.toFixed(1)}s` : 'TURBO';
        btn.setAttribute('aria-label', active ? 'Turbo ativado' : cooldown > 0 ? `Turbo recarregando, ${cooldown.toFixed(1)} segundos` : 'Ativar Turbo');
    }

    function pauseGame() {
        if (finished || tutorial || !currentGame) return;
        if (currentGame.onTouchEnd) currentGame.onTouchEnd(0, 0);
        isPaused = true;
        if (window.ChefJohnAudio) window.ChefJohnAudio.pause();
        cancelAnimationFrame(animationFrameId);
        track('pause', { game: currentGameType });
        document.getElementById('pause-overlay').classList.remove('hidden');
    }

    function resumeGame() {
        if (finished || tutorial || !currentGame) return;
        cancelAnimationFrame(animationFrameId);
        document.getElementById('pause-overlay').classList.add('hidden');
        isPaused = false;
        if (held) return; // release() religa o som e retoma
        if (window.ChefJohnAudio) window.ChefJohnAudio.unlock();
        lastTime = performance.now();
        animationFrameId = requestAnimationFrame(gameLoop);
    }

    function handleGameOver(score) {
        if (finished) return;
        // Quem chegou ao fim do skate fica com a vinheta da vitória.
        const won = currentGameType === 'skate' && !currentGame?.hitObject;
        if (window.ChefJohnAudio && !won) window.ChefJohnAudio.play('gameover');
        finished = true;
        isPaused = true;
        score = Math.max(0, Math.floor(score));
        cancelAnimationFrame(animationFrameId);
        const duration = Math.round(playElapsed * 10) / 10;
        track('game_over', endStats(score));
        const counts = !(currentGameType === 'skate' ? testSkate : currentGameType === 'runner' && testStage !== null);
        const proof = isReplayed(currentGameType) ? currentGame.report() : { score, duration };
        pendingRanking = counts ? { duration, play: { game: currentGameType, ...proof } } : null;

        // Best score
        const prevBest = bestScores[currentGameType] || 0;
        const isNewBest = counts && score > prevBest;
        if (isNewBest) bestScores[currentGameType] = score;

        // Add points
        if (counts) totalPoints += score;
        saveData();
        updatePointsDisplay();

        // Update overlay
        document.getElementById('final-score-value').textContent =
            score.toLocaleString('pt-BR');

        const bestEl = document.getElementById('best-score-display');
        if (!counts) {
            bestEl.textContent = 'Teste: não vale pontos';
        } else if (isNewBest && score > 0) {
            bestEl.textContent = '🏆 Novo recorde!';
        } else {
            bestEl.textContent = `Melhor: ${(bestScores[currentGameType] || 0).toLocaleString('pt-BR')}`;
        }
        bestEl.style.display = 'block';

        // Fun title
        const titles = score >= 100
            ? ['🍣 Incrível!', '🔥 Mandou bem!', '⭐ Espetacular!', '🏆 Mestre Sushinachos!']
            : ['🌮 Fim de Jogo!', '🥢 Boa tentativa!', '🍣 Quase lá!'];
        document.getElementById('gameover-title').textContent = won ? '🛹 Você chegou ao Sushinachos!' :
            titles[Math.floor(Math.random() * titles.length)];

        handlePostGamePlayerFlow(counts ? score : 0);
        document.getElementById('gameover-overlay').classList.remove('hidden');
        gameOverAt = performance.now();
        document.getElementById('retry-btn').focus({ preventScroll: true });
    }

    // ============================================================
    // RANKING (geral e mensal, via server.js / PostgreSQL)
    // ============================================================

    function openRanking(initialGame) {
        showScreen('ranking');
        rankingGame = initialGame || currentGameType || rankingGame;
        updateRankingTabsUI();
        loadRanking();
    }

    function updateRankingTabsUI() {
        document.querySelectorAll('#ranking-game-tabs [data-ranking-game]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.rankingGame === rankingGame);
        });
        document.querySelectorAll('#ranking-period-toggle [data-ranking-period]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.rankingPeriod === rankingPeriod);
        });
    }

    async function loadRanking() {
        const list = document.getElementById('ranking-list');
        const loading = document.getElementById('ranking-loading');
        const empty = document.getElementById('ranking-empty');
        list.innerHTML = '';
        empty.classList.add('hidden');
        loading.classList.remove('hidden');

        if (!window.ChefJohnRanking) {
            loading.classList.add('hidden');
            empty.textContent = 'Ranking indisponível agora. Seus SN Coins continuam valendo — tente de novo mais tarde!';
            empty.classList.remove('hidden');
            return;
        }

        const data = await window.ChefJohnRanking.fetchRanking(rankingGame, rankingPeriod, lastPlayerName);
        loading.classList.add('hidden');
        track('ranking_view', { game: rankingGame, period: rankingPeriod });

        if (!data || !Array.isArray(data.scores)) {
            empty.textContent = 'Ranking indisponível agora. Seus SN Coins continuam valendo — tente de novo mais tarde!';
            empty.classList.remove('hidden');
            return;
        }
        if (data.scores.length === 0) {
            empty.textContent = 'Ninguém pontuou neste recorte ainda. Jogue e seja o primeiro!';
            empty.classList.remove('hidden');
            return;
        }
        renderRankingList(data);
    }

    function renderRankingList(data) {
        const list = document.getElementById('ranking-list');
        list.innerHTML = '';
        let normalizedName = '';
        try { normalizedName = lastPlayerName.trim().replace(/\s+/g, ' ').toLocaleUpperCase('pt-BR'); } catch (e) { normalizedName = ''; }

        let playerInList = false;
        data.scores.forEach((row, idx) => {
            const li = document.createElement('li');
            const isYou = Boolean(normalizedName) && row.name === normalizedName;
            if (isYou) playerInList = true;
            li.className = 'ranking-row' + (isYou ? ' you' : '');
            li.innerHTML = `<span class="ranking-pos">${idx + 1}º</span><span class="ranking-name">${escapeHTML(row.name)}</span><span class="ranking-score">${row.score.toLocaleString('pt-BR')}</span>`;
            list.appendChild(li);
        });

        if (!playerInList && data.player) {
            const li = document.createElement('li');
            li.className = 'ranking-row you ranking-row-outside';
            li.innerHTML = `<span class="ranking-pos">${data.player.rank}º</span><span class="ranking-name">${escapeHTML(data.player.name)}</span><span class="ranking-score">${data.player.score.toLocaleString('pt-BR')}</span>`;
            list.appendChild(li);
        }
    }

    function escapeHTML(text) {
        return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function retryGame() {
        document.getElementById('gameover-overlay').classList.add('hidden');
        if (currentGame && currentGame.destroy) currentGame.destroy();
        currentGame = null;
        // O cenário caiu na tela de fim de jogo: abre o jogo do começo, com o tutorial.
        if (is3D(currentGameType) && !stage3d) { finished = false; startGame(currentGameType); return; }
        finished = false;
        checkOrientation();
        actuallyStartGame();
    }

    function quitToMenu() {
        trackQuit('menu');
        document.getElementById('delivery-overlay').classList.add('hidden');
        document.getElementById('pause-overlay').classList.add('hidden');
        document.getElementById('gameover-overlay').classList.add('hidden');
        document.getElementById('tutorial-overlay').classList.add('hidden');
        cancelAnimationFrame(animationFrameId);
        if (currentGame && currentGame.destroy) currentGame.destroy();
        currentGame = null;
        currentGameType = null;
        apiSession = null;
        hasMusic = false;
        if (window.ChefJohnAudio) window.ChefJohnAudio.prepareMusic(false);
        useNotch(false);
        tutorial = false;
        finished = false;
        isPaused = false;
        useNotch(false);
        checkOrientation();
        updatePointsDisplay();
        showScreen('menu');
        refreshCampaigns();
    }

    // ============================================================
    // CAMPAIGNS - menu strip, campaign modal, cadastro, cupom
    // window.ChefJohnCampaigns already resolves every failure to null/{ok:false}
    // instead of throwing, so this whole section is a no-op without a backend.
    // ============================================================

    function setupCampaignListeners() {
        document.getElementById('campaign-modal-close').addEventListener('click', closeCampaignModal);
        document.getElementById('campaign-modal').addEventListener('click', (e) => {
            if (e.target.id === 'campaign-modal') closeCampaignModal();
        });
        document.getElementById('campaign-modal-play-btn').addEventListener('click', playFromCampaignModal);
        document.getElementById('campaign-modal-register-btn').addEventListener('click', () => {
            const id = campaignModalCampaignId;
            closeCampaignModal();
            openRegisterModal({ from: 'campaign', campaignId: id });
        });

        document.getElementById('register-modal-close').addEventListener('click', closeRegisterModal);
        document.getElementById('register-modal').addEventListener('click', (e) => {
            if (e.target.id === 'register-modal') closeRegisterModal();
        });
        const phoneInput = document.getElementById('register-phone-input');
        phoneInput.addEventListener('input', () => {
            if (!window.ChefJohnCampaigns) return;
            phoneInput.value = window.ChefJohnCampaigns.maskPhoneInput(phoneInput.value);
            document.getElementById('register-status').textContent = '';
            askRegisterCode(false); // outro número: começa de novo pelo cadastro
        });
        document.getElementById('register-submit-btn').addEventListener('click', submitRegisterForm);
        document.getElementById('register-forget-btn').addEventListener('click', forgetPlayer);

        document.getElementById('coupon-modal-close').addEventListener('click', showNextCoupon);

        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            if (!document.getElementById('coupon-modal').classList.contains('hidden')) { showNextCoupon(); return; }
            if (!document.getElementById('register-modal').classList.contains('hidden')) { closeRegisterModal(); return; }
            if (!document.getElementById('campaign-modal').classList.contains('hidden')) closeCampaignModal();
        });
    }

    async function refreshCampaigns() {
        if (!window.ChefJohnCampaigns) { renderCampaignsStrip(null); return; }
        renderCampaignsStrip(await window.ChefJohnCampaigns.list());
    }

    function renderCampaignsStrip(data) {
        const strip = document.getElementById('campaigns-strip');
        const trackEl = document.getElementById('campaigns-track');
        if (campaignCountdownTimer) { clearInterval(campaignCountdownTimer); campaignCountdownTimer = null; }
        campaignsData = data && Array.isArray(data.campaigns) && data.campaigns.length > 0 ? data : null;
        campaignsById = {};
        const scrolled = trackEl.scrollLeft;
        strip.removeAttribute('aria-busy');
        trackEl.textContent = '';
        if (!campaignsData) {
            strip.classList.add('hidden');
            return;
        }
        campaignRefreshedOnZero = {};
        campaignsData.campaigns.forEach(c => {
            campaignsById[c.id] = c;
            trackEl.appendChild(buildCampaignCard(c));
        });
        strip.classList.remove('hidden');
        trackEl.scrollLeft = scrolled; // a resposta do servidor não desfaz a rolagem de quem já estava olhando
        updateCampaignCountdowns();
        campaignCountdownTimer = setInterval(updateCampaignCountdowns, 1000);
    }

    function formatMultiplier(m) {
        const n = Number(m);
        return Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ',');
    }

    function buildCampaignGoalBar(progress, target) {
        const goal = document.createElement('div');
        goal.className = 'campaign-goal';
        const trackBar = document.createElement('div');
        trackBar.className = 'campaign-goal-track';
        const fill = document.createElement('div');
        fill.className = 'campaign-goal-fill';
        fill.style.width = (target > 0 ? Math.min(100, (progress / target) * 100) : 0) + '%';
        trackBar.appendChild(fill);
        goal.appendChild(trackBar);
        return goal;
    }

    function buildCampaignCard(c) {
        const isChef = Boolean(c.challenger);
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'campaign-card' + (isChef ? ' campaign-card-chef' : '');
        card.dataset.campaignId = String(c.id);
        card.setAttribute('role', 'listitem');

        if (isChef) {
            const photo = document.createElement('img');
            photo.className = 'campaign-chef-photo';
            photo.src = 'assets/home/mascote.webp';
            photo.alt = 'Chef Sushinachos';
            card.appendChild(photo);
        }

        const top = document.createElement('div');
        top.className = 'campaign-card-top';
        if (c.multiplier > 1) {
            const badge = document.createElement('span');
            badge.className = 'campaign-badge';
            badge.textContent = `${formatMultiplier(c.multiplier)}× SN Coin`;
            top.appendChild(badge);
        }
        const countdown = document.createElement('span');
        countdown.className = 'campaign-countdown';
        countdown.dataset.countdownFor = String(c.id);
        top.appendChild(countdown);
        card.appendChild(top);

        const title = document.createElement('h3');
        title.className = 'campaign-title';
        title.textContent = c.title;
        card.appendChild(title);

        if (isChef) {
            const record = document.createElement('span');
            record.className = 'campaign-chef-record';
            record.textContent = `Recorde a bater: ${Number(c.challenger.score).toLocaleString('pt-BR')}`;
            card.appendChild(record);
            const cta = document.createElement('span');
            cta.className = 'campaign-chef-cta';
            cta.textContent = 'Superar Desafio';
            card.appendChild(cta);
        } else {
            const banner = document.createElement('p');
            banner.className = 'campaign-banner';
            banner.textContent = c.bannerText;
            card.appendChild(banner);
        }

        if (c.collective) {
            const goal = buildCampaignGoalBar(c.collective.progress, c.collective.target);
            const label = document.createElement('span');
            label.className = 'campaign-goal-label';
            label.textContent = `Já entregamos ${Number(c.collective.progress).toLocaleString('pt-BR')} de ${Number(c.collective.target).toLocaleString('pt-BR')}`;
            goal.appendChild(label);
            card.appendChild(goal);
        }

        if (!isChef) {
            const rules = document.createElement('span');
            rules.className = 'campaign-rules';
            rules.textContent = 'Ver regras';
            card.appendChild(rules);
        }

        card.addEventListener('click', () => openCampaignModal(c.id));
        return card;
    }

    function updateCampaignCountdowns() {
        if (!campaignsData) return;
        let anyZero = false;
        campaignsData.campaigns.forEach(c => {
            const el = document.querySelector(`[data-countdown-for="${c.id}"]`);
            if (!el) return;
            const remaining = new Date(c.nextChangeAt).getTime() - Date.now();
            if (remaining <= 0) {
                anyZero = true;
                el.textContent = c.live ? 'Terminando…' : 'Começando…';
                return;
            }
            el.textContent = (c.live ? 'Termina em ' : 'Começa em ') + window.ChefJohnCampaigns.formatCountdown(remaining, c.live);
        });
        if (anyZero && !campaignRefreshedOnZero.pending) {
            campaignRefreshedOnZero.pending = true;
            setTimeout(() => { campaignRefreshedOnZero.pending = false; refreshCampaigns(); }, 1500);
        }
    }

    async function openCampaignModal(id) {
        const c = campaignsById[id];
        if (!c || !window.ChefJohnCampaigns) return;
        campaignModalCampaignId = id;
        track('campaign_view', { id });

        document.getElementById('campaign-modal-title').textContent = c.title;
        document.getElementById('campaign-modal-banner').textContent = c.bannerText;
        document.getElementById('campaign-modal-description').textContent = c.description;
        document.getElementById('campaign-modal-rules').textContent = window.ChefJohnCampaigns.formatRules(c);

        const prizeEl = document.getElementById('campaign-modal-prize');
        prizeEl.textContent = '';
        const prizeTitle = document.createElement('strong');
        prizeTitle.textContent = `🎁 ${c.prize.title}`;
        const prizeDesc = document.createElement('p');
        prizeDesc.textContent = c.prize.description;
        prizeEl.appendChild(prizeTitle);
        prizeEl.appendChild(prizeDesc);

        const stockEl = document.getElementById('campaign-modal-stock');
        if (typeof c.stockLeft === 'number') {
            stockEl.textContent = c.stockLeft > 0 ? `Restam ${c.stockLeft.toLocaleString('pt-BR')} brindes` : 'Estoque esgotado por agora';
            stockEl.classList.remove('hidden');
        } else {
            stockEl.classList.add('hidden');
        }

        const collectiveEl = document.getElementById('campaign-modal-collective');
        collectiveEl.textContent = '';
        if (c.collective) {
            const goal = buildCampaignGoalBar(c.collective.progress, c.collective.target);
            const label = document.createElement('span');
            label.className = 'campaign-goal-label';
            label.textContent = `${Number(c.collective.progress).toLocaleString('pt-BR')} de ${Number(c.collective.target).toLocaleString('pt-BR')}`;
            goal.appendChild(label);
            collectiveEl.appendChild(goal);
            collectiveEl.classList.remove('hidden');
        } else {
            collectiveEl.classList.add('hidden');
        }

        const progressEl = document.getElementById('campaign-modal-progress');
        const registerHint = document.getElementById('campaign-modal-register-hint');
        progressEl.classList.add('hidden');
        registerHint.classList.add('hidden');
        if (window.ChefJohnCampaigns.getToken()) {
            const me = await window.ChefJohnCampaigns.me();
            if (campaignModalCampaignId !== id) return; // user closed/switched while we awaited
            const mine = me && Array.isArray(me.campaigns) ? me.campaigns.find(p => p.id === id) : null;
            if (mine) {
                progressEl.textContent = (mine.completed ? 'Meta cumprida! ' : 'Seu progresso: ')
                    + `${mine.progress.toLocaleString('pt-BR')} / ${mine.target.toLocaleString('pt-BR')}`
                    + (mine.completed ? ' ✅' : '');
                progressEl.classList.remove('hidden');
            }
        } else {
            registerHint.classList.remove('hidden');
        }

        document.getElementById('campaign-modal-play-btn').textContent = c.game ? 'Jogar agora' : 'Escolher um jogo';
        document.getElementById('campaign-modal').classList.remove('hidden');
    }

    function closeCampaignModal() {
        document.getElementById('campaign-modal').classList.add('hidden');
        campaignModalCampaignId = null;
    }

    function playFromCampaignModal() {
        const c = campaignsById[campaignModalCampaignId];
        closeCampaignModal();
        if (!c) return;
        if (c.game) {
            track('campaign_play', { id: c.id, game: c.game });
            startGame(c.game);
        }
    }

    // ---- Cadastro (nome + WhatsApp + consentimento LGPD) ----

    function openRegisterModal(context) {
        registerContext = context || null;
        const nameInput = document.getElementById('register-name-input');
        const phoneInput = document.getElementById('register-phone-input');
        const consent = document.getElementById('register-consent-input');
        const status = document.getElementById('register-status');
        const player = window.ChefJohnCampaigns && window.ChefJohnCampaigns.getPlayer();
        nameInput.value = (player && player.name) || lastPlayerName || '';
        phoneInput.value = '';
        consent.checked = false;
        status.textContent = '';
        document.getElementById('register-submit-btn').disabled = false;
        askRegisterCode(false);
        document.getElementById('register-modal').classList.remove('hidden');
        nameInput.focus();
    }

    function closeRegisterModal() {
        document.getElementById('register-modal').classList.add('hidden');
        registerContext = null;
    }

    // Número já cadastrado: em vez de cadastrar, pede o código dado no caixa.
    function askRegisterCode(asking) {
        const input = document.getElementById('register-code-input');
        input.value = '';
        document.getElementById('register-code-box').classList.toggle('hidden', !asking);
        document.getElementById('register-submit-btn').textContent = asking ? 'Entrar com o código' : 'Cadastrar';
        if (asking) input.focus();
    }

    async function submitRegisterForm() {
        if (!window.ChefJohnCampaigns) return;
        const nameInput = document.getElementById('register-name-input');
        const phoneInput = document.getElementById('register-phone-input');
        const consent = document.getElementById('register-consent-input');
        const status = document.getElementById('register-status');
        const btn = document.getElementById('register-submit-btn');
        const name = (nameInput.value || '').trim();
        const phone = window.ChefJohnCampaigns.phoneDigits(phoneInput.value);

        if (!name) { status.textContent = 'Digite seu nome.'; return; }
        if (phone.length !== 11) { status.textContent = 'Digite um WhatsApp válido, com DDD.'; return; }
        if (!consent.checked) { status.textContent = 'É preciso aceitar o uso dos dados para continuar.'; return; }

        lastPlayerName = name;
        try {
            localStorage.setItem('sushinachosPlayerName', name);
            localStorage.setItem('chefJohnPlayerName', name);
        } catch (e) { /* localStorage indisponível */ }

        const withCode = !document.getElementById('register-code-box').classList.contains('hidden');
        const code = document.getElementById('register-code-input').value.trim();
        if (withCode && !/^\d{6}$/.test(code)) { status.textContent = 'Digite os 6 números do código do caixa.'; return; }

        btn.disabled = true;
        status.textContent = withCode ? 'Conferindo o código…' : 'Cadastrando…';
        const result = withCode
            ? await window.ChefJohnCampaigns.recover(phone, code)
            : await window.ChefJohnCampaigns.register(name, phone, true);
        if (!result.ok) {
            btn.disabled = false;
            if (result.registered) askRegisterCode(true);
            status.textContent = result.error || 'Não foi possível cadastrar agora.';
            return;
        }

        track(withCode ? 'player_recover' : 'player_register', {});
        const ctx = registerContext;
        closeRegisterModal();
        refreshCampaigns();
        if (ctx && ctx.from === 'gameover') {
            document.getElementById('register-invite').classList.add('hidden');
            await submitRegisteredPlay();
        } else if (ctx && ctx.from === 'campaign' && ctx.campaignId != null) {
            openCampaignModal(ctx.campaignId);
        }
    }

    async function forgetPlayer() {
        if (!window.ChefJohnCampaigns || !window.ChefJohnCampaigns.getToken()) {
            closeRegisterModal();
            return;
        }
        if (!confirm('Tem certeza que deseja excluir seu cadastro e seus dados do Sushinachos?')) return;
        await window.ChefJohnCampaigns.forget();
        closeRegisterModal();
        refreshCampaigns();
        if (screens.rewards.classList.contains('active')) renderBrindes();
    }

    // ---- Fim de jogo: progresso de campanha e cupons ----

    function resetGameOverPlayerUI() {
        const progress = document.getElementById('campaign-progress');
        progress.classList.add('hidden');
        progress.textContent = '';
        document.getElementById('register-invite').classList.add('hidden');
        const status = document.getElementById('gameover-status');
        status.classList.add('hidden');
        status.textContent = '';
    }

    function handlePostGamePlayerFlow(score) {
        resetGameOverPlayerUI();
        if (!window.ChefJohnCampaigns || score <= 0) return;
        if (window.ChefJohnCampaigns.getToken()) submitRegisteredPlay();
        else document.getElementById('register-invite').classList.remove('hidden');
    }

    async function submitRegisteredPlay() {
        const pending = pendingRanking, session = apiSession;
        if (!pending) return;
        const status = document.getElementById('gameover-status');
        status.classList.remove('hidden');
        status.textContent = 'Registrando sua pontuação…';
        apiSession = null; // one use; a new play may open its own session while this one is being sent
        const token = session && (await session.opened)?.token;
        if (!token) {
            if (pendingRanking === pending) status.textContent = 'Não foi possível registrar sua pontuação agora.';
            return;
        }
        // O servidor mede a partida desde a abertura da sessão. Se a rede atrasou a abertura, espera o
        // tempo que falta, para uma partida de verdade nunca parecer mais longa que a sessão.
        const early = pending.duration * 1000 - (performance.now() - session.readyAt);
        if (early > 0) await new Promise(resolve => setTimeout(resolve, early));
        const result = await window.ChefJohnCampaigns.submitPlay(token, pending.play);
        if (!result.ok) {
            if (pendingRanking !== pending) return; // já começou outra partida
            status.textContent = result.error || 'Não foi possível registrar sua pontuação agora.';
            if (result.noPlayer) { // a partida continua valendo para quem se cadastrar de novo
                apiSession = session;
                document.getElementById('register-invite').classList.remove('hidden');
            }
            return;
        }
        status.classList.add('hidden');
        status.textContent = '';
        renderCampaignProgress(result);
        if (Array.isArray(result.newCoupons) && result.newCoupons.length) {
            const idByTitle = {};
            (result.campaigns || []).forEach(c => { idByTitle[c.title] = c.id; });
            result.newCoupons.forEach(coupon => {
                const campaignId = idByTitle[coupon.campaignTitle];
                couponQueue.push(Object.assign({ campaignId }, coupon));
                track('coupon_won', { campaignId });
            });
            showNextCoupon();
        }
    }

    function renderCampaignProgress(result) {
        const box = document.getElementById('campaign-progress');
        box.textContent = '';
        const bars = [];

        (result.campaigns || []).forEach(c => {
            const row = document.createElement('div');
            row.className = 'campaign-progress-row';
            const label = document.createElement('div');
            label.className = 'campaign-progress-label';
            label.textContent = c.title;
            const bar = document.createElement('div');
            bar.className = 'campaign-progress-track';
            const fill = document.createElement('div');
            fill.className = 'campaign-progress-fill';
            fill.style.width = (c.target > 0 ? Math.min(100, (c.progressBefore / c.target) * 100) : 0) + '%';
            bar.appendChild(fill);
            const numbers = document.createElement('div');
            numbers.className = 'campaign-progress-numbers';
            numbers.textContent = c.minSeconds
                ? `Esta partida foi curta demais: jogue pelo menos ${c.minSeconds} segundos para contar.`
                : `${c.progressBefore.toLocaleString('pt-BR')} → ${c.progress.toLocaleString('pt-BR')} / ${c.target.toLocaleString('pt-BR')}` + (c.completed ? ' ✅' : '');
            row.appendChild(label);
            row.appendChild(bar);
            row.appendChild(numbers);
            box.appendChild(row);
            bars.push({ fill, target: c.target, progress: c.progress });
        });

        if (result.ranking) {
            const parts = [];
            if (result.ranking.allRank) parts.push(`${result.ranking.allRank}º no geral`);
            if (result.ranking.monthRank) parts.push(`${result.ranking.monthRank}º no mês`);
            if (parts.length) {
                const rankRow = document.createElement('div');
                rankRow.className = 'campaign-progress-rank';
                rankRow.textContent = `Você ficou em ${parts.join(' e ')}!`;
                box.appendChild(rankRow);
            }
        }

        if (box.children.length > 0) box.classList.remove('hidden');

        // Animate the bars to their final width on the next frame.
        requestAnimationFrame(() => {
            bars.forEach(b => { b.fill.style.width = (b.target > 0 ? Math.min(100, (b.progress / b.target) * 100) : 0) + '%'; });
        });
    }

    // ---- Cupom comemorativo (fila, um por vez) ----

    function showNextCoupon() {
        const modal = document.getElementById('coupon-modal');
        const coupon = couponQueue.shift();
        if (!coupon) { modal.classList.add('hidden'); return; }
        document.getElementById('coupon-modal-campaign').textContent = coupon.campaignTitle || '';
        document.getElementById('coupon-modal-code').textContent = coupon.code;
        document.getElementById('coupon-modal-prize').textContent = coupon.prizeDescription
            ? `${coupon.prizeTitle} — ${coupon.prizeDescription}` : coupon.prizeTitle;
        document.getElementById('coupon-modal-expiry').textContent = `Válido até ${formatDateBR(coupon.expiresAt)}`;
        renderConfetti();
        modal.classList.remove('hidden');
    }

    function renderConfetti() {
        const el = document.getElementById('coupon-confetti');
        el.textContent = '';
        const glyphs = ['🎉', '⭐', '🍕', '✨'];
        for (let i = 0; i < 18; i++) {
            const span = document.createElement('span');
            span.textContent = glyphs[i % glyphs.length];
            span.style.left = Math.random() * 100 + '%';
            span.style.animationDelay = (Math.random() * 0.6) + 's';
            span.style.animationDuration = (1.6 + Math.random() * 1.1) + 's';
            el.appendChild(span);
        }
    }

    function formatDateBR(iso) {
        try { return new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }); } catch (e) { return ''; }
    }

    // ============================================================
    // MEUS BRINDES - cupons do servidor (o localStorage nunca decide prêmio)
    // ============================================================

    async function showRewards() {
        showScreen('rewards');
        updatePointsDisplay();
        await renderBrindes();
    }

    const COUPON_STATUS_LABELS = { issued: 'Válido', redeemed: 'Usado', expired: 'Expirado', cancelled: 'Cancelado' };

    async function renderBrindes() {
        const playerBox = document.getElementById('brindes-player');
        const loading = document.getElementById('brindes-loading');
        const list = document.getElementById('brindes-list');
        const empty = document.getElementById('brindes-empty');
        const invite = document.getElementById('brindes-campaigns-invite');
        list.textContent = '';
        playerBox.classList.add('hidden');
        empty.classList.add('hidden');
        invite.classList.add('hidden');
        loading.classList.add('hidden');

        if (!window.ChefJohnCampaigns || !window.ChefJohnCampaigns.getToken()) {
            empty.textContent = 'Cadastre-se em uma promoção para acompanhar seus cupons aqui.';
            empty.classList.remove('hidden');
            renderCampaignsInviteInBrindes();
            return;
        }

        loading.classList.remove('hidden');
        const me = await window.ChefJohnCampaigns.me();
        loading.classList.add('hidden');

        if (!me) {
            empty.textContent = 'Não foi possível carregar seus brindes agora. Tente de novo mais tarde.';
            empty.classList.remove('hidden');
            return;
        }

        if (me.player) {
            playerBox.textContent = '';
            const name = document.createElement('strong');
            name.textContent = me.player.name;
            const phone = document.createElement('span');
            phone.textContent = ' · ' + me.player.phoneMasked;
            const forgetBtn = document.createElement('button');
            forgetBtn.type = 'button';
            forgetBtn.className = 'link-btn';
            forgetBtn.textContent = 'Excluir meus dados';
            forgetBtn.addEventListener('click', forgetPlayer);
            playerBox.appendChild(name);
            playerBox.appendChild(phone);
            playerBox.appendChild(document.createElement('br'));
            playerBox.appendChild(forgetBtn);
            playerBox.classList.remove('hidden');
        }

        const coupons = Array.isArray(me.coupons) ? me.coupons : [];
        if (coupons.length === 0) {
            empty.textContent = 'Você ainda não ganhou nenhum cupom. Jogue as promoções ativas para ganhar brindes!';
            empty.classList.remove('hidden');
            renderCampaignsInviteInBrindes();
            return;
        }
        coupons.forEach(coupon => list.appendChild(buildCouponItem(coupon)));
    }

    function buildCouponItem(coupon) {
        const item = document.createElement('div');
        item.className = 'brinde-item brinde-status-' + coupon.status;
        const head = document.createElement('div');
        head.className = 'brinde-head';
        const code = document.createElement('span');
        code.className = 'brinde-code';
        code.textContent = coupon.code;
        const status = document.createElement('span');
        status.className = 'brinde-status-badge';
        status.textContent = COUPON_STATUS_LABELS[coupon.status] || coupon.status;
        head.appendChild(code);
        head.appendChild(status);
        const prize = document.createElement('div');
        prize.className = 'brinde-prize';
        prize.textContent = coupon.prizeTitle;
        const campaignEl = document.createElement('div');
        campaignEl.className = 'brinde-campaign';
        campaignEl.textContent = coupon.campaignTitle || '';
        const dates = document.createElement('div');
        dates.className = 'brinde-dates';
        dates.textContent = coupon.status === 'redeemed' && coupon.redeemedAt
            ? `Usado em ${formatDateBR(coupon.redeemedAt)}`
            : `Válido até ${formatDateBR(coupon.expiresAt)}`;
        item.appendChild(head);
        item.appendChild(prize);
        if (coupon.prizeDescription) {
            const desc = document.createElement('div');
            desc.className = 'brinde-desc';
            desc.textContent = coupon.prizeDescription;
            item.appendChild(desc);
        }
        item.appendChild(campaignEl);
        item.appendChild(dates);
        return item;
    }

    function renderCampaignsInviteInBrindes() {
        const invite = document.getElementById('brindes-campaigns-invite');
        invite.textContent = '';
        if (!campaignsData) { invite.classList.add('hidden'); return; }
        const heading = document.createElement('p');
        heading.className = 'brindes-invite-heading';
        heading.textContent = 'Promoções ativas agora:';
        invite.appendChild(heading);
        campaignsData.campaigns.forEach(c => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'brindes-invite-card';
            btn.textContent = c.title;
            btn.addEventListener('click', () => openCampaignModal(c.id));
            invite.appendChild(btn);
        });
        invite.classList.remove('hidden');
    }

    // ============================================================
    // INIT ON DOM READY
    // ============================================================

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    return { /* public API if needed */ };
})();
