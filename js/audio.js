// Tiny generated sound effects, keeping the games self-contained and fast to load,
// plus the recorded music of the 3D run (assets/audio).
window.ChefJohnAudio = (() => {
    const MUSIC_VOLUME = 0.35;
    // Música no turbo, em teste: 'compasso' acelera sem mudar o tom; 'tom' salta seco para um tom acima.
    // Para comparar de ouvido, abra o jogo com ?turbo=tom.
    const TURBO_STYLE = /[?&]turbo=tom\b/.test(window.location?.search) ? 'tom' : 'compasso';
    const TURBO_SEMITONES = 2;
    // corrida-turbo.m4a é a corrida.m4a acelerada por este fator. Para mudar o fator ou a música, gere de novo:
    // ffmpeg -i corrida.m4a -af "rubberband=tempo=1.15:transients=crisp:pitchq=quality" -c:a aac -b:a 128k -movflags +faststart corrida-turbo.m4a
    const TURBO_TEMPO = 1.15;
    const SWAP_SECONDS = 0.03;                        // cruzamento entre as duas versões, para não estalar
    const WHOOSH_PEAK = 0.14;                         // a troca da música acontece no auge do sopro
    const EFFECTS_VOLUME = 0.16, EFFECTS_OVER_MUSIC = 0.32; // com música tocando, os bipes sobem para continuar audíveis
    const LOOP_START = 2.887833, LOOP_END = 92.887833; // antes: abertura, tocada uma vez; depois: folga, nunca tocada
    const TRACKS = { race: 'assets/audio/corrida.m4a', arrival: 'assets/audio/chegada.m4a', gameover: 'assets/audio/fim-de-jogo.m4a', turbo: 'assets/audio/corrida-turbo.m4a' };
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

    function vibrate(pattern) {
        try {
            if (navigator.vibrate) navigator.vibrate(pattern);
        } catch (_) { /* vibration is optional */ }
    }

    function play(name) {
        try {
            if (name === 'coin') {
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
            } else if (name === 'arrival') {
                // Sem a música da chegada (outro jogo, arquivo que não veio), fica o bipe de sempre.
                if (!playJingle('arrival')) play('coin');
            } else if (name === 'damage') {
                tone(150, .16, 'sawtooth', .26, 0, 75);
                vibrate([28, 18, 36]);
            } else if (name === 'gameover') {
                if (!playJingle('gameover')) {
                    tone(240, .24, 'sine', .3, 0, 120);
                    tone(120, .34, 'sine', .22, .2, 55);
                }
                vibrate([55, 25, 75]);
            }
        } catch (_) { /* audio is optional */ }
    }

    // ---- Música da corrida ----
    const buffers = {}, loading = new Set();
    let withMusic = false;  // a partida atual tem música
    let wanted = false;     // a trilha deveria estar tocando agora
    let race = null, jingle = null; // jingle: vinheta de chegada ou de fim de jogo

    // Baixa e decodifica em segundo plano. Se falhar, o jogo segue só com os efeitos e tenta de novo na próxima corrida.
    async function load(name) {
        if (buffers[name] || loading.has(name)) return;
        loading.add(name);
        try {
            const response = await fetch(TRACKS[name]);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const bytes = await response.arrayBuffer();
            // Contexto só para decodificar: não depende do primeiro toque do jogador.
            const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
            buffers[name] = await new Offline(1, 1, 48000).decodeAudioData(bytes);
            if (name === 'race' && wanted && !race) startMusic();
        } catch (error) {
            console.warn('Música indisponível:', TRACKS[name], error);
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

    // Começa do zero: início da corrida e de cada etapa.
    function startMusic() {
        wanted = true;
        if (!withMusic || !buffers.race || !ensureContext()) return;
        cut(race);
        if (jingle) { fadeOut(jingle, 0.6); jingle = null; }
        race = voice(buffers.race);
        playTrack(1, 0, 0);
    }

    // Toca a trilha (normal ou acelerada) a partir de um ponto, contado em segundos da música original.
    function playTrack(tempo, when, position) {
        const source = race.source;
        source.loop = true;
        source.loopStart = LOOP_START / tempo;
        source.loopEnd = LOOP_END / tempo;
        source.start(when, position / tempo);
        Object.assign(race, { tempo, position, since: when || audioContext.currentTime });
    }

    // Troca entre a trilha normal e a acelerada no mesmo ponto da música, mantendo o tom.
    function musicTempo(tempo, delay) {
        const buffer = tempo === 1 ? buffers.race : buffers.turbo;
        if (!race || race.tempo === tempo || !buffer) return;
        const when = audioContext.currentTime + delay, old = race.source, oldSwap = race.swap;
        let position = race.position + (when - race.since) * race.tempo;
        if (position >= LOOP_END) position = LOOP_START + (position - LOOP_START) % (LOOP_END - LOOP_START);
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
        wanted = false;
        if (race) fadeOut(race, seconds);
        race = null;
    }

    function musicPitch(semitones, delay) {
        if (!race) return;
        const now = audioContext.currentTime, rate = race.source.playbackRate;
        rate.cancelScheduledValues(now);
        rate.setValueAtTime(2 ** (semitones / 12), now + delay);
    }

    function turboSound(on, delay) {
        if (TURBO_STYLE === 'tom') musicPitch(on ? TURBO_SEMITONES : 0, delay);
        else musicTempo(on ? TURBO_TEMPO : 1, delay);
    }

    function playJingle(name) {
        if (!withMusic || !buffers[name] || !ensureContext()) return false;
        cut(jingle);
        jingle = voice(buffers[name]);
        jingle.source.start();
        return true;
    }

    // Prepara (ou encerra) uma partida com música; qualquer som da partida anterior some aqui.
    function prepareMusic(active) {
        for (const playing of [race, jingle]) {
            if (!playing) continue;
            // Em pausa o relógio está parado e o som já está mudo: abaixar só vazaria na próxima partida.
            if (held) cut(playing);
            else fadeOut(playing, 0.2);
        }
        race = jingle = null;
        wanted = false;
        withMusic = active;
        if (master) master.gain.value = active ? EFFECTS_OVER_MUSIC : EFFECTS_VOLUME;
        if (!active) return;
        // A versão do turbo vem por último, para não atrasar o começo da música.
        const turbo = TURBO_STYLE === 'compasso' ? ['turbo'] : [];
        Promise.all(['race', 'arrival', 'gameover'].map(load)).then(() => turbo.forEach(load));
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
        play, unlock, pause, setMuted, isMuted: () => muted,
        prepareMusic, startMusic, stopMusic,
        turboMusic: () => turboSound(true, WHOOSH_PEAK),
        endTurboMusic: delay => { whoosh(0.4); turboSound(false, delay); },
        normalMusic: () => turboSound(false, 0)
    };
})();
