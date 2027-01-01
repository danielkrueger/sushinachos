// Porta de entrada da corrida 3D: só age em /?3d=1. Sem suporte, o site 2D segue normalmente.
(() => {
    if (new URLSearchParams(location.search).get('3d') !== '1') return;
    const supported = (() => {
        try {
            return HTMLScriptElement.supports('importmap') && !!document.createElement('canvas').getContext('webgl2');
        } catch (e) { return false; }
    })();
    if (!supported) return;
    const root = document.documentElement;
    root.classList.add('mode-3d');
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'css/3d.css';
    document.head.appendChild(css);
    document.addEventListener('DOMContentLoaded', () => {
        import('./showcase.js').then(m => m.start()).catch(error => {
            console.error('Corrida 3D indisponível, voltando ao site 2D:', error);
            document.getElementById('run3d')?.remove();
            root.classList.remove('mode-3d');
        });
    });
})();
