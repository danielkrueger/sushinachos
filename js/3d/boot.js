// Porta de entrada da corrida 3D: diz se o aparelho consegue abrir e só baixa o Three.js quando alguém abre a corrida.
window.SushinachosRun3D = (() => {
    // Sempre automático; ?graficos=alta, media ou baixa fixa um nível, para testar.
    const asked = new URLSearchParams(location.search).get('graficos'), quality = ['alta', 'media', 'baixa'].includes(asked) ? asked : 'auto';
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
        // Cenário pronto para jogar, ou null quando não deu: quem chama avisa o jogador e pode tentar de novo.
        load(host, onLost) {
            if (!loading) {
                const attempt = import('./game.js?v=20270101-gestos').then(game => game.createStage({
                    host, quality,
                    onLost: () => { loading = null; onLost(); }
                }));
                loading = attempt.catch(error => { console.error('Corrida 3D indisponível:', error); loading = null; return null; });
            }
            // Rede lenta não prende ninguém na espera: o cenário que chegar depois serve para a próxima tentativa.
            return Promise.race([loading, new Promise(resolve => setTimeout(resolve, 25000, null))]);
        }
    };
})();
