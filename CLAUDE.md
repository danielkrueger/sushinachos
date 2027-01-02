# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Três jogos arcade inspirados no restaurante de comida mexicana e japonesa **Sushinachos** (Pega Sushinachos, Corrida Sushinachos, Ninja Sushinachos) em JavaScript puro (Canvas 2D e, na corrida, Three.js), mais campanhas com brindes reais (cupons validados no caixa) e um backoffice em `/admin`. Sem build, sem módulos: os scripts do jogo são globais carregados por `index.html`. A única dependência de produção é `pg`, usada só pelo `server.js` (ranking, campanhas e cupons em PostgreSQL); `@electric-sql/pglite` é devDependency para testes e servidor de desenvolvimento sem Postgres local. Textos da interface em pt-BR.

## Comandos

```powershell
npm install
npm test                                       # tudo: server.test.js + tests/*.test.{js,cjs} (jogos, admin UI, unidade e integração com PGlite)
node --test tests/games.test.cjs               # só os jogos
node --test server.test.js                     # só o servidor/ranking (mocka o pool do pg)
node --test --test-name-pattern "runner turbo" tests/games.test.cjs   # um teste
Get-ChildItem js/*.js,server.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { throw "Falha de sintaxe" } }
node scripts/dev-server.js                     # http://localhost:3000 e /admin com PGlite em memória, usuários dev e 4 campanhas de demonstração
node server.js                                 # http://localhost:3000 — sem PG* o ranking fica indisponível, o resto do site funciona normalmente
python -m http.server 8765 --bind 127.0.0.1    # alternativa 100% estática (sem ranking/API), abrir http://127.0.0.1:8765
```

Rode os testes a partir da raiz do repositório: eles leem `js/pizza-*.js` por caminho relativo.

## Arquitetura

- `js/main.js` — telas, tutorial, loop `requestAnimationFrame`, pausa (Escape e troca de aba), saldo de SN Coin e recordes em `localStorage` (`sushinachosTotalPoints`, `sushinachosBestScores`; com fallback para legados). Guarda o nome do jogador (`sushinachosPlayerName`) e controla a faixa de campanhas, o cadastro, o envio da partida no game over, "Meus brindes", e tela de ranking.
- `js/home.js` e `css/home.css` — página inicial: a rolagem move as camadas e faz o mascote correr até o restaurante (só enfeite, não mexe no saldo). As imagens de `assets/home/` são capturas do cenário de `js/3d`: se o mascote ou a orla mudarem lá, precisam ser refeitas.
- `js/campaigns.js` — cliente de `/api/campaigns`, `/api/players`, `/api/players/me` e `/api/plays`.
- `js/ranking.js` — cliente HTTP fino para `/api/session` e `/api/ranking`.
- `js/pizza-catcher.js` — jogo em Canvas; `js/pizza-runner.js` tem só as regras da corrida (`RunnerRules`).
- `js/pizza-ninja.js` — regras do Sushi Ninja (`NinjaRules`) e o desenho 2D (`PizzaNinjaGame`), que só aparece quando o 3D não abre ou cai no meio. Regra muda só em `NinjaRules`: o desenho, 2D ou 3D, reage pelos ganchos `on*`. `tests/fixtures/ninja-partidas.json` guarda partidas inteiras e acusa qualquer mudança de resultado.
- `js/3d/` — a corrida em 3D (módulos ES, Three.js em `vendor/`); `boot.js` só carrega o resto quando a corrida é aberta. Sem WebGL2 a corrida não abre.
- `js/3d/ninja*.js` e `css/ninja-3d.css` — o Sushi Ninja em 3D, aberto pelo menu ou direto em `/?ninja=3d`. As comidas ficam num plano preso à câmera (`fitPlane`), em que um px das regras é um px da tela: não as ponha no mundo do jardim, senão o corte desalinha do dedo. `boot.js` mantém um só cenário montado por vez, o da corrida ou o do Ninja.
- `js/art.js` — desenhos Canvas compartilhados (chef, comidas, moedas SN, cozinha/balcão).
- `js/audio.js` — efeitos sintetizados e música dos jogos 3D (`assets/audio/`; os do Ninja estão em `js/3d/ninja-sounds.js`, e a música dele não tem versão acelerada) via Web Audio API; `js/main.js` conduz a música observando o estado da partida.
- `js/covers.js` — capas do menu: a da Festa é desenhada no Canvas; a da Entrega e a do Ninja são capturas do 3D (`assets/*-3d-cover.jpg`), assim como as imagens de abertura (`assets/*-3d-open-*.jpg`) e as figuras do tutorial do Ninja (`assets/ninja-3d-guide.webp`). Mudou o visual, refaça-as.
- `js/3d/` — desenho 3D da Corrida, aberto pelo menu quando há WebGL2/importmap; sem isso, ou se o WebGL cair no meio, `main.js` segue com `PizzaRunnerGame` (2D). `/?3d=1` abre direto na corrida e `/?3d=0` força o 2D. Módulos ES nativos, com Three.js de versão fixa em `js/3d/vendor/`; não chama a API (pontuação, ranking e campanhas ficam em `main.js`, iguais nas duas versões). As regras (classe `RunnerRules` em `js/pizza-runner.js`) são as mesmas do jogo 2D: mude lá, nunca no desenho. A curvatura da pista é só visual (shader em `atmosphere.js`): regra e colisão ficam no mundo plano.
- `server.js` — servidor Node único (só `pg` como dependência): serve estáticos (`index.html`, `css/`, `js/`, `assets/`) e expõe as APIs de ranking, campanhas e admin (`/admin` serve `admin.html`).
- `lib/runner-replay.js` — o servidor refaz cada corrida com o próprio `js/pizza-runner.js`, a partir da semente da sessão e das ações do jogador. Por isso as regras não podem usar `Math.random`, relógio nem funções como `Math.sin` (use `this.random()`), toda ação do jogador passa por `act()`, e mudança que altere o resultado de uma corrida exige subir `RunnerRules.VERSION` (um teste cobra). As regras andam em passos fixos (`advance`); o 3D desenha entre dois passos (`drawn`).

## Umami

Site "Sushinachos" em `https://apps-umami.jj82ur.easypanel.host`. O `data-domains` do script em `index.html` limita o envio aos endereços publicados: domínio novo precisa entrar lá, senão nada é registrado. `track()` em `js/main.js` é a única porta de entrada e nunca trava o jogo. Não envie nome, telefone nem cupom do jogador. `game_over` e `game_quit` da corrida e do Ninja levam também `detail_start`, `detail_end`, `detail_changes` e `fps` (nível gráfico e quadros por segundo, de `js/3d/pace.js`); no Ninja, `2d` indica partida que abriu ou terminou sem o 3D.

## Arte e Identidade

- `assets/logo-sushinachos.png`: logo oficial em formato badge circular com temática nipo-mexicana.
- `assets/sushinachos-mascot.png`: mascote 3D em pose de corrida com sushi e nacho.
- `assets/sushinachos-chef.png`: retrato do chef mascot para cards de desafio.
- Em `js/art.js`: arte processual no Canvas renderizando moedas SN Coin, comidas temáticas e cenários.

## Commits

Conventional commits curtos em inglês (`feat:`, `fix:`, `chore:`).
