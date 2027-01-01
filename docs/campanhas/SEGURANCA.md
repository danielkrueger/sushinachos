# Segurança — Campanhas, brindes e backoffice

Notas de segurança do backend implementado pelo Agente A (`server.js`, `lib/**`,
`migrations/002_campaigns.*`). Complementa o que já valia para o ranking (ver `CLAUDE.md`).

## Identidade do jogador por telefone (sem OTP) — risco aceito e mitigação

O cadastro (`POST /api/players`) identifica o jogador por nome + WhatsApp, "de boa-fé":
não há verificação por SMS/WhatsApp (OTP) de que o número pertence a quem digitou. Isso
significa que:

- Qualquer pessoa pode se cadastrar com o WhatsApp de outra pessoa (de propósito ou por
  erro de digitação) e acumular progresso/cupons em nome desse número.
- Se o número já está cadastrado, um novo cadastro com o mesmo telefone **atualiza o nome**
  e devolve um token para o **mesmo jogador** (mesmo histórico, mesmos cupons) — ou seja,
  quem souber o WhatsApp de alguém pode "assumir" a conta dessa pessoa.

**Mitigação implementada:** o cupom só vale alguma coisa quando é trocado por um brinde
físico no caixa, e nesse momento o operador **sempre vê nome e telefone mascarado**
(`(47) 9****-4567`) do dono do cupom antes de dar baixa (`GET /api/admin/coupons/:code`).
Isso não impede o cadastro indevido, mas impede a fraude de valor: o brinde só sai se o
cliente físico souber justificar o nome/telefone associado ao código que está mostrando na
tela, e o caixa pode recusar se não bater.

**Sugestão futura (não implementada):** confirmar o telefone por um código enviado via
WhatsApp (OTP) no cadastro ou na primeira vez que aquele telefone tenta ganhar um cupom.
Isso fecha a lacuna acima ao custo de depender de um provedor de WhatsApp Business API.

## Autenticação e sessão

- **Sessão de jogo** (`POST /api/session` → usada por `/api/ranking` e `/api/plays`):
  token HMAC-SHA256 de uso único, ligado ao IP, ao jogo e ao cadastro que a abriram, com TTL de
  3h. Sem cadastro, a sessão fica livre para quem se cadastrar depois de jogar. Reservada antes do
  primeiro `await` (estado `open → pending → used`), então envios simultâneos gravam uma partida
  só; em erro ou recusa, volta para `open` para permitir nova tentativa com a mesma sessão.
- **Token do jogador** (`X-Player-Token`): HMAC-SHA256 sobre `{pid, iat, v:1}`, validade de
  400 dias, sem estado no servidor (não pode ser revogado antes de expirar) **exceto** que
  toda rota que o usa também confere `deleted_at IS NULL` no banco — por isso a exclusão
  LGPD invalida o token imediatamente mesmo sem lista de revogação.
- **Cookie do admin** (`cj_admin`): HMAC-SHA256 sobre `{uid, role, exp}`, validade de 12h,
  `HttpOnly; SameSite=Strict; Path=/`, e `Secure` quando a conexão chega por HTTPS (direto
  ou via `X-Forwarded-Proto` do proxy). O papel (`admin`/`caixa`) é sempre revalidado contra
  o banco a cada requisição (`disabled_at IS NULL`), então desativar um usuário o desloga na
  próxima chamada, não só no próximo login.
- Todas as comparações de assinatura usam `crypto.timingSafeEqual`. Nenhuma sessão, token ou
  cookie é aceito com tamanho fora do esperado antes da comparação (evita amplificação).

## Pontuação das partidas

**Corrida: o servidor refaz a partida.** `POST /api/session` sorteia a semente da pista, e o navegador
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
- **`POST /api/ranking`** não aceita mais a corrida, porque só recebe a palavra do navegador.

**Pega e Ninja:** o navegador ainda calcula os pontos. O servidor recusa o que passa do teto por segundo
(`SCORE_LIMITS`), pelo menor entre a duração informada e o tempo da sessão. O navegador espera o que
faltar antes de enviar, então rede lenta não causa recusa.

**Nos três jogos:**

- **Partidas sobrepostas:** cada partida ocupa `duration` segundos do cadastro
  (`players.played_until`), com 5 s de folga que não se acumulam. Partidas que não cabem no tempo
  real respondem `409`. A trava é `FOR NO KEY UPDATE`: com `FOR UPDATE`, campanhas coletivas
  geram impasse no PostgreSQL (o PGlite dos testes não mostra isso).
- **Campanhas por número de partidas:** só contam partidas com 15 s ou mais e algum ponto.

O que continua possível: inventar pontos abaixo do teto no Pega e no Ninja; e, na corrida, um programa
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
