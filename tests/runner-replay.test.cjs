'use strict';

// The server replays a run from its seed and its actions. Here: the replay always reaches the result
// the player saw, at any frame rate, and the drawing between steps stays smooth.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { RunnerRules, source, playRun } = require('./helpers/run.cjs');
const { replay, parseRun } = require('../lib/runner-replay').runner;

const result = run => ({ score: run.score, deliveries: run.deliveries, steps: run.tick });
const replayed = async (seed, play) => {
  const input = parseRun(play);
  assert.ok(input, 'a real run always fits the limits of a submission');
  return replay(seed, input);
};

test('the replay reaches the result of the browser, whatever the frame rate or the skill', async t => {
  let delivered = 0, crashed = 0, longest = 0, biggest = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const options = { fps: [60, 144, 30, 0, 90, 20][seed % 6], skill: [1, 1, 0.3, 0.05][seed % 4] };
    const { run, over, play } = playRun(seed * 7919, 400, options);
    assert.deepEqual(await replayed(seed * 7919, play), result(run), JSON.stringify({ seed, ...options }));
    if (run.deliveries) delivered++;
    if (over) crashed++;
    longest = Math.max(longest, run.tick * RunnerRules.STEP);
    biggest = Math.max(biggest, play.actions.length);
  }
  t.diagnostic(`120 partidas, ${delivered} com entrega, ${crashed} terminadas em batida, até ${longest.toFixed(0)} s, maior envio ${biggest} letras`);
  assert.ok(delivered > 20 && crashed > 20, 'the sample has good and bad players');
});

test('the same seed and actions on another seed are another run', async () => {
  const { run, play } = playRun(42, 120);
  const other = await replayed(43, play);
  assert.notDeepEqual(other, result(run));
});

test('a run cut short, as when the 3D scene is lost for good, is worth what it had', async () => {
  const { run, over, play } = playRun(11, 20);
  assert.equal(over, false);
  assert.ok(run.score > 0);
  assert.deepEqual(await replayed(11, play), result(run));
});

test('mashed keys, moves out of time and touches change nothing in the replay', async () => {
  for (let seed = 1; seed <= 20; seed++) {
    const { run, play } = playRun(seed, 90, {
      onFrame: (r) => {
        if (r.tick % 5 === 0) { r.onKeyDown('ArrowLeft'); r.onKeyDown('ArrowRight'); r.nextStage(); }
        if (r.tick % 7 === 0) { r.onTouchStart(200, 400); r.onTouchMove(200, 330); r.onTouchEnd(200, 330); }
      }
    });
    assert.deepEqual(await replayed(seed, play), result(run));
  }
});

test('only the seed draws the run: the rest of the page cannot change it', () => {
  // One Math.random is left: the seed of a run without the server, which is never recorded.
  assert.equal(source.match(/Math\.random\(\)/g).length, 1);
  const real = Math.random;
  const before = result(playRun(5, 60).run);
  Math.random = () => 0.5;
  try { assert.deepEqual(result(playRun(5, 60).run), before); }
  finally { Math.random = real; }
});

test('the speed of the processor is not the speed of the run: frames only group the steps', () => {
  const ends = [1 / 240, 1 / 144, 1 / 60, 1 / 30, 1 / 20].map(dt => {
    const run = new RunnerRules(1, 1, null, 9);
    while (run.tick < 600) run.advance(dt);
    while (run.tick < 720) run.advance(RunnerRules.STEP);
    return [run.distance, run.objects.length, run.state];
  });
  for (const end of ends) assert.deepEqual(end, ends[0]);
});

test('what is drawn moves with the time of the frame, not in jumps of one step', () => {
  for (const fps of [60, 75, 90, 144, 165, 240]) {
    const run = new RunnerRules(1, 1, null, 3);
    run.objects = []; run.spawnRow = () => { run.spawnTimer = 99; };
    for (let i = 0; i < 10; i++) run.advance(1 / fps);
    let last = run.drawn().distance, worst = 0;
    for (let i = 0; i < 400; i++) {
      run.advance(1 / fps);
      const at = run.drawn().distance;
      worst = Math.max(worst, Math.abs((at - last) / (run.speed / fps) - 1));
      last = at;
    }
    assert.ok(worst < 0.01, `${fps} quadros por segundo: variação de ${(worst * 100).toFixed(1)}%`);
  }
});

test('the drawing stays between the last two steps', () => {
  playRun(21, 200, {
    fps: 0,
    onFrame: run => {
      const at = run.drawn();
      assert.ok(at.distance <= run.distance && at.distance >= run.distance - 51 * RunnerRules.STEP);
      assert.ok(Math.abs(at.lane - run.lane) <= 2 * 15 * RunnerRules.STEP);
      assert.ok(at.jump >= 0);
    }
  });
});

test('submissions outside the format or the limits are refused before any replay', () => {
  const ok = { steps: 1200, actions: '12L5R0T' };
  assert.deepEqual(parseRun(ok).actions.length, 3);
  assert.ok(parseRun({ steps: 0, actions: '' }));
  const bad = [
    { steps: -1 }, { steps: 1.5 }, { steps: '1200' }, { steps: 1e9 }, { steps: NaN }, { steps: undefined },
    { actions: undefined }, { actions: [] }, { actions: 'L' }, { actions: '12' }, { actions: '12X' }, { actions: '-1L' },
    { actions: '1300L' }, { actions: '700L700R' }, { actions: '99999999999999999999L' }, { actions: '0L'.repeat(5000) }
  ];
  for (const change of bad) assert.equal(parseRun({ ...ok, ...change }), null, JSON.stringify(change).slice(0, 60));
});

// The server and the open tabs must play by the same rules. When this fails because a rule changed on
// purpose, raise RunnerRules.VERSION and paste the new result: old tabs are then asked to reload.
test('a change in the rules raises their version', () => {
  const runs = [];
  for (let seed = 1; seed <= 12; seed++) {
    const { run, play } = playRun(seed * 104729, 300, { fps: 60 });
    runs.push([run.tick, run.score, run.deliveries, run.distance, run.rng, play.actions]);
  }
  const digest = crypto.createHash('sha256').update(JSON.stringify(runs)).digest('hex').slice(0, 16);
  assert.deepEqual([RunnerRules.VERSION, digest], [1, '39dbcd25496a1c8c']);
});
