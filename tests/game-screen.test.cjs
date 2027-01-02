const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const css=fs.readFileSync('css/style.css','utf8');
test('the game fills the phone screen after the browser bar hides, without a strip below it',()=>{
 assert.match(css,/#game-screen \{ height: 100dvh; \}/);
});
test('the back button stays above the opening card, which covers the whole game',()=>{
 const layer=rule=>Number([...css.matchAll(new RegExp(`^\\${rule} \\{[^}]*z-index: (\\d+)`,'gm'))].at(-1)[1]);
 assert.ok(layer('.game-hud')>layer('.tutorial-overlay'));
});
