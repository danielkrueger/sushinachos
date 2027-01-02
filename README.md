# Sushinachos Play 🍣🌮

Quatro jogos arcade para o restaurante de comida mexicana e japonesa **Sushinachos**, desenvolvidos em JavaScript puro, Canvas 2D e Three.js, sem etapa de build.

## Executar

```powershell
python -m http.server 8765 --bind 127.0.0.1
```

Abra http://127.0.0.1:8765. O servidor deve continuar aberto durante os testes.

## Controles

- **Corrida Sushinachos**: setas ou WASD; espaço pula. No celular, deslize nas quatro direções ou use os botões na tela. Vans exigem desvio, barreiras permitem salto e toldos permitem deslize. Cada moeda rende 5 SN Coin; cada 10 metros rende 1 adicional. É em 3D e precisa de WebGL2; sem ele, a tela avisa e os outros jogos seguem funcionando. A qualidade dos gráficos se ajusta sozinha; `?graficos=alta`, `media` ou `baixa` no endereço fixa um nível. No primeiro obstáculo de cada tipo, um gesto animado (mãozinha no toque, tecla no computador) mostra o que fazer. Em cada etapa há uma pimenta vermelha: por 4 segundos o mascote corre mais que no turbo, sem ganhar pontos por isso.
- **Nacho no Skate**: o mascote anda sozinho pelo calçadão. Toque, clique, espaço, ↑ ou W salta, e de novo no ar dá o salto duplo; deslizar para baixo, ↓ ou S abaixa; o botão ⚡, Shift ou T dá um turbo. São 3.000 m em quatro fases (fim de tarde, pôr do sol, noite e chuva com raios), cada uma com perigos novos, até a fachada do Sushinachos. 5 SN Coin a cada 10 metros e 10 por moeda. Só em tela deitada: com o celular em pé, tudo pausa. Precisa de WebGL2.
- **Festa Mexicana** (fora do menu por enquanto): arraste ou use esquerda/direita. Capture sushis, nachos crocantes e ingredientes; evite itens queimados e pratos vazios. Três vidas.
- **Ninja Sushinachos**: arraste com o mouse pressionado ou com o dedo para fatiar sushis e nachos voadores. Combos até 4×. Prato ou copo encerra a partida; comida boa perdida custa uma vida.
- Escape pausa/retoma. Trocar de aba pausa automaticamente.
- O botão de alto-falante liga/desliga música e efeitos; a escolha fica salva no navegador.
- Teste dos climas da corrida 3D: `/?clima=1` a `/?clima=4` abre direto em fim de tarde, pôr do sol, noite ou chuva. `/?chegada=1` a `/?chegada=4` começa a 120 m do fim dessas mesmas fases (1 e 3: casa da família; 2 e 4: restaurante). Só funciona em endereço local e não vale pontos.
- Teste do skate: `/?skate=1` abre direto no jogo e `/?skate=rapido` já na velocidade máxima; junte `&clima=1` a `&clima=4` para começar em uma fase ou `&chegada=1` para começar a 120 m do restaurante. Também só em endereço local e sem valer pontos.

## Verificar

```powershell
npm test                                       # todos os testes (jogos, backend, campanhas, UI)
node --test tests/games.test.cjs               # apenas os jogos
Get-ChildItem js/*.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { throw "Falha de sintaxe" } }
```

Os testes cobrem coleta persistente, colisão atravessada entre quadros, salto/deslize, faixas livres, gestos, encerramento único, cancelamento de partidas destruídas, saldo não negativo e cortes.

A Entrega, o Nacho no Skate e o Sushi Ninja são em 3D (Three.js guardado em `js/3d/vendor`, requer WebGL2). Sem WebGL2 a Entrega e o skate não abrem, e o Ninja continua em Canvas 2D. A Festa Mexicana usa arte Canvas e não requer WebGL.

O saldo de SN Coin e os recordes permanecem no localStorage. Brindes são reais: campanhas (desafio do Chef, horário turbinado, meta coletiva) emitem cupons no servidor, validados pelo caixa no backoffice.

## Campanhas e backoffice

```powershell
npm install
node scripts/dev-server.js
```

Abre http://localhost:3000 (site) e http://localhost:3000/admin (backoffice) com Postgres em memória (PGlite), 4 campanhas de demonstração e os usuários `admin@sushinachos.local` e `caixa@sushinachos.local` (senha `sushinachos-dev-123`, ou `SUSHINACHOS_DEV_PASSWORD`). `npm test` roda todos os testes. Plano e contrato da API em `docs/campanhas/PLANO.md`.

## Identidade e Arte

- **Logo**: `assets/logo-sushinachos.png` — emblema circular estilizado com sushi roll, nacho crocante com guacamole, hashi decorado e tipografia temática.
- **Mascote**: `assets/sushinachos-mascot.png` — mascote fusion carismático em renderização 3D para jogos mobile, combinando vestimentas de chef com elementos nipo-mexicanos, correndo com sushi e nacho.
- **Avatar do Chef**: `assets/sushinachos-chef.png` — retrato do chef para o card de desafio e perfil.
- A versão animada procedural é desenhada em `js/art.js`.
