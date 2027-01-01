-- One-time code given at the counter to get back into a registration, and the number of the access
-- in force: tokens of earlier accesses stop working. Runs on every boot, so it must be safe to run again.
ALTER TABLE players ADD COLUMN IF NOT EXISTS recovery_hash VARCHAR(64);
ALTER TABLE players ADD COLUMN IF NOT EXISTS recovery_expires_at TIMESTAMPTZ;
ALTER TABLE players ADD COLUMN IF NOT EXISTS recovery_tries SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN IF NOT EXISTS access_version INTEGER NOT NULL DEFAULT 0;
