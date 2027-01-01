'use strict';

// Proof that the limits of the delivery run never refuse a real play: every run here is played with
// the game's own rules, by drivers from flawless to clumsy, and checked at every second of it.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const limits = require('../lib/runner-limits');
const { playProblem, scoreCap } = require('../lib/validation');

const source = fs.readFileSync(path.join(__dirname, '../js/pizza-runner.js'), 'utf8');

function random(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function newRun(seed, onGameOver = () => {}) {
  const SeededMath = Object.create(Math, { random: { value: random(seed) } });
  const Rules = vm.runInNewContext(source + ';RunnerRules', { Math: SeededMath });
  return new Rules(390, 844, onGameOver);
}

// Flawless: always on the line of the next coin, never hit, turbo the instant it is ready.
function flawless(run) {
  run.objects = run.objects.filter(o => o.kind === 'coin' || o.kind === 'pepper');
  const next = run.objects.find(o => o.z > 0);
  if (next) run.lane = run.targetLane = next.lane;
  run.turbo();
}

// Plays with the real controls and collisions, so it does crash in the end.
function human(useTurbo) {
  return run => {
    const ahead = run.objects.filter(o => o.z > 0 && o.z < run.speed * 0.9);
    const row = ahead.filter(o => o.kind !== 'coin' && o.kind !== 'pepper');
    const coin = ahead.find(o => o.kind === 'coin');
    const blocked = lane => row.some(o => o.lane === lane && o.kind === 'van');
    if (blocked(run.targetLane)) run.setLane([0, 1, 2].find(lane => !blocked(lane)));
    else if (coin && !blocked(coin.lane)) run.setLane(coin.lane);
    const mine = row.find(o => o.lane === run.targetLane && o.z < run.speed * 0.25);
    if (mine && mine.kind === 'arch') run.duck();
    else if (mine && mine.kind !== 'van') run.leap();
    if (useTurbo) run.turbo();
  };
}

const play = (run, duration) => ({ game: 'runner', score: run.score, duration: Math.round(duration * 10) / 10, deliveries: run.deliveries });
const accepted = (run, duration, elapsed, context) => {
  const entry = play(run, duration);
  assert.equal(playProblem(entry, elapsed), null, `${context}: ${JSON.stringify(entry)} em ${elapsed.toFixed(1)} s`);
};

test('a flawless run is accepted at every second, at any frame rate', t => {
  const best = new Map(), firstDelivery = [];
  for (const [fps, seeds, seconds] of [[144, 1, 600], [60, 3, 600], [30, 4, 600], [20, 6, 600]]) {
    for (let seed = 1; seed <= seeds; seed++) {
      const run = newRun(seed * 1000 + fps);
      let time = 0, mark = 1;
      while (time < seconds) {
        if (run.state === 'delivery') run.nextStage();
        flawless(run);
        const before = run.deliveries;
        run.update(1 / fps);
        time += 1 / fps;
        if (run.deliveries > before || time >= mark) accepted(run, time, time, `${fps} fps, sorteio ${seed}`);
        if (run.deliveries === 1 && before === 0) firstDelivery.push(time);
        if (time >= mark) { best.set(mark, Math.max(best.get(mark) || 0, run.score)); mark++; }
      }
    }
  }
  // And the limits stay close to the best that can be done.
  for (const at of [60, 120, 300, 600]) {
    const room = scoreCap('runner', at) / best.get(at) - 1;
    t.diagnostic(`${at} s: melhor ${best.get(at)}, teto ${scoreCap('runner', at)} (folga ${(room * 100).toFixed(0)}%)`);
    assert.ok(room > 0.02 && room < 0.3, `folga de ${room} em ${at} s`);
  }
  const fastest = Math.min(...firstDelivery);
  t.diagnostic(`1ª entrega: melhor ${fastest.toFixed(1)} s, mínimo aceito ${limits.minSecondsFor(1).toFixed(1)} s`);
  assert.ok(limits.minSecondsFor(1) > fastest * 0.92);
});

test('complete runs with real collisions are accepted, with slow phones, pauses and waits', t => {
  let runs = 0, delivered = 0, shortest = Infinity, longest = 0;
  for (let seed = 1; seed <= 200; seed++) {
    let over = false;
    const run = newRun(seed, () => { over = true; });
    const chance = random(seed + 9e6), drive = human(seed % 2 === 0);
    const skill = [0.95, 0.3, 0.1, 0.05, 0.02][seed % 5]; // how often it reacts in time
    const phone = seed % 4; // 0: 60 fps, 1: 30 fps, 2: 8 fps, 3: uneven, with long freezes
    let duration = 0, elapsed = chance() * 0.4; // the session opens a little before or after the first frame
    let waiting = 0;
    while (!over && duration < 500) {
      const frame = phone === 0 ? 1 / 60 : phone === 1 ? 1 / 30 : phone === 2 ? 1 / 8 : chance() < 0.02 ? 1.5 : 0.02 + chance() * 0.08;
      const dt = Math.min(frame, 0.05); // js/main.js never advances more than this per frame
      if (run.state === 'delivery') {
        waiting = waiting || 1 + chance() * 20; // reads the delivery card; the play clock keeps going
        waiting -= dt;
        if (waiting <= 0) { waiting = 0; run.nextStage(); }
      } else if (chance() < skill) drive(run);
      run.update(dt);
      duration += dt;
      elapsed += frame;
      if (chance() < 0.0005) elapsed += chance() * 600; // paused: only the real time goes on
    }
    accepted(run, duration, elapsed, `aparelho ${phone}, sorteio ${seed}`);
    runs++; if (run.deliveries) delivered++; shortest = Math.min(shortest, duration); longest = Math.max(longest, duration);
  }
  t.diagnostic(`${runs} partidas, ${delivered} com entrega, de ${shortest.toFixed(0)} a ${longest.toFixed(0)} s`);
  assert.ok(delivered > 20 && delivered < runs - 20, 'the sample has good and bad players');
});

test('a three hour run, the life of a session, is accepted', () => {
  const run = newRun(77);
  let time = 0;
  while (time < 3 * 3600) {
    if (run.state === 'delivery') run.nextStage();
    flawless(run);
    run.update(0.05);
    time += 0.05;
  }
  accepted(run, time, time, 'três horas');
});

test('no drawn track offers more coins than the limit allows', () => {
  for (let stage = 0; stage < 6; stage++) {
    for (let seed = 1; seed <= 200; seed++) {
      const run = newRun(seed * 10 + stage);
      run.stage = stage;
      run.easySectionsLeft = Math.max(1, 2 - stage);
      const coins = [];
      const spawn = run.spawnRow;
      run.spawnRow = function (at) {
        this.objects = [];
        spawn.call(this, at);
        for (const o of this.objects) if (o.kind === 'coin') coins.push(this.distance + o.z);
      };
      for (run.distance = 0; run.distance < run.stageLength(); run.distance++) {
        run.spawnTimer -= 1 / 19;
        while (run.spawnTimer <= 0) { const late = run.spawnTimer; run.spawnRow(185 + late * 19); run.spawnTimer += late; }
      }
      coins.sort((a, b) => a - b).forEach((meters, i) => {
        assert.ok((i + 1) * 5 <= limits.maxCoinPoints(meters), `etapa ${stage}, sorteio ${seed}: ${(i + 1) * 5} pontos em ${meters} m`);
      });
    }
  }
});
