'use strict';

// Finds a way through a skate course with the real rules. Every play of the same course shares the distance at each step,
// so it is enough to follow, side by side, all the heights that are still alive.

const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../../js/skate-rules.js'), 'utf8');
const SkateRules = new Function(source + '\nreturn SkateRules;')();

// level: fixed level, or none to rise as in a play. Moves happen only every `beat` steps (12 = 0.1 s), starting at `phase`,
// which proves that no passage asks for more precision than that.
// stage: starts at the beginning of that stage and ends with it. puddles: 'hop' drops who touches the water and 'roll' who jumps it,
// because the slide changes the distance, which all the ways must share.
// boost: step from which the turbo is used, as soon as some way is on the ground (the others are dropped: the turbo needs it).
// Returns { done, x, moves }: [step, move] pairs, preferring the way with more coins.
function solve(seed, { level, beat = 12, phase = 0, boost = Infinity, stage, puddles = 'hop' } = {}) {
  const lead = new SkateRules(1, 1, null, seed); // flies above everything: gives distance, speed and course
  if (level !== undefined) { lead.level = () => level; lead.speed = 220 + level * 8; }
  if (stage) skip(lead, stage * SkateRules.STAGE);
  const until = stage === undefined || stage === SkateRules.STAGES.length - 1 ? Infinity : (stage + 1) * SkateRules.STAGE * 20;
  const ghost = new SkateRules(1, 1, null, seed);
  ghost.fillCourse = () => {}; ghost.level = () => lead.level();
  const copies = new Map();
  const copy = p => {
    if (!copies.has(p)) copies.set(p, { ...p, passed: true, coin: p.coin && { x: p.coin.x, height: p.coin.height, get taken() { return false; }, set taken(v) { /* each way has its own */ } } });
    const c = copies.get(p); c.ramp = p.ramp; c.obstacle = p.obstacle; c.width = p.width; return c;
  };
  let alive = [{ height: 0, velocity: 0, jumps: 0, duck: 0, grounded: true, prizes: 0, last: 0, way: null }];
  for (let tick = 0; ; tick++) {
    if (tick >= boost && tick % beat === phase && alive.some(s => s.grounded)) {
      boost = Infinity; alive = alive.filter(s => s.grounded).map(s => ({ ...s, duck: 0, way: { tick, move: 'T', back: s.way } }));
      lead.grounded = true; lead.kick();
    }
    const now = { x: lead.x, speed: lead.speed, boost: lead.boost, boostWait: lead.boostWait, gain: lead.gain }, near = lead.platforms.filter(p => p.x < lead.x + 400 && p.x + p.width > lead.x - 200).map(copy), next = new Map();
    const low = near.some(p => p.obstacle && [...SkateRules.HANGING, 'gull'].includes(p.obstacle.kind) && p.obstacle.x > lead.x - 60 && p.obstacle.x < lead.x + 200);
    const water = near.some(p => p.obstacle?.kind === 'puddle' && Math.abs(p.obstacle.x - lead.x) < SkateRules.PUDDLE.half - 8);
    let gain = null;
    for (const s of alive) for (const move of tick % beat === phase ? ['', 'J', ...(low ? ['D'] : [])] : ['']) {
      if (move === 'J' && s.jumps >= 2) continue;
      Object.assign(ghost, now, { height: s.height, velocity: s.velocity, jumps: s.jumps, duck: s.duck, grounded: s.grounded, state: 'playing', platforms: near, coins: 0 });
      if (move === 'J') ghost.leap(); else if (move) ghost.crouch();
      ghost.update(SkateRules.STEP);
      const way = move ? { tick, move, back: s.way } : s.way;
      if (ghost.state === 'arriving' || ghost.x > until) { const moves = []; for (let w = way; w; w = w.back) moves.unshift([w.tick, w.move]); return { done: true, x: ghost.x, moves }; }
      if (ghost.state !== 'playing') continue;
      const slid = near.some(p => p.obstacle?.kind === 'puddle' && Math.abs(p.obstacle.x - ghost.x) < SkateRules.PUDDLE.half) && ghost.grounded;
      if (puddles === 'hop' ? slid : water && !slid) continue;
      if (slid) gain = ghost.gain;
      const coin = ghost.coins && near.find(p => p.coin && Math.abs(p.coin.x - ghost.x) < 40).coin.x, fresh = coin && coin !== s.last;
      const state = { height: ghost.height, velocity: ghost.velocity, jumps: ghost.jumps, duck: ghost.duck, grounded: ghost.grounded, prizes: s.prizes + (fresh ? 1 : 0), last: coin || s.last, way };
      const key = `${Math.round(state.height)}|${Math.round(state.velocity / 10)}|${state.jumps}|${Math.ceil(state.duck * 20)}`, rival = next.get(key);
      if (!rival || rival.prizes < state.prizes) next.set(key, state);
    }
    if (!next.size) return { done: false, x: now.x, moves: [] };
    alive = [...next.values()];
    Object.assign(lead, { height: 1e6, velocity: 0, grounded: false, state: 'playing' });
    lead.update(SkateRules.STEP);
    if (gain !== null) lead.gain = gain;
  }
}

// Puts a run that has not started at a point of the course, in meters, as the local test addresses do.
function skip(run, meters) {
  run.x = meters * 20; run.platforms = [{ ...run.platforms[0], x: run.x - 800 }]; run.laid = -1; run.fillCourse(); run.from.x = run.x;
}

// Plays with those moves. size: how many steps each frame runs.
function play(seed, moves, { meters = 0, size = 2, onGameOver = () => {} } = {}) {
  const run = new SkateRules(1, 1, onGameOver, seed);
  let next = 0;
  if (meters) skip(run, meters);
  while (run.state !== 'ended') {
    for (let i = 0; i < size && run.state !== 'ended'; i++) {
      while (moves[next]?.[0] === run.tick) run.act(moves[next++][1]);
      run.update(SkateRules.STEP);
    }
    run.resize(size * 99, size * 33);
  }
  return run;
}

module.exports = { SkateRules, source, solve, play, skip };
