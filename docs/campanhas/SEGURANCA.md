# Segurança — Campanhas, brindes e backoffice

Notas de segurança do backend implementado pelo Agente A (`server.js`, `lib/**`,
`migrations/002_campaigns.*`). Complementa o que já valia para o ranking (ver `CLAUDE.md`).

## Identidade do jogador por telefone

O cadastro (`POST /api/players`) identifica o jogador por nome + WhatsApp, sem confirmar que o número
é de quem digitou. Saber o número de alguém, porém, não abre o cadastro dessa pessoa:

- **Número já cadastrado** responde `409` com `code: 'registered'`, sem nome, sem token e sem alterar nada.
- **Recuperação no caixa:** em "Validar cupom", o operador (`admin` ou `caixa`) confere o número no
  WhatsApp do cliente e gera um código (`POST /api/admin/recovery`). O cliente digita o código no
  cadastro do jogo (`POST /api/players/recover`).
- **Código:** 6 dígitos, uso único, 10 minutos, 5 tentativas; gerar outro anula o anterior. O banco
  guarda só o HMAC.
- **Acessos antigos:** usar o código aumenta `players.access_version`, e os tokens anteriores daquele
  cadastro deixam de valer. Isso também tira quem tenha entrado antes desta regra.

O que continua possível: cadastrar primeiro o número de outra pessoa (o dono recupera no caixa); saber
se um número tem cadastro, pela resposta `409`; e enganar o operador, que é quem confere o número. Na
baixa do cupom, o caixa continua vendo nome e telefone mascarado do dono.

## Autenticação e sessão

- **Sessão de jogo** (`POST /api/session` → usada por `/api/ranking` e `/api/plays`):
  token HMAC-SHA256 de uso único, ligado ao IP, ao jogo e ao cadastro que a abriram, com TTL de
  3h. Sem cadastro, a sessão fica livre para quem se cadastrar depois de jogar. Reservada antes do
  primeiro `await` (estado `open → pending → used`), então envios simultâneos gravam uma partida
  só; em erro ou recusa, volta para `open` para permitir nova tentativa com a mesma sessão.
- **Token do jogador** (`X-Player-Token`): HMAC-SHA256 sobre `{pid, iat, v:1, access}`, validade de
  400 dias. Toda rota que o usa confere no banco `deleted_at IS NULL` e `access_version`, então a
  exclusão LGPD e a recuperação no caixa invalidam o token na hora.
- **Cookie do admin** (`cj_admin`): HMAC-SHA256 sobre `{uid, role, exp}`, validade de 12h,
  `HttpOnly; SameSite=Strict; Path=/`, e `Secure` quando a conexão chega por HTTPS (direto
  ou via `X-Forwarded-Proto` do proxy). O papel (`admin`/`caixa`) é sempre revalidado contra
  o banco a cada requisição (`disabled_at IS NULL`), então desativar um usuário o desloga na
  próxima chamada, não só no próximo login.
- Todas as comparações de assinatura usam `crypto.timingSafeEqual`. Nenhuma sessão, token ou
  cookie é aceito com tamanho fora do esperado antes da comparação (evita amplificação).

## Pontuação das partidas

**Entrega e Nacho no Skate: o servidor refaz a partida.** O texto fala da corrida; o skate segue as mesmas
regras, com `js/skate-rules.js`, `SkateRules.VERSION` e as ações saltar, abaixar e turbo. `POST /api/session` sorteia a semente da pista, e o navegador
envia só a versão das regras, a quantidade de passos e as ações (faixa, pulo, abaixar, turbo, próxima
etapa) com o passo de cada uma. `lib/runner-replay.js` repete a corrida com o mesmo
`js/pizza-runner.js` e calcula pontos, entregas e duração; valores enviados pelo navegador são
ignorados.

- **Tempo:** a corrida não pode ter mais tempo simulado que o tempo desde a abertura da sessão (2 s de
  folga). O jogo só começa com a semente em mãos; sem resposta em 4 s, começa sem poder ser registrado.
- **Versão:** `RunnerRules.VERSION` diferente da do servidor responde `409` com `code: 'reload'`, na
  abertura da sessão (antes de jogar) ou, em abas antigas, no envio.
- **Limites:** envio de até 256 KB, 3 h de corrida, 30 ações por segundo mais 60, e 10 s de
  processamento, em fatias de 8 ms para não parar o servidor. Uma corrida de 3 h leva cerca de 0,4 s.
- **`POST /api/ranking`** não aceita a corrida nem o skate, porque só recebe a palavra do navegador.

**Pega e Ninja:** o navegador ainda calcula os pontos. O servidor recusa o que passa do teto por segundo
(`SCORE_LIMITS`), pelo menor entre a duração informada e o tempo da sessão. O navegador espera o que
faltar antes de enviar, então rede lenta não causa recusa.

**Em todos os jogos:**

