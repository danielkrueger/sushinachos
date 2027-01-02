'use strict';

// Shared score/name validation, used by the legacy POST /api/ranking and by POST /api/plays.

const GAMES = new Set(['catcher', 'runner', 'ninja', 'skate']);
// Games the server replays (lib/runner-replay.js): their score never comes from the browser.
const REPLAYED = new Set(['runner', 'skate']);

// Catcher and ninja: generous ceilings, rate (points/second of real play) plus a flat cushion for
// fast starts, capped by an absolute sanity ceiling. The replayed games have none.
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

// Body of POST /api/plays for catcher and ninja. The others send their moves: see runner-replay.
function validatePlayInput(value) {
  const play = parsePlay(value);
  return play && !REPLAYED.has(play.game) ? play : null;
}

// Why a play could not have happened in the `elapsed` seconds the server measured, or null.
// The score of a replayed game is not here: it comes from the replay.
function playProblem({ game, score, duration }, elapsed) {
  if (duration > elapsed + CLOCK_TOLERANCE) return 'duração inválida';
  if (!REPLAYED.has(game) && score > scoreCap(game, Math.min(duration, elapsed))) return 'pontuação inválida';
  return null;
}

module.exports = {
  GAMES, SCORE_LIMITS, MAX_DURATION, CLOCK_TOLERANCE, NAME_PATTERN,
  scoreCap, normalizePlayerName, validateEntry, validatePlayInput, playProblem
};
