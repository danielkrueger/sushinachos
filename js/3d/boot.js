// Porta de entrada da corrida 3D: diz se o aparelho consegue abrir e só baixa o Three.js quando alguém abre a corrida.
window.SushinachosRun3D = (() => {
    const CHOICE = 'sushinachosRunnerGraphics';
    const read = key => { try { return localStorage.getItem(key); } catch (e) { return null; } };
    const write = (key, value) => { try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value); } catch (e) { /* sem armazenamento, vale só nesta visita */ } };
    let current = ['alta', 'media', 'baixa'].includes(read(CHOICE)) ? read(CHOICE) : 'auto';
    let able = null, loading = null;

    function supported() {
        if (able === null) {
            try {
                const gl = HTMLScriptElement.supports('importmap') && document.createElement('canvas').getContext('webgl2');
                able = !!gl; if (gl) gl.getExtension('WEBGL_lose_context')?.loseContext();
            } catch (e) { able = false; }
        }
        return able;
    }
    return {
        supported,
        choice: () => current,
        choose(value) { current = value; write(CHOICE, value === 'auto' ? null : value); },
        // Cenário pronto para jogar, ou null quando não deu: quem chama avisa o jogador e pode tentar de novo.
        load(host, onLost) {
            if (!loading) {
                const attempt = import('./game.js').then(game => game.createStage({
                    host, quality: current,
                    onLost: () => { loading = null; onLost(); }
                }));
                loading = attempt.catch(error => { console.error('Corrida 3D indisponível:', error); loading = null; return null; });
            }
            // Rede lenta não prende ninguém na espera: o cenário que chegar depois serve para a próxima tentativa.
            return Promise.race([loading, new Promise(resolve => setTimeout(resolve, 25000, null))]);
        },
        unload(stage) { loading = null; stage?.dispose(); }
    };
})();
