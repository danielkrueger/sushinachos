// Porta de entrada da corrida 3D: decide entre 3D e 2D e só baixa o Three.js quando alguém abre a corrida.
window.SushinachosRun3D = (() => {
    const CHOICE = 'sushinachosRunnerGraphics', SLOW = 'sushinachosRunnerSlow';
    const read = key => { try { return localStorage.getItem(key); } catch (e) { return null; } };
    const write = (key, value) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch (e) { /* sem armazenamento, vale só nesta visita */ } };
    const off = new URLSearchParams(location.search).get('3d') === '0';
    let current = ['alta', 'media', 'baixa', '2d'].includes(read(CHOICE)) ? read(CHOICE) : 'auto';
    let able = null, broken = false, loading = null;

    function supported() {
        if (off || broken) return false;
        if (able === null) {
            try {
                // failIfMajorPerformanceCaveat recusa WebGL por software: nesses aparelhos o 2D anda melhor.
                const gl = HTMLScriptElement.supports('importmap') && document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
                able = !!gl; if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext();
            } catch (e) { able = false; }
        }
        return able;
    }
    return {
        supported,
        choice: () => current === 'auto' && read(SLOW) ? '2d' : current,
        choose(value) { current = value; write(CHOICE, value === 'auto' ? null : value); write(SLOW, null); },
        wanted() { return this.choice() !== '2d' && supported(); },
        // Cenário pronto para jogar, ou null quando não deu: quem chama segue com a corrida 2D.
        load(host, onLost) {
            if (!loading) {
                const attempt = import('./game.js').then(game => game.createStage({
                    host, quality: current, onSlow: () => write(SLOW, '1'),
                    onLost: () => { loading = null; onLost(); }
                }));
                loading = attempt.catch(error => { console.error('Corrida 3D indisponível, seguindo em 2D:', error); broken = true; loading = null; return null; });
            }
            // Rede lenta não prende ninguém na espera: o cenário que chegar depois serve para a próxima corrida.
            return Promise.race([loading, new Promise(resolve => setTimeout(resolve, 25000, null))]);
        },
        unload(stage) { loading = null; stage?.dispose(); }
    };
})();
