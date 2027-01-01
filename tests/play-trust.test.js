'use strict';

// How much the server trusts what the browser says about a play: session ownership, single use,
// overlapping plays and the time the server itself measured. Real HTTP + in-memory PGlite.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PGlite } = require('@electric-sql/pglite');
const { createPglitePool } = require('../lib/pglite-pool');
const server = require('../server');

// The server reads Date.now(); tests let time pass without waiting for it.
const realNow = Date.now;
let skipped = 0;
Date.now = () => realNow() + skipped;
const playFor = seconds => { skipped += seconds * 1000; };

async function withServer(fn) {
  const pglite = new PGlite();
  const pool = createPglitePool(pglite);
  server.setPool(pool);
  server.resetRuntimeState();
  await server.migrate();
  const httpServer = server.createServer();
  await new Promise(resolve => httpServer.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${httpServer.address().port}`;
  const post = async (route, body, token) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['X-Player-Token'] = token;
    const res = await fetch(base + route, { method: 'POST', headers, body: JSON.stringify(body) });
    return { status: res.status, body: await res.json() };
  };
  const api = {
    pool, post,
    open: async (game, token) => (await post('/api/session', { game }, token)).body.session,
    player: async (name, phone) => (await post('/api/players', { name, phone, consent: true })).body.token,
    play: (session, play, token) => post('/api/plays', { session, ...play }, token),
    count: async table => (await pool.query(`SELECT COUNT(*)::int AS c FROM ${table}`, [])).rows[0].c
  };
  try { await fn(api); }
  finally {
    await new Promise((resolve, reject) => httpServer.close(err => (err ? reject(err) : resolve())));
    await pglite.close();
  }
}

async function campaign(pool, metric, target, game = null) {
  await pool.query(
    `INSERT INTO campaigns (title, banner_text, description, kind, game, metric, aggregation, target,
       starts_at, ends_at, prize_title, prize_description, per_player_limit, status)
     VALUES ('Teste', 'Banner', 'Descrição', 'challenge', $1, $2, 'sum', $3,
       now() - interval '1 day', now() + interval '30 days', 'Prêmio', 'Descrição', 50, 'active')`,
    [game, metric, target]
  );
}

const RUN = { game: 'runner', score: 50, duration: 10, deliveries: 0 };

// ---- Session ----

test('two simultaneous submissions of one session record a single play', async () => {
  await withServer(async ({ pool, open, player, play, count }) => {
    await campaign(pool, 'score', 40);
    const token = await player('ANA', '47991110001');
    const session = await open('runner', token);
    playFor(10);
    // A real database takes a while to answer; that gap is where the second submission used to fit.
    const query = pool.query;
    pool.query = async (...args) => { await new Promise(resolve => setTimeout(resolve, 50)); return query(...args); };
    const results = await Promise.all([play(session, RUN, token), play(session, RUN, token), play(session, RUN, token)]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 401, 401]);
    assert.equal(await count('plays'), 1);
    assert.equal(await count('coupons'), 1);
  });
});

test('two simultaneous ranking submissions of one session record a single play', async () => {
  await withServer(async ({ post, open, count }) => {
    const session = await open('runner');
    playFor(10);
    const send = () => post('/api/ranking', { session, ...RUN, name: 'ANA' });
    const results = await Promise.all([send(), send(), send()]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 401, 401]);
    assert.equal(await count('plays'), 1);
  });
});

test('a session only accepts the game and the player that opened it', async () => {
  await withServer(async ({ post, open, player, play, count }) => {
    const ana = await player('ANA', '47991110001');
    const bia = await player('BIA', '47991110002');
    const session = await open('runner', ana);
    playFor(20);
    assert.equal((await play(session, { game: 'ninja', score: 50, duration: 10 }, ana)).status, 400);
    assert.equal((await post('/api/ranking', { session, game: 'ninja', name: 'ANA', score: 50, duration: 10 })).status, 400);
    assert.equal((await play(session, RUN, bia)).status, 403);
    assert.equal((await play(session, RUN)).status, 403);
    assert.equal((await play(session, RUN, 'forged.token')).status, 401);
    assert.equal((await play(session, RUN, bia)).status, 403, 'a forged token does not free the session');
    assert.equal(await count('plays'), 0);
    // The refusals above did not spend the owner's session.
    assert.equal((await play(session, RUN, ana)).status, 201);
    assert.equal((await post('/api/session', { game: 'chess' })).status, 400);
  });
});

test('who registers only after playing keeps the play', async () => {
  await withServer(async ({ open, player, play }) => {
    const session = await open('runner');
    playFor(60);
    const token = await player('ANA', '47991110001');
    const { status, body } = await play(session, RUN, token);
    assert.equal(status, 201);
    assert.equal(body.registered, true);
  });
});

test('a registration that no longer exists does not spend the play', async () => {
  await withServer(async ({ open, player, play, pool, count }) => {
    const old = await player('ANA', '47991110001');
    await pool.query("UPDATE players SET phone = NULL, deleted_at = now()", []);
    const session = await open('runner', old);
    playFor(10);
    const refused = await play(session, RUN, old);
    assert.equal(refused.status, 401);
    assert.equal(refused.body.code, 'player');
    assert.equal(await count('plays'), 0);
    const fresh = await player('ANA', '47991110001');
    assert.equal((await play(session, RUN, fresh)).status, 201);
  });
});

// ---- Overlapping plays ----

test('one registration cannot fill the same minute with several plays', async () => {
  await withServer(async ({ open, player, play, count }) => {
    const token = await player('ANA', '47991110001');
    // A guest session attached later must not be a way around it.
    const sessions = [await open('runner', token), await open('catcher', token), await open('runner')];
    playFor(60);
    const minute = { ...RUN, duration: 60 };
    assert.equal((await play(sessions[0], minute, token)).status, 201);
    assert.equal((await play(sessions[1], { game: 'catcher', score: 50, duration: 60 }, token)).status, 409);
    assert.equal((await play(sessions[2], minute, token)).status, 409);
    assert.equal(await count('plays'), 1);
  });
});

test('simultaneous submissions of overlapping plays keep only one', async () => {
  await withServer(async ({ open, player, play, count }) => {
    const token = await player('ANA', '47991110001');
    const a = await open('runner', token), b = await open('runner', token);
    playFor(60);
    const minute = { ...RUN, duration: 60 };
    const results = await Promise.all([play(a, minute, token), play(b, minute, token)]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.equal(await count('plays'), 1);
  });
});

test('plays in a row, a paused one and other players are never taken for overlapping', async () => {
  await withServer(async ({ open, player, play }) => {
    const token = await player('ANA', '47991110001');
    const bia = await player('BIA', '47991110002');
    const paused = await open('runner', token);
    const other = await open('runner', bia);
    for (let i = 0; i < 3; i++) {
      const session = await open('runner', token);
      playFor(30);
      assert.equal((await play(session, { ...RUN, duration: 30 }, token)).status, 201);
    }
    playFor(20);
    assert.equal((await play(paused, { ...RUN, duration: 20 }, token)).status, 201, 'played in the time the others left free');
    assert.equal((await play(other, { ...RUN, duration: 90 }, bia)).status, 201);
  });
});

// ---- Time measured by the server ----

test('a session just opened is worth no points, no delivery and no coupon', async () => {
  await withServer(async ({ pool, post, open, player, play, count }) => {
    await campaign(pool, 'score', 200);
    await campaign(pool, 'deliveries', 1, 'runner');
    await campaign(pool, 'plays', 1);
    const token = await player('ANA', '47991110001');
    const fakes = [
      { game: 'runner', score: 300, duration: 0 }, { game: 'runner', score: 250, duration: 0, deliveries: 1 },
      { game: 'catcher', score: 900, duration: 14.9 }, { game: 'ninja', score: 600, duration: 14.9 }
    ];
    for (const fake of fakes) {
      const session = await open(fake.game, token);
      assert.equal((await play(session, fake, token)).status, 400, JSON.stringify(fake));
      assert.equal((await post('/api/ranking', { session, name: 'ANA', ...fake })).status, 400, JSON.stringify(fake));
    }
    assert.equal(await count('plays'), 0);
    assert.equal(await count('coupons'), 0);
  });
});

test('deliveries are limited by the time the session really lasted', async () => {
  await withServer(async ({ open, player, play }) => {
    const token = await player('ANA', '47991110001');
    const session = await open('runner', token);
    playFor(90);
    const run = { game: 'runner', score: 900, duration: 90 };
    assert.equal((await play(session, { ...run, deliveries: 2 }, token)).status, 400);
    assert.equal((await play(session, { ...run, duration: 170, deliveries: 2 }, token)).status, 400);
    assert.equal((await play(session, { ...run, deliveries: 1 }, token)).status, 201);
  });
});

test('campaigns by number of plays ignore plays that are too short, and say so', async () => {
  await withServer(async ({ pool, open, player, play, count }) => {
    await campaign(pool, 'plays', 1);
    const token = await player('ANA', '47991110001');
    const short = await open('runner', token);
    playFor(8);
    const refused = await play(short, { ...RUN, duration: 8 }, token);
    assert.equal(refused.status, 201, 'the play itself is still recorded');
    assert.equal(refused.body.campaigns[0].progress, 0);
    assert.equal(refused.body.campaigns[0].minSeconds, 15);
    assert.equal(await count('campaign_entries'), 0);

    const pointless = await open('runner', token);
    playFor(20);
    await play(pointless, { ...RUN, score: 0, duration: 20 }, token);
    assert.equal(await count('campaign_entries'), 0);

    const real = await open('runner', token);
    playFor(20);
    const counted = await play(real, { ...RUN, duration: 20 }, token);
    assert.equal(counted.body.campaigns[0].progress, 1);
    assert.equal(counted.body.newCoupons.length, 1);
  });
});

// ---- Migration ----

test('migration 003 goes down and up again keeping the players', async () => {
  await withServer(async ({ pool, player, count }) => {
    await player('ANA', '47991110001');
    const column = async () => (await pool.query(
      "SELECT 1 FROM information_schema.columns WHERE table_name = 'players' AND column_name = 'played_until'", [])).rows.length;
    assert.equal(await column(), 1);
    await pool.query(fs.readFileSync(path.join(__dirname, '../migrations/003_played_until.down.sql'), 'utf8'));
    assert.equal(await column(), 0);
    await server.migrate();
    await server.migrate();
    assert.equal(await column(), 1);
    assert.equal(await count('players'), 1);
  });
});
