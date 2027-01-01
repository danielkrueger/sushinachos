'use strict';

// Shared score/name validation, used by the legacy POST /api/ranking and by POST /api/plays.

const runnerLimits = require('./runner-limits');

const GAMES = new Set(['catcher', 'runner', 'ninja']);

// Catcher and ninja: generous ceilings, rate (points/second of real play) plus a flat cushion for
// fast starts, capped by an absolute sanity ceiling. The runner has physical limits of its own,
// read from the game rules in lib/runner-limits.js.
const SCORE_LIMITS = {
  // Catcher has no clock cap; max sane pace ~ golden(50)/0.4s early game. 60/s covers that with room.
  catcher: { ratePerSecond: 60, base: 400, absoluteMax: 200000 },
  // Ninja combos multiply up to 4x on waves of up to 3 items every 0.75s at high level.
  ninja: { ratePerSecond: 40, base: 400, absoluteMax: 200000 }
};
// The browser only submits once the session has lasted as long as the play (js/main.js), so the
// server clock needs room just for rounding and drift.
const CLOCK_TOLERANCE = 2; // seconds
const MAX_DURATION = 6 * 60 * 60; // 6h hard ceiling, well above any real session
const NAME_PATTERN = /^[0-9A-ZÀ-Ÿ ._-]+$/u;

function scoreCap(game, duration) {
  if (game === 'runner') return runnerLimits.maxScore(duration);
  const limit = SCORE_LIMITS[game];
  if (!limit) return 0;
  return Math.min(limit.absoluteMax, Math.floor(limit.ratePerSecond * duration) + limit.base);
}

// Same rule the ranking table has always used for player_name: trimmed, collapsed
// whitespace, uppercased in pt-BR, at most 14 chars, restricted charset.
function normalizePlayerName(value) {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').toLocaleUpperCase('pt-BR') : '';
  if (!name || name.length > 14 || !NAME_PATTERN.test(name)) return null;
  return name;
}

// Shape and ranges only. Whether the play is possible depends on the time measured by the
// server: see playProblem.
function parsePlay(value) {
  const game = typeof value.game === 'string' ? value.game.trim().toLowerCase() : '';
  const score = Number(value.score);
  const duration = Number(value.duration);
  if (!GAMES.has(game)) return null;
  if (!Number.isInteger(score) || score < 0) return null;
  if (!Number.isFinite(duration) || duration < 0 || duration > MAX_DURATION) return null;
  return { game, score, duration: Math.round(duration * 10) / 10 };
}

function validateEntry(value) {
  const play = parsePlay(value);
  const name = normalizePlayerName(value.name);
  return play && name ? { ...play, name } : null;
}

// Body of POST /api/plays: like validateEntry, plus the deliveries count (runner only).
function validatePlayInput(value) {
  const play = parsePlay(value);
  if (!play) return null;
  let deliveries = null;
  if (value.deliveries !== undefined && value.deliveries !== null) {
    deliveries = Number(value.deliveries);
    if (play.game !== 'runner' || !Number.isInteger(deliveries) || deliveries < 0) return null;
  }
  return { ...play, deliveries };
}

// Why a play could not have happened in the `elapsed` seconds the server measured, or null.
// The duration is checked first, so a made-up one never costs the server a long calculation.
// `deliveries` is undefined on the legacy ranking route (not informed) and null when a runner play
// left it out, which counts as none.
function playProblem({ game, score, duration, deliveries }, elapsed) {
  if (duration > elapsed + CLOCK_TOLERANCE) return 'duração inválida';
  const seconds = Math.min(duration, elapsed);
  if (score > scoreCap(game, seconds)) return 'pontuação inválida';
  if (game === 'runner' && deliveries !== undefined) {
    const count = deliveries || 0;
    // Cheap way out before looking for the time of an absurd number of deliveries.
    if (count * 2 > seconds / 10 + 2 || seconds < runnerLimits.minSecondsFor(count)) return 'entregas inválidas';
    const range = runnerLimits.scoreRange(count);
    if (score < range.min || score > range.max) return 'pontuação não combina com as entregas';
  }
  return null;
}

module.exports = {
  GAMES, SCORE_LIMITS, MAX_DURATION, CLOCK_TOLERANCE, NAME_PATTERN,
  scoreCap, normalizePlayerName, validateEntry, validatePlayInput, playProblem
};