- **Partidas sobrepostas:** cada partida ocupa `duration` segundos do cadastro
  (`players.played_until`), com 5 s de folga que não se acumulam. Partidas que não cabem no tempo
  real respondem `409`. A trava é `FOR NO KEY UPDATE`: com `FOR UPDATE`, campanhas coletivas
  geram impasse no PostgreSQL (o PGlite dos testes não mostra isso).
- **Campanhas por número de partidas:** só contam partidas com 15 s ou mais e algum ponto.

O que continua possível: inventar pontos abaixo do teto no Pega e no Ninja; e, na corrida e no skate, um programa
que jogue de verdade (calcule boas ações para a semente e espere o tempo real passar).

## Senhas

- `scrypt` com N=16384, r=8, p=1, salt de 16 bytes aleatórios, hash de 64 bytes, formato
  `scrypt$N$r$p$saltB64$hashB64` guardado em `password_hash`. Senha mínima de 10 caracteres,
  validada tanto em `POST /api/admin/users` quanto em `scripts/create-admin.js`.
- `POST /api/admin/login` compara com um hash "de mentira" (`LOGIN_DUMMY_HASH`, gerado uma
  vez no boot) quando o e-mail não existe, para que o tempo de resposta não distinga
  "e-mail não existe" de "senha errada". A mensagem de erro é sempre genérica: "e-mail ou
  senha inválidos".
- Bootstrap do primeiro admin (`CHEFJOHN_BOOTSTRAP_ADMIN_EMAIL`/`_PASSWORD`) só roda se não
  existir nenhum admin ainda e a senha atender ao mínimo; o e-mail criado é logado, a senha
  nunca.

## CSRF e validação de entrada

- Toda rota de mutação (`POST`/`PUT`/`DELETE`) exige `sameOrigin` (o header `Origin`, quando
  presente, precisa bater com o `Host`) e, quando há corpo, `Content-Type: application/json`
  — um formulário HTML simples não consegue montar essa combinação, o que bloqueia CSRF
  clássico via `<form>`.
- Corpo limitado a 4 KB nas rotas públicas (256 KB em `/api/plays`, pelas ações da corrida) e 32 KB nas rotas admin (`MAX_BODY`/`ADMIN_MAX_BODY`).
- Toda query SQL é parametrizada (`$1, $2, …`); nenhuma interpolação de valor de usuário em
  texto SQL.
- `lib/campaign-input.js` valida cada campo de campanha (tipo, faixa, enum) tanto na criação
  quanto na edição (o `PUT` mescla o corpo sobre a campanha existente e revalida tudo, então
  não há caminho de "campo antigo inválido sobrevive a uma edição parcial").

## Rate limiting (em memória, por processo)

| Rota | Limite |
|---|---|
| `POST /api/session` | 10/min por IP |
| `POST /api/ranking` | 5/min por IP |
| `GET /api/ranking`, `GET /api/campaigns` | 60/min por IP |
| `POST /api/players` | 5/min por IP |
| `POST /api/players/recover` | 10/min por IP, e 5 tentativas por código |
| `POST /api/plays` | 6/min por IP |
| `POST /api/admin/login` | 5/min por IP **e** 5/min por e-mail |

Os limites são mapas em memória do processo Node (não sobrevivem a um restart nem são
compartilhados entre réplicas). Isso é aceitável para o volume de uma pizzaria local; se o
serviço rodar com múltiplas réplicas atrás do proxy, o limite efetivo multiplica pelo número
de réplicas — não é um controle de last-resort contra abuso distribuído, só contra scripts
simples de um único IP.

## LGPD

- `DELETE /api/players/me` (o próprio jogador, via token) e `DELETE /api/admin/players/:id`
  (admin) fazem a mesma coisa: `name='REMOVIDO'`, `phone=NULL`, `deleted_at=now()`. Os
  registros de `plays`, `campaign_entries` e `coupons` **permanecem**, ligados ao `player_id`
  antigo, para não quebrar a integridade referencial nem os números do dashboard — mas não
  carregam mais nome nem telefone de ninguém identificável.
- Como o telefone anonimizado vira `NULL` (não uma string qualquer), o mesmo número pode ser
  cadastrado de novo depois sem conflito de `UNIQUE`.
- O CSV de jogadores (`GET /api/admin/players.csv`) e a lista (`GET /api/admin/players`) só
  trazem jogadores com `deleted_at IS NULL`.

## Erros e logs

- Toda exceção não tratada em uma rota vira `500 {"error":"erro interno"}` — nunca a
  mensagem/stack da exceção original é devolvida ao cliente. `console.error(e.message)` loga
  só a mensagem (nunca o corpo da requisição, senha, telefone completo ou token) no servidor.
- Avisos de configuração (banco indisponível, senha de bootstrap fraca) usam `console.warn`
  com texto fixo, sem interpolar segredos.

## Coisas que ficaram de fora (conhecidas, não implementadas)

- Revogação individual de token de jogador antes da expiração (hoje só existe via exclusão
  LGPD, que também remove os dados).
- Rate limiting distribuído entre réplicas (Redis ou similar) — hoje é só em memória.
- 2FA para contas admin.
