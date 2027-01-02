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
const { RunnerRules, playRun } = require('./helpers/run.cjs');
const { SkateRules, solve, play: playSkate } = require('./helpers/skate.cjs');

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

const PLAY = { game: 'catcher', score: 50, duration: 10 };

// ---- Session ----

test('two simultaneous submissions of one session record a single play', async () => {
  await withServer(async ({ pool, open, player, play, count }) => {
    await campaign(pool, 'score', 40);
    const token = await player('ANA', '47991110001');
    const session = await open('catcher', token);
    playFor(10);
    // A real database takes a while to answer; that gap is where the second submission used to fit.
    const query = pool.query;
    pool.query = async (...args) => { await new Promise(resolve => setTimeout(resolve, 50)); return query(...args); };
    const results = await Promise.all([play(session, PLAY, token), play(session, PLAY, token), play(session, PLAY, token)]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 401, 401]);
    assert.equal(await count('plays'), 1);
    assert.equal(await count('coupons'), 1);
  });
});

test('two simultaneous ranking submissions of one session record a single play', async () => {
  await withServer(async ({ post, open, count }) => {
    const session = await open('catcher');
    playFor(10);
    const send = () => post('/api/ranking', { session, ...PLAY, name: 'ANA' });
    const results = await Promise.all([send(), send(), send()]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 401, 401]);
    assert.equal(await count('plays'), 1);
  });
});

test('a session only accepts the game and the player that opened it', async () => {
  await withServer(async ({ post, open, player, play, count }) => {
    const ana = await player('ANA', '47991110001');
    const bia = await player('BIA', '47991110002');
    const session = await open('catcher', ana);
    playFor(20);
    assert.equal((await play(session, { game: 'ninja', score: 50, duration: 10 }, ana)).status, 400);
    assert.equal((await post('/api/ranking', { session, game: 'ninja', name: 'ANA', score: 50, duration: 10 })).status, 400);
    assert.equal((await play(session, PLAY, bia)).status, 403);
    assert.equal((await play(session, PLAY)).status, 403);
    assert.equal((await play(session, PLAY, 'forged.token')).status, 401);
    assert.equal((await play(session, PLAY, bia)).status, 403, 'a forged token does not free the session');
    assert.equal(await count('plays'), 0);
    // The refusals above did not spend the owner's session.
    assert.equal((await play(session, PLAY, ana)).status, 201);
    assert.equal((await post('/api/session', { game: 'chess' })).status, 400);
  });
});

test('who registers only after playing keeps the play', async () => {
  await withServer(async ({ open, player, play }) => {
    const session = await open('catcher');
    playFor(60);
    const token = await player('ANA', '47991110001');
    const { status, body } = await play(session, PLAY, token);
    assert.equal(status, 201);
    assert.equal(body.registered, true);
  });
});

test('a registration that no longer exists does not spend the play', async () => {
  await withServer(async ({ open, player, play, pool, count }) => {
    const old = await player('ANA', '47991110001');
    await pool.query("UPDATE players SET phone = NULL, deleted_at = now()", []);
    const session = await open('catcher', old);
    playFor(10);
    const refused = await play(session, PLAY, old);
    assert.equal(refused.status, 401);
    assert.equal(refused.body.code, 'player');
    assert.equal(await count('plays'), 0);
    const fresh = await player('ANA', '47991110001');
    assert.equal((await play(session, PLAY, fresh)).status, 201);
  });
});

// ---- Overlapping plays ----

test('one registration cannot fill the same minute with several plays', async () => {
  await withServer(async ({ open, player, play, count }) => {
    const token = await player('ANA', '47991110001');
    // A guest session attached later must not be a way around it.
    const sessions = [await open('catcher', token), await open('ninja', token), await open('catcher')];
    playFor(60);
    const minute = { ...PLAY, duration: 60 };
    assert.equal((await play(sessions[0], minute, token)).status, 201);
    assert.equal((await play(sessions[1], { game: 'ninja', score: 50, duration: 60 }, token)).status, 409);
    assert.equal((await play(sessions[2], minute, token)).status, 409);
    assert.equal(await count('plays'), 1);
  });
});

