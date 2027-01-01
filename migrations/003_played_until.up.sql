-- Until when the time of this player is already taken by recorded plays. Lets the server refuse
-- plays of one registration that overlap. Runs on every boot, so it must be safe to run again.
ALTER TABLE players ADD COLUMN IF NOT EXISTS played_until TIMESTAMPTZ;
