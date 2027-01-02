// Tiny generated sound effects, keeping the games self-contained and fast to load,
// plus the recorded music of the 3D games (assets/audio).
window.ChefJohnAudio = (() => {
    const MUSIC_VOLUME = 0.35;
    // No turbo a música acelera sem mudar o tom (playbackRate subiria o tom e soaria desafinado).
    // Cada *-turbo.m4a é a trilha acelerada por este fator. Para mudar o fator ou a música, gere de novo:
    // ffmpeg -i corrida.m4a -af "rubberband=tempo=1.15:transients=crisp:pitchq=quality,volume=1.2dB" -c:a aac -b:a 128k -movflags +faststart corrida-turbo.m4a
    const TURBO_TEMPO = 1.15;
    const CRASH_FADE = 0.3;                           // na batida a música some neste tempo
    const ARRIVAL_DELAY = 0.15, ARRIVAL_FADE = 0.5;   // do começo da freada até a vinheta, e a saída da música
    const GAMEOVER_DELAY = 0.25;                      // da batida até a vinheta: só o bastante para o som de dano aparecer
    const SWAP_SECONDS = 0.03;                        // cruzamento entre as duas versões, para não estalar
    const WHOOSH_PEAK = 0.14;                         // a troca da música acontece no auge do sopro
    const EFFECTS_VOLUME = 0.16, EFFECTS_OVER_MUSIC = 0.32; // com música tocando, os bipes sobem para continuar audíveis
    // Trilhas: antes do início do loop vem a abertura, tocada uma vez; depois do fim, só folga. Qual toca em cada etapa: MOODS, em js/3d/atmosphere.js.
    const SONGS = {
        corrida: { loopStart: 2.887833, loopEnd: 92.887833 },
        seaside: { loopStart: 10.6, loopEnd: 78.1 },
        skate: { loopStart: 40.386, loopEnd: 91.586 },
        'skate-noite': { loopStart: 12.447854, loopEnd: 94.733563 },
        ninja: { loopStart: 22.141854, loopEnd: 118.141854 }
    };
    // O som de cada jogo com música. turbo: existem versões aceleradas; crash: saída da música e espera até a vinheta, que entra quando o som da queda acaba.
    // finale: o acorde final da vitória, aos 2,6 s do arquivo, cai com o mascote de braços erguidos, 0,4 s depois de parar.
    const KITS = {
        runner: { songs: ['corrida', 'seaside'], turbo: true, jingles: { arrival: 'chegada', gameover: 'fim-de-jogo' }, crash: [CRASH_FADE, GAMEOVER_DELAY] },
        // Sem versão acelerada, e a segunda música só baixa quando o clima pede (changeMusic).
        skate: { songs: ['skate', 'skate-noite'], turbo: false, jingles: { arrival: 'skate-vitoria', gameover: 'skate-derrota' }, crash: [0.25, 0.35], finale: 0.4 - 2.6 },
        ninja: { songs: ['ninja'], turbo: false, jingles: { gameover: 'ninja-derrota' }, crash: [CRASH_FADE, GAMEOVER_DELAY] }
    };
    const CHANGE_FADE = 1.8;                          // passagem entre duas músicas quando o clima muda no meio da partida
    const MUTE_KEY = 'sushinachosMuted';

    let audioContext = null;
    let output = null;      // saída geral: é aqui que o botão de som desliga tudo
    let master = null;      // efeitos
    let musicBus = null;    // música, sem passar pelo volume dos efeitos
    let held = false;       // jogo pausado: nada religa o áudio até a retomada
    let muted = false;
    try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (_) { /* sem armazenamento, começa ligado */ }

    function ensureContext() {
        if (!audioContext) {
            // Antes do primeiro toque o navegador bloqueia o som.
            if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null;
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) return null;
            audioContext = new AudioContext();
            output = audioContext.createGain();
            output.gain.value = muted ? 0 : 1;
            output.connect(audioContext.destination);
            master = audioContext.createGain();
            master.gain.value = withMusic ? EFFECTS_OVER_MUSIC : EFFECTS_VOLUME;
            master.connect(output);
            musicBus = audioContext.createGain();
            musicBus.gain.value = MUSIC_VOLUME;
            musicBus.connect(output);
        }
        // No iPhone uma ligação deixa o estado em 'interrupted', não em 'suspended'.
        if (!held && audioContext.state !== 'running') audioContext.resume().catch(() => {});
        return audioContext;
    }

    function tone(frequency, duration, type = 'sine', volume = 0.25, offset = 0, endFrequency = frequency) {
        const ctx = ensureContext();
        if (!ctx || !master) return;
        const start = ctx.currentTime + offset;
        const oscillator = ctx.createOscillator();
        const gain = ctx.createGain();
        oscillator.type = type;
        oscillator.frequency.setValueAtTime(frequency, start);
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, endFrequency), start + duration);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
        oscillator.connect(gain).connect(master);
        oscillator.start(start);
        oscillator.stop(start + duration + 0.02);
    }

    // Sopro de ar: ruído passando por um filtro que sobe e desce.
    function whoosh(volume = 0.9) {
        const ctx = ensureContext();
        if (!ctx) return;
        const now = ctx.currentTime, length = 0.55;
        const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate), data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
        source.buffer = noise;
        filter.type = 'bandpass';
        filter.Q.value = 1.2;
        filter.frequency.setValueAtTime(350, now);
        filter.frequency.exponentialRampToValueAtTime(2600, now + 0.2);
        filter.frequency.exponentialRampToValueAtTime(600, now + length);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(volume, now + WHOOSH_PEAK);
        gain.gain.exponentialRampToValueAtTime(0.001, now + length);
        source.connect(filter).connect(gain).connect(master);
        source.start(now);
    }

    // Batida de madeira ou raspada: um ruído curto que passa de uma frequência a outra.
    function knock(volume, length, from, to, offset = 0) {
        const ctx = ensureContext();
        if (!ctx) return;
        const start = ctx.currentTime + offset, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
        const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate), data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        source.buffer = noise;
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(from, start);
        filter.frequency.exponentialRampToValueAtTime(to, start + length);
        gain.gain.setValueAtTime(volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + length);
        source.connect(filter).connect(gain).connect(master);
        source.start(start);
    }

    // Rodas do skate: um ruído contínuo com a batida das emendas do piso, que acelera com a velocidade. Zero (no ar) silencia.
    let wheels = null;
    function roll(speed) {
        if (!withMusic || !audioContext || held || !wheels && !speed) return;
        if (!wheels) {
            const rate = audioContext.sampleRate, noise = audioContext.createBuffer(1, rate, rate), data = noise.getChannelData(0);
            for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (0.4 + 0.6 * Math.exp(-(i / rate % 0.125) * 70));
            wheels = { source: audioContext.createBufferSource(), gain: audioContext.createGain(), speed: 0 };
            const filter = audioContext.createBiquadFilter();
            filter.type = 'bandpass'; filter.frequency.value = 620; filter.Q.value = 0.7;
            wheels.source.buffer = noise; wheels.source.loop = true; wheels.gain.gain.value = 0;
            wheels.source.connect(filter).connect(wheels.gain).connect(master);
            wheels.source.start();
        }
        if (speed ? Math.abs(speed - wheels.speed) < 4 : !wheels.speed) return;
        const now = audioContext.currentTime;
        wheels.speed = speed;
        wheels.gain.gain.setTargetAtTime(speed ? 0.28 + 0.42 * Math.min(1, speed / 300) : 0, now, 0.02);
        if (speed) wheels.source.playbackRate.setTargetAtTime(0.35 + speed / 340, now, 0.05);
    }

    function vibrate(pattern) {
        try {
            if (navigator.vibrate) navigator.vibrate(pattern);
        } catch (_) { /* vibration is optional */ }
    }

    // Efeitos que um jogo traz no próprio código (js/3d/ninja-sounds.js).
    const extras = {};

    function play(name, value) {
        try {
            if (extras[name]) {
                const ctx = ensureContext();
                if (ctx) extras[name]({ ctx, out: master, tone, vibrate }, value);
            } else if (name === 'coin') {
                tone(660, .09, 'sine', .28);
                tone(990, .13, 'sine', .22, .07);
            } else if (name === 'slice') {
                tone(520, .08, 'triangle', .2, 0, 880);
            } else if (name === 'jump') {
                tone(260, .16, 'square', .16, 0, 620);
            } else if (name === 'turbo') {
                tone(180, .3, 'sawtooth', .22, 0, 720);
                tone(360, .24, 'square', .1, .05, 980);
                whoosh();
            } else if (name === 'pepper') {
                tone(220, .5, 'sawtooth', .22, 0, 1250);
                tone(440, .4, 'square', .09, .08, 1700);
                whoosh();
            } else if (name === 'arrival') {
                // Na corrida 3D a vinheta já entrou no começo da freada (arriveMusic).
                // Sem ela (outro jogo, arquivo que não veio), fica o bipe de sempre.
                if (jingle?.name !== 'arrival' && !playJingle('arrival')) play('coin');
            } else if (name === 'damage') {
                tone(150, .16, 'sawtooth', .26, 0, 75);
                vibrate([28, 18, 36]);
            } else if (name === 'pop') { // a rabeta bate no piso e o skate sobe
                knock(.8, .05, 2200, 900);
                tone(150, .09, 'triangle', .3, 0, 320);
            } else if (name === 'flip') { // a prancha gira embaixo dos pés
                knock(.9, .06, 2400, 1200);
                knock(1.2, .32, 600, 2600, .04);
            } else if (name === 'land') {
                tone(130, .12, 'sine', .4, 0, 60);
                knock(.7, .06, 900, 400);
                knock(.45, .05, 1300, 700, .055);
            } else if (name === 'duck') {
                knock(1.2, .24, 1100, 350);
            } else if (name === 'kick') { // o pé empurra o chão
                knock(1.3, .16, 500, 1500);
            } else if (name === 'boost') { // segunda remada, e o vento entra
                knock(1.3, .16, 600, 1700);
                knock(1.5, .9, 500, 2600, .08);
            } else if (name === 'splash') { // rodas na poça
                knock(1.1, .34, 900, 2800);
            } else if (name === 'thunder') { // trovão ao longe
                knock(.9, 1.5, 260, 70);
                tone(62, 1.1, 'sine', .22, 0, 38);
            } else if (name === 'bail') {
                tone(170, .26, 'sawtooth', .26, 0, 55);
                knock(.9, .1, 1400, 300);
                knock(.6, .07, 1800, 700, .13);
                knock(.4, .06, 1500, 600, .24);
                vibrate([28, 18, 36]);
            } else if (name === 'gameover') {
                // Na corrida 3D a vinheta já entrou logo após a batida (crashMusic).
                if (jingle?.name !== 'gameover' && !playJingle('gameover')) {
                    tone(240, .24, 'sine', .3, 0, 120);
                    tone(120, .34, 'sine', .22, .2, 55);
                }
                vibrate([55, 25, 75]);
            }
        } catch (_) { /* audio is optional */ }
    }

    // ---- Música ----
    const buffers = {}, loading = new Set();
    let withMusic = false;  // a partida atual tem música
    let kit = KITS.runner;  // o som do jogo aberto
    let leaving = null;     // música que está saindo na troca de clima
    let wanted = null;      // nome da trilha que deveria estar tocando agora
    let race = null, jingle = null; // jingle: vinheta de chegada ou de fim de jogo

    // Baixa e decodifica em segundo plano. Se falhar, o jogo segue só com os efeitos e tenta de novo na próxima corrida.
    async function load(name) {
        if (buffers[name] || loading.has(name)) return;
        loading.add(name);
        try {
            const response = await fetch(`assets/audio/${name}.m4a`);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const bytes = await response.arrayBuffer();
            // Contexto só para decodificar: não depende do primeiro toque do jogador.
            const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
            buffers[name] = await new Offline(1, 1, 48000).decodeAudioData(bytes);
            if (name === wanted && race?.song !== name) race ? changeMusic(name) : startMusic(name);
        } catch (error) {
            console.warn('Música indisponível:', name, error);
        }
        loading.delete(name);
    }

    function voice(buffer) {
        const playing = { gain: audioContext.createGain() };
        playing.gain.connect(musicBus);
        connectSource(playing, buffer);
        return playing;
    }

    function connectSource(playing, buffer) {
        playing.source = audioContext.createBufferSource();
        playing.source.buffer = buffer;
        playing.swap = audioContext.createGain();
        playing.source.connect(playing.swap).connect(playing.gain);
    }

    function glide(param, value, seconds) {
        const now = audioContext.currentTime, from = param.value;
        param.cancelScheduledValues(now);
        param.setValueAtTime(from, now);
        param.linearRampToValueAtTime(value, now + seconds);
    }

    function fadeOut(playing, seconds) {
        glide(playing.gain.gain, 0, seconds);
        playing.source.stop(audioContext.currentTime + seconds + 0.05);
    }

    function cut(playing) {
        if (!playing) return;
        playing.gain.disconnect();
        playing.source.stop();
    }

    // Começa do zero: início da corrida e de cada etapa. from, em segundos da música, serve para ouvir a emenda (scripts/ouvir.html).
    function startMusic(song, from = 0) {
        wanted = song;
        if (!withMusic || !buffers[song] || !ensureContext()) return;
        cut(race);
        if (jingle) { fadeOut(jingle, 0.6); jingle = null; }
        race = voice(buffers[song]);
        race.song = song;
        playTrack(1, 0, from);
    }

    // O clima mudou no meio da partida: uma música sai enquanto a outra entra. Se a nova ainda não baixou, a atual segue até ela chegar.
    function changeMusic(song) {
        wanted = song;
        if (!withMusic || race?.song === song) return;
        if (!buffers[song]) { load(song); return; }
        if (!race) { startMusic(song); return; }
        cut(leaving);
        leaving = race;
        fadeOut(leaving, CHANGE_FADE);
        race = voice(buffers[song]);
        race.song = song;
        race.gain.gain.value = 0;
        glide(race.gain.gain, 1, CHANGE_FADE);
        playTrack(1, 0, 0);
    }

    // Toca a trilha (normal ou acelerada) a partir de um ponto, contado em segundos da música original.
    function playTrack(tempo, when, position) {
        const source = race.source, { loopStart, loopEnd } = SONGS[race.song];
        source.loop = true;
        source.loopStart = loopStart / tempo;
        source.loopEnd = loopEnd / tempo;
        source.start(when, position / tempo);
        Object.assign(race, { tempo, position, since: when || audioContext.currentTime });
    }

    // Troca entre a trilha normal e a acelerada no mesmo ponto da música, mantendo o tom.
    function musicTempo(tempo, delay) {
        if (!race || race.tempo === tempo) return;
        const buffer = buffers[tempo === 1 ? race.song : `${race.song}-turbo`], { loopStart, loopEnd } = SONGS[race.song];
        if (!buffer) return;
        const when = audioContext.currentTime + delay, old = race.source, oldSwap = race.swap;
        let position = race.position + (when - race.since) * race.tempo;
        if (position >= loopEnd) position = loopStart + (position - loopStart) % (loopEnd - loopStart);
        oldSwap.gain.setValueAtTime(1, when);
        oldSwap.gain.linearRampToValueAtTime(0, when + SWAP_SECONDS);
        old.stop(when + SWAP_SECONDS);
        connectSource(race, buffer);
        race.swap.gain.value = 0;
        race.swap.gain.setValueAtTime(0, when);
        race.swap.gain.linearRampToValueAtTime(1, when + SWAP_SECONDS);
        playTrack(tempo, when, position);
    }

    function stopMusic(seconds) {
        wanted = null;
        for (const playing of [race, leaving]) if (playing) fadeOut(playing, seconds);
        race = leaving = null;
    }

    function playJingle(name, delay = 0) {
        const buffer = buffers[kit.jingles[name]];
        if (!withMusic || !buffer || !ensureContext()) return false;
        cut(jingle);
        jingle = voice(buffer);
        jingle.name = name;
        jingle.source.start(audioContext.currentTime + delay);
        return true;
    }

    // Prepara (ou encerra) uma partida com música; qualquer som da partida anterior some aqui.
    // song é a trilha da primeira etapa.
    async function prepareMusic(active, song) {
        for (const playing of [race, jingle, leaving]) {
            if (!playing) continue;
            // Em pausa o relógio está parado e o som já está mudo: abaixar só vazaria na próxima partida.
            if (held) cut(playing);
            else fadeOut(playing, 0.2);
        }
        race = jingle = leaving = null;
        if (wheels) { wheels.gain.disconnect(); wheels.source.stop(); wheels = null; }
        wanted = null;
        withMusic = active;
        if (master) master.gain.value = active ? EFFECTS_OVER_MUSIC : EFFECTS_VOLUME;
        if (!active) return;
        // O que a primeira etapa precisa vem antes; o resto baixa aos poucos, para não atrasar o começo.
        const mine = kit = Object.values(KITS).find(k => k.songs.includes(song));
        await Promise.all([song, ...Object.values(mine.jingles)].map(load));
        if (!mine.turbo) return;
        await load(`${song}-turbo`);
        for (const other of mine.songs) if (other !== song && kit === mine) { await load(other); await load(`${other}-turbo`); }
    }

    // Pausa pelo relógio do contexto: música, turbo e chegada voltam exatamente do mesmo ponto.
    function pause() {
        held = true;
        if (audioContext) audioContext.suspend().catch(() => {});
    }

    function unlock() {
        held = false;
        return ensureContext();
    }

    function setMuted(value) {
        muted = value;
        if (output) output.gain.value = muted ? 0 : 1;
        try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (_) { /* vale só nesta visita */ }
    }

    return {
        play, addEffects: more => { Object.assign(extras, more); }, roll, unlock, pause, setMuted, isMuted: () => muted,
        prepareMusic, startMusic, changeMusic, stopMusic, songs: SONGS,
        // Sem a vinheta, a música some ao longo de toda a freada.
        arriveMusic: braking => {
            const delay = kit.finale ? Math.max(ARRIVAL_DELAY, braking + kit.finale) : ARRIVAL_DELAY;
            stopMusic(playJingle('arrival', delay) ? delay - ARRIVAL_DELAY + ARRIVAL_FADE : braking);
        },
        crashMusic: () => { const [fade, delay] = kit.crash; stopMusic(fade); playJingle('gameover', delay); },
        turboMusic: () => musicTempo(TURBO_TEMPO, WHOOSH_PEAK),
        endTurboMusic: delay => { whoosh(0.4); musicTempo(1, delay); },
        normalMusic: () => musicTempo(1, 0)
    };
})();
