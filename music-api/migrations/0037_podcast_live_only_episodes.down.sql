BEGIN;

DROP INDEX IF EXISTS idx_podcast_episodes_live_only;

ALTER TABLE podcast_episodes
DROP COLUMN IF EXISTS is_live_only;

COMMIT;
