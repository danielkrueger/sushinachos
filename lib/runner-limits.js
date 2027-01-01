'use strict';

// Physical limits of the delivery run, read from the game's own rules (js/pizza-runner.js) so that
// they follow any change made there: how far, how many points and how many deliveries a given time
// allows. Nothing here is a guess about skill: the reference is a run without a single mistake,
// with the turbo used the instant it recharges and the pepper of every stage.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'pizza-runner.js'), 'utf8');
const RunnerRules = vm.runInNewContext(source + ';RunnerRules', {});

const STEP = 1 / 20;
const STAGE_BONUS = 100;
// Room for what the reference run does not cover: frame rate, best moment for the pepper, rounding.
const TIME_MARGIN = 1.03;
const TIME_SLACK = 0.5; // seconds

// The reference run, extended on demand: points[i] is the most a run of i steps can be worth and
// deliveredAt[n - 1] is the earliest second of the n-th delivery.
const run = new RunnerRules(1, 1, null);
run.spawnRow = () => { run.spawnTimer = Infinity; }; // empty track; coins are counted by the meter
const points = [0];
const deliveredAt = [];
let pepperStage = -1;

function advance() {
  if (run.state === 'delivery') run.nextStage();
  if (run.state === 'playing') {
    if (run.turboTime <= 0 && pepperStage !== run.stage && run.distance - run.stageStart >= run.stageLength() * 0.6) {
      pepperStage = run.stage;
      run.pepperTime = 4;
    }
    run.turbo();
  }
  run.update(STEP);
  const meters = Math.min(run.distance, run.stageStart + run.stageLength()) - run.coasted;
  points.push(meters / 10 + maxCoinPoints(meters) + run.deliveryBonus);
  if (run.deliveries > deliveredAt.length) deliveredAt.push(points.length * STEP);
}

// Most points in coins that `meters` of track can offer, whichever is lower:
// - the luckiest layout spawnRow can draw: 3 easy sections (5 coins every 52 m) and the shortest
//   challenge (3 rows of 3 coins in 161 m), i.e. 24 coins of 5 points every 317 m;
// - the average of 20,000 drawn tracks (0.28 per meter in the richest stage) plus 6 standard
//   deviations (0.35 per square root of a meter) and 30 points for a track cut in the middle.
function maxCoinPoints(meters) {
  return Math.min(meters * 24 * 5 / 317, meters * 0.28 + 6 * 0.35 * Math.sqrt(meters) + 30);
}

function withMargin(seconds) {
  return Math.max(0, seconds) * TIME_MARGIN + TIME_SLACK;
}

function maxScore(seconds) {
  const steps = Math.ceil(withMargin(seconds) / STEP);
  while (points.length <= steps) advance();
  return Math.floor(points[steps]);
}

function minSecondsFor(deliveries) {
  if (deliveries <= 0) return 0;
  while (deliveredAt.length < deliveries) advance();
  return Math.max(0, (deliveredAt[deliveries - 1] - TIME_SLACK) / TIME_MARGIN);
}

function metersOfStages(count) {
  let meters = 0;
  for (let stage = 0; stage < count; stage++) meters += RunnerRules.prototype.stageLength.call({ stage });
  return meters;
}

// Scores compatible with a number of deliveries. Only even stages deliver, so after n deliveries
// 2n - 1 stages are complete, and the run ended at most on arrival at the next delivery.
function scoreRange(deliveries) {
  const done = Math.max(0, 2 * deliveries - 1);
  const reachable = 2 * deliveries + 1;
  return {
    min: Math.floor(metersOfStages(done) / 10) + done * STAGE_BONUS,
    max: Math.floor(metersOfStages(reachable) / 10 + maxCoinPoints(metersOfStages(reachable))) + reachable * STAGE_BONUS
  };
}

module.exports = { RunnerRules, maxCoinPoints, maxScore, minSecondsFor, scoreRange };
