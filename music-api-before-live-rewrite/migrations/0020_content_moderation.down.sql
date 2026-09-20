-- 0020_content_moderation.down.sql
--
-- Reverts the Phase 4.3 content moderation columns.
--
-- WARNING: dropping these columns loses the moderation state.
-- Restore (unhide) moderated content deliberately before running
-- this, or the affected rows will silently reappear publicly.

BEGIN;

DROP INDEX IF EXISTS idx_podcast_episodes_is_moderated;

DROP INDEX IF EXISTS idx_podcasts_is_moderated;

DROP INDEX IF EXISTS idx_artists_is_moderated;

DROP INDEX IF EXISTS idx_releases_is_moderated;

DROP INDEX IF EXISTS idx_music_is_moderated;

ALTER TABLE podcast_episodes
DROP COLUMN IF EXISTS moderation_reason,
DROP COLUMN IF EXISTS moderated_at,
DROP COLUMN IF EXISTS is_moderated;

ALTER TABLE podcasts
DROP COLUMN IF EXISTS moderation_reason,
DROP COLUMN IF EXISTS moderated_at,
DROP COLUMN IF EXISTS is_moderated;

ALTER TABLE artists
DROP COLUMN IF EXISTS moderation_reason,
DROP COLUMN IF EXISTS moderated_at,
DROP COLUMN IF EXISTS is_moderated;

ALTER TABLE releases
DROP COLUMN IF EXISTS moderation_reason,
DROP COLUMN IF EXISTS moderated_at,
DROP COLUMN IF EXISTS is_moderated;

ALTER TABLE music
DROP COLUMN IF EXISTS moderation_reason,
DROP COLUMN IF EXISTS moderated_at,
DROP COLUMN IF EXISTS is_moderated;

COMMIT;
