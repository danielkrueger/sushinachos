-- Accepts the skate game in plays and campaigns. Runs on every boot: each list is only changed while it does not have it.
DO $$
DECLARE
  target TEXT;
BEGIN
  FOREACH target IN ARRAY ARRAY['plays', 'campaigns'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = target::regclass AND conname = target || '_game_check' AND pg_get_constraintdef(oid) LIKE '%skate%'
    ) THEN
      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', target, target || '_game_check');
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (game IN (''catcher'', ''runner'', ''ninja'', ''skate''))', target, target || '_game_check');
    END IF;
  END LOOP;
END $$;
