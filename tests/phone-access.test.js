'use strict';

// Knowing someone's WhatsApp must not open their registration: access to a number that is already
// registered only comes back with a one-time code given at the counter. Real HTTP + in-memory PGlite.

const test = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { createPglitePool } = require('../lib/pglite-pool');
const adminAuth = require('../lib/admin-auth');
const server = require('../server');

const realNow = Date.now;
let skipped = 0;
Date.now = () => realNow() + skipped;

const PHONE = '47991110001';

async function withServer(fn) {
  const pglite = new PGlite();
  const pool = createPglitePool(pglite);
  server.setPool(pool);
  server.resetRuntimeState();
  await server.migrate();
  await server.migrate(); // runs on every boot
  const httpServer = server.createServer();
  await new Promise(resolve => httpServer.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${httpServer.address().port}`;
  const post = async (route, body, headers = {}) => {
    const res = await fetch(base + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body)
    });
    return { status: res.status, body: await res.json(), cookie: (res.headers.get('set-cookie') || '').split(';')[0] };
  };
  const api = {
    pool, post,
    register: (name, phone) => post('/api/players', { name, phone, consent: true }),
    recover: (phone, code) => post('/api/players/recover', { phone, code }),
    me: async token => {
      const res = await fetch(`${base}/api/players/me`, { headers: { 'X-Player-Token': token } });
      return { status: res.status, body: await res.json() };
    },
    counter: async (role = 'caixa') => {
      await pool.query('INSERT INTO admin_users (email, name, role, password_hash) VALUES ($1, $1, $2, $3)',
        [`${role}@teste.com`, role, adminAuth.hashPassword('senha-de-teste')]);
      const { cookie } = await post('/api/admin/login', { email: `${role}@teste.com`, password: 'senha-de-teste' });
      return phone => post('/api/admin/recovery', { phone }, { Cookie: cookie });
    }
  };
  try { await fn(api); }
  finally {
    await new Promise((resolve, reject) => httpServer.close(err => (err ? reject(err) : resolve())));
    await pglite.close();
  }
}

const wrong = code => (code === '000000' ? '111111' : '000000');

test('registering a number that is already registered gives no access and changes nothing', async () => {
  await withServer(async ({ register, me }) => {
    const owner = await register('ANA', PHONE);
    assert.equal(owner.status, 201);
    const intruder = await register('INTRUSO', '(47) 99111-0001');
    assert.equal(intruder.status, 409);
    assert.equal(intruder.body.code, 'registered');
    assert.equal(intruder.body.token, undefined);
    assert.doesNotMatch(JSON.stringify(intruder.body), /ANA/);
    assert.equal((await me(owner.body.token)).body.player.name, 'ANA');
  });
});

test('two simultaneous registrations of one number create one player', async () => {
  await withServer(async ({ register, pool }) => {
    const results = await Promise.all([register('ANA', PHONE), register('BIA', PHONE)]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    assert.equal((await pool.query('SELECT COUNT(*)::int AS c FROM players', [])).rows[0].c, 1);
  });
});

test('the code from the counter gives access once and ends the previous access', async () => {
  await withServer(async ({ register, recover, me, counter, pool }) => {
    const before = (await register('ANA', PHONE)).body.token;
    const askCode = await counter();
    const given = await askCode(PHONE);
    assert.equal(given.status, 201);
    assert.match(given.body.code, /^\d{6}$/);
    assert.deepEqual(given.body.player, { name: 'ANA', phoneMasked: '(47) 9****-0001' });
    assert.doesNotMatch(JSON.stringify((await pool.query('SELECT * FROM players', [])).rows), new RegExp(`"${given.body.code}"`));
    assert.equal((await me(before)).status, 200, 'asking for a code ends nothing');

    const back = await recover(PHONE, given.body.code);
    assert.equal(back.status, 201);
    assert.equal(back.body.player.name, 'ANA');
    assert.equal((await me(back.body.token)).status, 200);
    assert.equal((await me(before)).status, 401);
    assert.equal((await recover(PHONE, given.body.code)).status, 400, 'single use');
  });
});

test('two simultaneous uses of one code give access once', async () => {
  await withServer(async ({ register, recover, counter }) => {
    await register('ANA', PHONE);
    const { code } = (await (await counter())(PHONE)).body;
    const results = await Promise.all([recover(PHONE, code), recover(PHONE, code)]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 400]);
  });
});

test('a code stops working after five wrong tries, after ten minutes and for other numbers', async () => {
  await withServer(async ({ register, recover, counter }) => {
    await register('ANA', PHONE);
    await register('BIA', '47991110002');
    const askCode = await counter('admin');

    let { code } = (await askCode(PHONE)).body;
    assert.equal((await recover('47991110002', code)).status, 400);
    for (let i = 0; i < 5; i++) assert.equal((await recover(PHONE, wrong(code))).status, 400);
    assert.equal((await recover(PHONE, code)).status, 400);

    ({ code } = (await askCode(PHONE)).body);
    skipped += 11 * 60 * 1000;
    assert.equal((await recover(PHONE, code)).status, 400);

    ({ code } = (await askCode(PHONE)).body);
    assert.equal((await recover(PHONE, code)).status, 201);
  });
});

test('only the staff gets a code, and only for a registered number', async () => {
  await withServer(async ({ register, recover, post, counter }) => {
    await register('ANA', PHONE);
    assert.equal((await post('/api/admin/recovery', { phone: PHONE })).status, 401);
    const askCode = await counter();
    assert.equal((await askCode('47991119999')).status, 404);
    assert.equal((await askCode('123')).status, 400);
    for (const code of [undefined, '', '12345', 123456, ['123456']]) assert.equal((await recover(PHONE, code)).status, 400);
  });
});

test('tries to recover are limited per address', async () => {
  await withServer(async ({ recover }) => {
    const statuses = [];
    for (let i = 0; i < 11; i++) statuses.push((await recover(PHONE, '000000')).status);
    assert.equal(statuses[10], 429);
  });
});
