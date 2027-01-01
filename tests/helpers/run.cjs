'use strict';

// Plays the delivery run the way the browser does: real rules, uneven frames and the real controls.
// What comes out is what js/campaigns.js sends to POST /api/plays.

const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../../js/pizza-runner.js'), 'utf8');
const RunnerRules = new Function(source + '\nreturn RunnerRules;')();

function random(seed) {
  return () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// A player that reads the road: leaves the vans, jumps, ducks, collects coins and uses the turbo.
function drive(run) {
  const free = o => o.kind === 'coin' || o.kind === 'pepper';
  const ahead = run.objects.filter(o => o.z > 0 && o.z < run.speed * 0.9);
  const blocked = lane => ahead.some(o => o.lane === lane && o.kind === 'van' && o.z < run.speed * 0.9);
  let want = run.targetLane;
  if (blocked(want)) want = [1, 0, 2].filter(lane => !blocked(lane)).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0] ?? want;
  else { const prize = ahead.find(free); if (prize && !blocked(prize.lane)) want = prize.lane; }
  if (want !== run.targetLane) run.onKeyDown(want < run.targetLane ? 'ArrowLeft' : 'ArrowRight');
  const next = ahead.filter(o => !free(o) && o.kind !== 'van' && o.lane === run.targetLane && o.z / run.speed < 0.35)[0];
  if (next && next.kind === 'arch' && run.slide <= 0) run.onKeyDown('ArrowDown');
  if (next && next.kind !== 'arch' && run.jump === 0 && !run.jumpVelocity) run.onKeyDown('ArrowUp');
  run.onKeyDown('Turbo');
}

// Plays for up to `seconds` (or until the crash) and returns the run and the body of the submission.
// skill: chance of reacting in each frame; fps 0 means uneven frames with freezes.
function playRun(seed, seconds, { fps = 60, skill = 1, onFrame } = {}) {
  let over = false;
  const run = new RunnerRules(390, 844, () => { over = true; });
  run.start(seed);
  const chance = random(seed ^ 0x5bd1e995);
  let waiting = 0;
  while (!over && run.tick * RunnerRules.STEP < seconds) {
    const dt = fps ? 1 / fps : chance() < 0.02 ? 0.05 : 0.005 + chance() * 0.03;
    if (run.state === 'delivery') {
      waiting += dt;
      if (waiting > 1) { waiting = 0; run.nextStage(); }
    } else if (run.state === 'playing' && chance() < skill) drive(run);
    run.advance(dt);
    if (onFrame) onFrame(run, dt);
  }
  return { run, over, play: { game: 'runner', ...run.report() } };
}

module.exports = { RunnerRules, source, random, playRun };
