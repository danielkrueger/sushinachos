// Porta de entrada dos jogos 3D: diz se o aparelho consegue abrir e só baixa o Three.js quando alguém abre um deles.
window.SushinachosRun3D = (() => {
    // Sempre automático; ?graficos=alta, media ou baixa fixa um nível, para testar.
    const asked = new URLSearchParams(location.search).get('graficos'), quality = ['alta', 'media', 'baixa'].includes(asked) ? asked : 'auto';
    const STAGES = { runner: () => import('./game.js'), skate: () => import('./skate.js'), ninja: () => import('./ninja.js') };
    let able = null, loading = null, current = null;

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
        // Cenário pronto para jogar, ou null quando não deu: quem chama avisa o jogador e pode tentar de novo.
        // Só um cenário fica montado por vez: pedir o do outro jogo desfaz o que estava.
        load(host, onLost, game = 'runner') {
            if (current !== game) { loading?.then(stage => stage?.dispose()); loading = null; current = game; }
            if (!loading) {
                const attempt = STAGES[game]().then(module => module.createStage({
                    host, quality,
                    onLost: () => { if (current === game) loading = null; onLost(); }
                }));
                loading = attempt.catch(error => { console.error('Cenário 3D indisponível:', error); if (current === game) loading = null; return null; });
            }
            // Rede lenta não prende ninguém na espera: o cenário que chegar depois serve para a próxima tentativa.
            return Promise.race([loading, new Promise(resolve => setTimeout(resolve, 25000, null))]);
        }
    };
})();
