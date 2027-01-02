const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8'),home=fs.readFileSync('js/home.js','utf8'),css=fs.readFileSync('css/home.css','utf8');
function client(stored,response){
 const store={...stored},scope={window:{},Date,JSON,localStorage:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=v;},removeItem:k=>{delete store[k];}},fetch:async()=>response};
 vm.runInNewContext(fs.readFileSync('js/campaigns.js','utf8'),scope);return scope.window.ChefJohnCampaigns;
}
test('the promotions strip is on the page before any script runs, with waiting cards in place',()=>{
 const strip=html.match(/<section id="campaigns-strip"[\s\S]*?<\/section>/)[0];
 assert.doesNotMatch(strip,/hidden"/);assert.equal(strip.match(/campaign-wait/g).length,4);
});
test('the last promotions are remembered for the next visit, without the ones that already ended',async()=>{
 const soon=new Date(Date.now()+1e6).toISOString(),past=new Date(Date.now()-1e6).toISOString();
 const c=client({},{ok:true,json:async()=>({now:'x',campaigns:[{id:1,endsAt:soon},{id:2,endsAt:past}]})});
 assert.equal(c.cachedList(),null);await c.list();assert.deepEqual(c.cachedList().campaigns.map(x=>x.id),[1]);
 assert.equal(client({sushinachosCampaigns:'{broken'},{ok:false}).cachedList(),null);
});
test('a failed request does not erase the remembered promotions',async()=>{
 const c=client({sushinachosCampaigns:JSON.stringify({campaigns:[{id:7,endsAt:new Date(Date.now()+1e6).toISOString()}]})},{ok:false});
 assert.equal(await c.list(),null);assert.equal(c.cachedList().campaigns.length,1);
});
test('every picture of the home page exists, and the scroll run never touches the coin balance',()=>{
 const used=[...html.matchAll(/assets\/home\/[\w-]+\.webp/g),...css.matchAll(/assets\/home\/[\w-]+\.webp/g)].map(m=>m[0]);
 for(const [,name] of home.matchAll(/\['(\w+)', -?\d/g))used.push(`assets/home/${name}.webp`);
 assert.ok(used.length>=10);for(const f of used)assert.ok(fs.existsSync(f),f);
 assert.doesNotMatch(home,/localStorage|totalPoints|fetch\(/);
});
test('games come before the promotions, and every clickable card shows a button with words',()=>{
 assert.ok(html.indexOf('id="games-title"')<html.indexOf('id="campaigns-strip"'));
 const shown=html.replace(/<!--[\s\S]*?-->/g,'');
 assert.deepEqual([...shown.matchAll(/<button class="game-btn[^"]*" data-game="(\w+)"/g)].map(m=>m[1]),['runner','skate','ninja']);
 assert.deepEqual([...shown.matchAll(/data-ranking-game="(\w+)"/g)].map(m=>m[1]),['runner','skate','ninja']);
 assert.equal(shown.match(/<span class="game-play">Jogar<\/span>/g).length,3);
 assert.match(fs.readFileSync('js/main.js','utf8'),/'Ver regras'/);
});
test('the statistics script is on the page and only sends from the published addresses',()=>{
 const tag=html.match(/<script[^>]*data-website-id[^>]*>/)[0];
 assert.match(tag,/defer/);assert.match(tag,/data-website-id="[0-9a-f-]{36}"/);
 const domains=tag.match(/data-domains="([^"]+)"/)[1].split(',');
 assert.ok(domains.includes('sushinachos.botweb.click'));assert.ok(!domains.some(d=>/localhost|127\.|192\./.test(d)));
});

test('the restaurant gets an empty lot instead of covering the houses behind it', () => {
    const css = fs.readFileSync('css/home.css', 'utf8'), js = fs.readFileSync('js/home.js', 'utf8');
    // A imagem da rua tem dez casas e largura de 5,376 alturas: o vão mede quatro casas, como o restaurante.
    assert.match(css, /\.layer-houses\.lot \{ mask: [^}]*var\(--houses\) \* 2\.1504/);
    assert.match(js, /wide = tileHouses \* 0\.4/);
    assert.match(js, /classList\.toggle\('lot', near\)/);
});

test('the cover of the big game cards keeps to its own row in Safari', () => {
    const rule = css.match(/\.game-btn\.big \.game-cover \{ grid-area[^}]*\}/)[0];
    assert.match(rule, /align-self: stretch; height: auto;/);
});
