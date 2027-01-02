'use strict';

// Replays a play with the game's own rules (js/pizza-runner.js, js/skate-rules.js), from the seed the server
// drew and the moves of the player, to know its points, deliveries and duration without trusting the browser.

const fs = require('node:fs');
const path = require('node:path');

const MAX_SECONDS = 3 * 60 * 60; // the life of a session
// Nobody keeps this pace; it only bounds the work of a made-up submission.
const MOVES_PER_SECOND = 30;
const SPARE_MOVES = 60;
const SLICE_MS = 8; // the server answers other requests between slices
const MAX_CPU_MS = 10000; // a three hour run takes a small part of this

// letters: the moves of the game. call: the ones that are not for act(), with what they run.
function createReplay(file, name, letters, call = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'js', file), 'utf8');
  // Same context as the server: in a `vm` context every access to Math is many times slower.
  const Rules = new Function(`${source}\nreturn ${name};`)();
  const { STEP, VERSION } = Rules;
  const MAX_STEPS = Math.round(MAX_SECONDS / STEP);

  // { steps, actions } of a submission as { steps, actions: [[step, move], ...] }, or null.
  function parseRun(value) {
    const { steps, actions } = value;
    if (!Number.isInteger(steps) || steps < 0 || steps > MAX_STEPS || typeof actions !== 'string') return null;
    const limit = SPARE_MOVES + MOVES_PER_SECOND * steps * STEP;
    const moves = [];
    const pattern = new RegExp(`(\\d{1,7})([${letters}])`, 'y');
    let at = 0;
    while (pattern.lastIndex < actions.length) {
      const found = pattern.exec(actions);
      if (!found || moves.length >= limit) return null;
      at += Number(found[1]);
      if (at > steps) return null;
      moves.push([at, found[2]]);
    }
    return { steps, actions: moves };
  }

  async function replay(seed, { steps, actions }) {
    const run = new Rules(1, 1, () => {}, seed);
    let next = 0, cpu = 0;
    while (run.tick < steps && run.state !== 'ended') {
      const began = performance.now();
      do {
        const stop = Math.min(steps, run.tick + 500);
        while (run.tick < stop && run.state !== 'ended') {
          for (; next < actions.length && actions[next][0] === run.tick; next++) {
            const move = actions[next][1];
            if (call[move]) call[move](run); else run.act(move);
          }
          run.update(STEP);
        }
      } while (run.tick < steps && run.state !== 'ended' && performance.now() - began < SLICE_MS);
      cpu += performance.now() - began;
      if (cpu > MAX_CPU_MS) throw Object.assign(new Error('não deu para conferir a partida agora, tente de novo'), { status: 503 });
      await new Promise(resolve => setImmediate(resolve));
    }
    return { score: run.score, deliveries: run.deliveries, steps: run.tick };
  }

  return { VERSION, STEP, parseRun, replay };
}

// By game. Every other game is worth what the browser says, within the limits of lib/validation.js.
module.exports = {
  runner: createReplay('pizza-runner.js', 'RunnerRules', 'LRJDTN', { N: run => run.nextStage() }),
  skate: createReplay('skate-rules.js', 'SkateRules', 'JDT')
};
