// Cover art is rendered using the same artwork as the playable games.
document.querySelectorAll('[data-cover]').forEach(canvas => {
    const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    if(canvas.dataset.cover==='runner') {
        const game=new PizzaRunnerGame(canvas,w,h,()=>{});game.cover=true;
        game.distance=28;
        game.objects=[{lane:0,z:10,kind:'cactus'},{lane:2,z:22,kind:'barrier'},...Array.from({length:6},(_,i)=>({lane:1,z:8+i*5,kind:'coin'}))];
        game.render();
        // Quem vai abrir a corrida em 3D vê uma captura dela; sem a imagem, fica a capa 2D.
        if(window.SushinachosRun3D?.wanted()) {
            const shot=new Image();shot.onload=()=>ctx.drawImage(shot,0,0,w,h);shot.src='assets/runner-3d-cover.jpg';
            // Já deixa guardada a imagem que abre a corrida enquanto o cenário é montado (css/3d.css).
            new Image().src=`assets/runner-3d-open-${innerWidth/innerHeight>.8?'wide':'tall'}.jpg`;
        }
    } else {
        const isNinja = canvas.dataset.cover==='ninja';
        JohnArt.kitchen(ctx,w,h,isNinja,0,false);
        if(canvas.dataset.cover==='catcher') JohnArt.john(ctx,w*.48,h*.95,1.7);
        const foodList = isNinja
            ? ['sushi','temaki','sashimi','sushi','special']
            : ['burrito','tortilha','taco','guacamole','special'];
        for(let i=0;i<5;i++)JohnArt.food(ctx,foodList[i],85+i*116,130+(i%2)*55,68,i*.6);
    }
});
