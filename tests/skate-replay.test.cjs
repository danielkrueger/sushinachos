'use strict';

// The server replays a skate play from its seed and its actions and reaches the result the player saw.

const test = require('node:test');
const assert = require('node:assert/strict');
const { SkateRules, solve } = require('./helpers/skate.cjs');
const { parseRun, replay, VERSION } = require('../lib/runner-replay').skate;

// Plays like the browser: frames of uneven size, real controls, and a player who follows `moves` or presses at random.
function browse(seed, { moves, size = () => 1 / 60, mash } = {}) {
  let over = false, next = 0;
  const run = new SkateRules(844, 390, () => { over = true; }, seed);
  for (let frame = 0; !over && frame < 40000; frame++) {
    while (moves && moves[next] && moves[next][0] <= run.tick) run.act(moves[next++][1]);
    if (mash) mash(run, frame);
    run.advance(moves ? SkateRules.STEP : size(frame));
  }
  return { run, sent: JSON.parse(JSON.stringify(run.report())) };
}
const check = async (seed, { run, sent }) => {
  assert.equal(sent.rules, VERSION);
  const input = parseRun(sent);
  assert.ok(input, 'a real play always fits the limits of a submission');
  assert.deepEqual(await replay(seed, input), { score: run.score, deliveries: undefined, steps: run.tick });
};

test('the replay reaches the result of a whole play, up to the restaurant', async () => {
  for (const seed of [5, 4000000123]) {
    const way = solve(seed, { boost: 1500, puddles: 'roll' });
    assert.ok(way.done);
    const played = browse(seed, { moves: way.moves });
    assert.ok(played.run.arrivalTime > 0 && played.run.score > 2000);
    await check(seed, played);
  }
});

test('touches, keys, pauses and any frame rate give the same result in the replay', async () => {
  const pick = n => { let t = Math.imul(n ^ n >>> 15, 0x2c1b3c6d); t = Math.imul(t ^ t >>> 12, 0x297a2d39); return ((t ^ t >>> 15) >>> 0) / 4294967296; };
  let far = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const sizes = [() => 1 / 60, () => 1 / 144, () => 1 / 30, f => 0.002 + pick(f * 7 + seed) * 0.045][seed % 4];
    const played = browse(seed, { size: sizes, mash: (run, frame) => {
      const gap = run.platforms.find(p => p.x + p.width > run.x), left = gap.x + gap.width - run.x, luck = pick(seed * 1e5 + frame);
      if (left < 40 && run.grounded) run.onKeyDown(' ');
      if (luck < 0.01) run.onKeyDown('ArrowDown');
      else if (luck < 0.02) run.onKeyDown('Turbo');
      else if (luck < 0.04) { run.onTouchStart(9, 50, {}); if (luck < 0.03) run.onTouchMove(9, 80); }
      else if (luck < 0.06) run.onTouchEnd(9, 50, luck < 0.05 ? {} : undefined);
    } });
    far = Math.max(far, run(played));
    await check(seed, played);
  }
  assert.ok(far > 100, String(far));
  function run(played) { return played.run.distance; }
});

test('another seed is another play, and only the moves of the skate are accepted', async () => {
  const { moves } = solve(5, { stage: 0 }), { run, sent } = browse(5, { moves });
  assert.notEqual((await replay(6, parseRun(sent))).score, run.score);
  for (const actions of ['5L', '5N', '5J3', 'J', '9999999J']) assert.equal(parseRun({ steps: 1000, actions }), null, actions);
});
