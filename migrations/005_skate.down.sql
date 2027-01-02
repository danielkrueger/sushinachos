-- NOT VALID: the skate plays and campaigns already recorded stay where they are; only new ones are refused.
ALTER TABLE campaigns DROP CONSTRAINT IF EXISTS campaigns_game_check;
ALTER TABLE campaigns ADD CONSTRAINT campaigns_game_check CHECK (game IN ('catcher', 'runner', 'ninja')) NOT VALID;
ALTER TABLE plays DROP CONSTRAINT IF EXISTS plays_game_check;
ALTER TABLE plays ADD CONSTRAINT plays_game_check CHECK (game IN ('catcher', 'runner', 'ninja')) NOT VALID;
