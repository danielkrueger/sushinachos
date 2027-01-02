// Cover art is rendered using the same artwork as the playable games.
document.querySelectorAll('[data-cover]').forEach(canvas => {
    const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    if(canvas.dataset.cover==='skate') {
        const shot=new Image();shot.onload=()=>ctx.drawImage(shot,0,0,w,h);shot.src='assets/skate-3d-cover.jpg';
    } else if(canvas.dataset.cover==='runner') {
        // A capa é uma captura da própria corrida 3D.
        const shot=new Image();shot.onload=()=>ctx.drawImage(shot,0,0,w,h);shot.src='assets/runner-3d-cover.jpg';
        // Já deixa guardada a imagem que abre a corrida enquanto o cenário é montado (css/3d.css).
        new Image().src=`assets/runner-3d-open-${innerWidth/innerHeight>.8?'wide':'tall'}.jpg`;
    } else if(canvas.dataset.cover==='ninja') {
        // Captura do jardim do Sushi Ninja 3D.
        const shot=new Image();shot.onload=()=>ctx.drawImage(shot,0,0,w,h);shot.src='assets/ninja-3d-cover.jpg';
        // E a imagem que abre o jogo enquanto o jardim é montado (css/ninja-3d.css).
        const shape=innerWidth/innerHeight;new Image().src=`assets/ninja-3d-open-${shape>1.5?'wide':shape>.8?'mid':'tall'}.jpg`;
    } else {
        JohnArt.kitchen(ctx,w,h,false,0,false);
        JohnArt.john(ctx,w*.48,h*.95,1.7);
        const foodList = ['burrito','tortilha','taco','guacamole','special'];
        for(let i=0;i<5;i++)JohnArt.food(ctx,foodList[i],85+i*116,130+(i%2)*55,68,i*.6);
    }
});