test('simultaneous submissions of overlapping plays keep only one', async () => {
  await withServer(async ({ open, player, play, count }) => {
    const token = await player('ANA', '47991110001');
    const a = await open('catcher', token), b = await open('catcher', token);
    playFor(60);
    const minute = { ...PLAY, duration: 60 };
    const results = await Promise.all([play(a, minute, token), play(b, minute, token)]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.equal(await count('plays'), 1);
  });
});

test('plays in a row, a paused one and other players are never taken for overlapping', async () => {
  await withServer(async ({ open, player, play }) => {
    const token = await player('ANA', '47991110001');
    const bia = await player('BIA', '47991110002');
    const paused = await open('catcher', token);
    const other = await open('catcher', bia);
    for (let i = 0; i < 3; i++) {
      const session = await open('catcher', token);
      playFor(30);
      assert.equal((await play(session, { ...PLAY, duration: 30 }, token)).status, 201);
    }
    playFor(20);
    assert.equal((await play(paused, { ...PLAY, duration: 20 }, token)).status, 201, 'played in the time the others left free');
    assert.equal((await play(other, { ...PLAY, duration: 90 }, bia)).status, 201);
  });
});

// ---- Time measured by the server ----

test('a session just opened is worth no points, no delivery and no coupon', async () => {
  await withServer(async ({ pool, post, open, player, play, count }) => {
    await campaign(pool, 'score', 200);
    await campaign(pool, 'plays', 1);
    const token = await player('ANA', '47991110001');
    const fakes = [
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

test('campaigns by number of plays ignore plays that are too short, and say so', async () => {
  await withServer(async ({ pool, open, player, play, count }) => {
    await campaign(pool, 'plays', 1);
    const token = await player('ANA', '47991110001');
    const short = await open('catcher', token);
    playFor(8);
    const refused = await play(short, { ...PLAY, duration: 8 }, token);
    assert.equal(refused.status, 201, 'the play itself is still recorded');
    assert.equal(refused.body.campaigns[0].progress, 0);
    assert.equal(refused.body.campaigns[0].minSeconds, 15);
    assert.equal(await count('campaign_entries'), 0);

    const pointless = await open('catcher', token);
    playFor(20);
    await play(pointless, { ...PLAY, score: 0, duration: 20 }, token);
    assert.equal(await count('campaign_entries'), 0);

    const real = await open('catcher', token);
    playFor(20);
    const counted = await play(real, { ...PLAY, duration: 20 }, token);
    assert.equal(counted.body.campaigns[0].progress, 1);
    assert.equal(counted.body.newCoupons.length, 1);
  });
});

// ---- The delivery run, replayed by the server ----

const openRun = (post, token, body = {}) => post('/api/session', { game: 'runner', rules: RunnerRules.VERSION, ...body }, token);

test('a run is worth what the server replays, not what the browser says', async () => {
  await withServer(async ({ pool, post, player, play }) => {
    await campaign(pool, 'score', 1e6, 'runner');
    await campaign(pool, 'deliveries', 1000, 'runner');
    const token = await player('ANA', '47991110001');
    const { session, seed } = (await openRun(post, token)).body;
    const { run, play: sent } = playRun(seed, 200);
    const seconds = run.tick * RunnerRules.STEP;
    playFor(seconds + 1);
    const lie = { score: 99999, duration: 1, deliveries: 50 };
    const { status, body } = await play(session, { ...sent, ...lie }, token);
    assert.equal(status, 201, JSON.stringify(body));
    assert.deepEqual(body.play, { game: 'runner', score: run.score, duration: Math.round(seconds * 10) / 10, deliveries: run.deliveries });
    assert.deepEqual(body.campaigns.map(c => c.progress).sort((a, b) => a - b), [run.deliveries, run.score].sort((a, b) => a - b));
    const [row] = (await pool.query('SELECT score, deliveries, duration_seconds FROM plays', [])).rows;
    assert.deepEqual([Number(row.score), Number(row.deliveries), Number(row.duration_seconds)],
      [run.score, run.deliveries, Math.round(seconds * 10) / 10]);
  });
});

test('points, deliveries and coupons cannot be made up for a run', async () => {
  await withServer(async ({ pool, post, player, play, count }) => {
    await campaign(pool, 'score', 200, 'runner');
    await campaign(pool, 'deliveries', 1, 'runner');
    const token = await player('ANA', '47991110001');
    const { session } = (await openRun(post, token)).body;
    playFor(300);
    // Three minutes of a run that nobody steers: it ends at the first obstacle in the way.
    const idle = { game: 'runner', rules: RunnerRules.VERSION, steps: 180 / RunnerRules.STEP, actions: '', score: 1500, duration: 180, deliveries: 2 };
    const { status, body } = await play(session, idle, token);
    assert.equal(status, 201);
    assert.ok(body.play.score < 200 && body.play.duration < 60, JSON.stringify(body.play));
    assert.equal(body.play.deliveries, 0);
    assert.equal(await count('coupons'), 0);
  });
});

test('a run cannot be longer than the time since the server drew its seed', async () => {
  await withServer(async ({ post, play, count }) => {
    const { session, seed } = (await openRun(post)).body;
    const { run, play: sent } = playRun(seed, 15);
    assert.equal((await play(session, sent)).status, 400);
    playFor(run.tick * RunnerRules.STEP / 2);
    assert.equal((await play(session, sent)).status, 400);
    assert.equal(await count('plays'), 0);
    playFor(run.tick * RunnerRules.STEP / 2);
    assert.equal((await play(session, sent)).status, 201, 'the refusals did not spend the session');
    assert.equal((await play(session, sent)).status, 401, 'but a recorded run does');
  });
});

test('a run only counts on the track the server drew for its session', async () => {
  await withServer(async ({ post, play }) => {
    const first = (await openRun(post)).body, second = (await openRun(post)).body;
    assert.ok(Number.isInteger(first.seed) && first.seed !== second.seed);
    const { run, play: sent } = playRun(first.seed, 120);
    playFor(125);
    const { body } = await play(second.session, { ...sent, seed: first.seed });
    assert.notEqual(body.play.score, run.score);
    assert.equal((await post('/api/session', { game: 'ninja' })).body.seed, undefined);
  });
});

test('two simultaneous submissions of one run record it once', async () => {
  await withServer(async ({ post, play, count }) => {
    const { session, seed } = (await openRun(post)).body;
    const { play: sent } = playRun(seed, 60);
    playFor(61);
    const results = await Promise.all([play(session, sent), play(session, sent)]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 401]);
    assert.equal(await count('plays'), 1);
  });
});

test('a tab with other rules is asked to reload, before the run when it can say so', async () => {
  await withServer(async ({ post, play, count }) => {
    const before = await openRun(post, null, { rules: RunnerRules.VERSION + 1 });
    assert.equal(before.status, 409);
    assert.equal(before.body.code, 'reload');
    assert.match(before.body.error, /Recarregue a página/);
    // Tabs older than this check: with a game, or without one, and always without the rules.
    for (const opening of [{ game: 'runner' }, {}]) {
      const { status, body } = await post('/api/session', opening);
      assert.equal(status, 201);
      playFor(70);
      const old = await play(body.session, { game: 'runner', score: 600, duration: 70, deliveries: 1 });
      assert.equal(old.status, 409);
      assert.match(old.body.error, /Recarregue a página/);
    }
    const nameless = (await post('/api/session', {})).body.session;
    assert.equal((await play(nameless, { game: 'runner', rules: RunnerRules.VERSION, steps: 10, actions: '' })).status, 400);
    assert.equal(await count('plays'), 0);
  });
});

test('the old ranking route no longer takes the word of the browser for a run', async () => {
  await withServer(async ({ post, count }) => {
    const { session } = (await openRun(post)).body;
    playFor(70);
    assert.equal((await post('/api/ranking', { session, game: 'runner', name: 'ANA', score: 600, duration: 70 })).status, 409);
    assert.equal(await count('plays'), 0);
  });
});

test('oversized and malformed runs are refused and do not stop the server', async () => {
  await withServer(async ({ post, play }) => {
    const { session, seed } = (await openRun(post)).body;
    playFor(60);
    const run = { game: 'runner', rules: RunnerRules.VERSION, steps: 1200, actions: '' };
    assert.equal((await play(session, { ...run, actions: '0L'.repeat(200000) })).status, 413);
    for (const change of [{ actions: '0L'.repeat(5000) }, { actions: '5Z' }, { steps: 1e12 }, { steps: null }]) {
      assert.equal((await play(session, { ...run, ...change })).status, 400, JSON.stringify(change).slice(0, 40));
    }
    assert.equal((await play(session, playRun(seed, 30).play)).status, 201);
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

// ---- The skate, replayed by the same rules ----

const openSkate = (post, token, body = {}) => post('/api/session', { game: 'skate', rules: SkateRules.VERSION, ...body }, token);

test('a skate play is worth what the server replays and counts for ranking, campaign and coupon', async () => {
  await withServer(async ({ pool, post, player, play }) => {
    await campaign(pool, 'score', 2000, 'skate');
    await campaign(pool, 'score', 100, 'runner');
    const token = await player('ANA', '47991110001');
    const { session, seed } = (await openSkate(post, token)).body;
    assert.ok(Number.isInteger(seed));
    const run = playSkate(seed, solve(seed).moves), seconds = run.tick * SkateRules.STEP, sent = { game: 'skate', ...run.report() };
    assert.equal((await play(session, sent, token)).status, 400, 'nobody rides for four minutes in an instant');
    playFor(seconds + 1);
    const { status, body } = await play(session, { ...sent, score: 99999, duration: 1, deliveries: 9 }, token);
    assert.equal(status, 201, JSON.stringify(body));
    assert.deepEqual(body.play, { game: 'skate', score: run.score, duration: Math.round(seconds * 10) / 10 });
    assert.deepEqual(body.campaigns.map(c => c.progress), [run.score]);
    assert.equal(body.newCoupons.length, 1);
    assert.deepEqual(body.ranking, { allRank: 1, monthRank: 1 });
    const [row] = (await pool.query('SELECT game, score, deliveries FROM plays', [])).rows;
    assert.deepEqual([row.game, Number(row.score), row.deliveries], ['skate', run.score, null]);
  });
});

test('the skate asks an old page to reload and refuses what is not its own', async () => {
  await withServer(async ({ post, play, count }) => {
    assert.equal((await openSkate(post, null, { rules: SkateRules.VERSION - 1 })).body.code, 'reload');
    const { session } = (await openSkate(post)).body;
    playFor(60);
    const sent = { game: 'skate', rules: SkateRules.VERSION, steps: 1200, actions: '' };
    assert.equal((await play(session, { ...sent, rules: undefined, score: 900, duration: 30 })).status, 409);
    for (const actions of ['5L', '5N', '0J'.repeat(5000)]) assert.equal((await play(session, { ...sent, actions })).status, 400);
    assert.equal((await play(session, { game: 'runner', rules: RunnerRules.VERSION, steps: 1200, actions: '' })).status, 400);
    assert.equal((await post('/api/ranking', { session, game: 'skate', name: 'ANA', score: 900, duration: 30 })).status, 409);
    assert.equal(await count('plays'), 0);
  });
});

test('migration 005 accepts the skate, runs again without effect and goes back without losing plays', async () => {
  await withServer(async ({ pool, count }) => {
    const sql = way => pool.query(fs.readFileSync(path.join(__dirname, `../migrations/005_skate.${way}.sql`), 'utf8'));
    const add = game => pool.query('INSERT INTO plays (game, score, duration_seconds) VALUES ($1, 10, 20)', [game]);
    await sql('up');
    await add('skate');
    await add('runner');
    await assert.rejects(add('xadrez'));
    await sql('down');
    await assert.rejects(add('skate'));
    await add('ninja');
    assert.equal(await count('plays'), 3);
    await sql('up');
    await add('skate');
    assert.equal(await count('plays'), 4);
  });
});
