'use strict';

// Finds a way through a skate course with the real rules. Every play of the same course shares the distance at each step,
// so it is enough to follow, side by side, all the heights that are still alive.

const fs = require('node:fs');
const path = require('node:path');

const source = fs.readFileSync(path.join(__dirname, '../../js/skate-rules.js'), 'utf8');
const SkateRules = new Function(source + '\nreturn SkateRules;')();

// level: fixed level, or none to rise as in a play. Jumps happen only every `beat` steps (12 = 0.1 s), starting at `phase`,
// which proves that no passage asks for more precision than that.
// Returns { done, x, jumps }: the steps in which to jump, preferring the way with more coins.
function solve(seed, { level, beat = 12, phase = 0 } = {}) {
  const lead = new SkateRules(1, 1, null, seed); // flies above everything: gives distance, speed and course
  if (level !== undefined) { lead.level = () => level; lead.speed = 220 + level * 8; lead.platforms.length = 1; lead.rng = seed; lead.fillCourse(); }
  const ghost = new SkateRules(1, 1, null, seed);
  ghost.fillCourse = () => {}; ghost.level = () => lead.level();
  const copies = new Map();
  const copy = p => {
    if (!copies.has(p)) copies.set(p, { ...p, passed: true, coin: p.coin && { x: p.coin.x, height: p.coin.height, get taken() { return false; }, set taken(v) { /* each way has its own */ } } });
    const c = copies.get(p); c.ramp = p.ramp; c.obstacle = p.obstacle; c.width = p.width; return c;
  };
  let alive = [{ height: 0, velocity: 0, jumps: 0, grounded: true, prizes: 0, last: 0, way: null }];
  for (let tick = 0; ; tick++) {
    const now = { x: lead.x, speed: lead.speed }, near = lead.platforms.filter(p => p.x < lead.x + 400 && p.x + p.width > lead.x - 200).map(copy), next = new Map();
    for (const s of alive) for (const jump of tick % beat === phase ? [false, true] : [false]) {
      if (jump && s.jumps >= 2) continue;
      Object.assign(ghost, now, { height: s.height, velocity: s.velocity, jumps: s.jumps, grounded: s.grounded, state: 'playing', platforms: near, coins: 0 });
      if (jump) ghost.leap();
      ghost.update(SkateRules.STEP);
      const way = jump ? { tick, back: s.way } : s.way;
      if (ghost.state === 'arriving') { const jumps = []; for (let w = way; w; w = w.back) jumps.unshift(w.tick); return { done: true, x: ghost.x, jumps }; }
      if (ghost.state !== 'playing') continue;
      const coin = ghost.coins && near.find(p => p.coin && Math.abs(p.coin.x - ghost.x) < 40).coin.x, fresh = coin && coin !== s.last;
      const state = { height: ghost.height, velocity: ghost.velocity, jumps: ghost.jumps, grounded: ghost.grounded, prizes: s.prizes + (fresh ? 1 : 0), last: coin || s.last, way };
      const key = `${Math.round(state.height)}|${Math.round(state.velocity / 10)}|${state.jumps}`, rival = next.get(key);
      if (!rival || rival.prizes < state.prizes) next.set(key, state);
    }
    if (!next.size) return { done: false, x: now.x, jumps: [] };
    alive = [...next.values()];
    Object.assign(lead, { height: 1e6, velocity: 0, grounded: false, state: 'playing' });
    lead.update(SkateRules.STEP);
  }
}

// Plays with those jumps. size: how many steps each frame runs.
function play(seed, jumps, { size = 2, onGameOver = () => {} } = {}) {
  const run = new SkateRules(1, 1, onGameOver, seed);
  let next = 0;
  while (run.state !== 'ended') {
    for (let i = 0; i < size && run.state !== 'ended'; i++) {
      while (jumps[next] === run.tick) { run.act('J'); next++; }
      run.update(SkateRules.STEP);
    }
    run.resize(size * 99, size * 33);
  }
  return run;
}

module.exports = { SkateRules, source, solve, play };
