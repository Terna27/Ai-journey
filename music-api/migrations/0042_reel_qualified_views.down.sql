BEGIN;

DROP INDEX IF EXISTS idx_reel_view_sessions_qualified;

ALTER TABLE reel_view_sessions
    DROP COLUMN IF EXISTS qualified_at,
    DROP COLUMN IF EXISTS counted_view;

COMMIT;
