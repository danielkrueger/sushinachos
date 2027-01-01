ALTER TABLE players DROP COLUMN IF EXISTS access_version;
ALTER TABLE players DROP COLUMN IF EXISTS recovery_tries;
ALTER TABLE players DROP COLUMN IF EXISTS recovery_expires_at;
ALTER TABLE players DROP COLUMN IF EXISTS recovery_hash;
