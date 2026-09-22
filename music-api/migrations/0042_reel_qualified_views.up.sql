BEGIN;

ALTER TABLE reel_view_sessions
    ADD COLUMN counted_view BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN qualified_at TIMESTAMPTZ;

--
-- Every session created before this migration already incremented
-- reels.view_count under the legacy logic.
--
-- Mark those existing sessions as counted so later progress updates
-- cannot increment the aggregate a second time.
--
UPDATE reel_view_sessions
SET
    counted_view = TRUE,
    qualified_at = created_at;

CREATE INDEX idx_reel_view_sessions_qualified
    ON reel_view_sessions (
        reel_id,
        qualified_at DESC
    )
    WHERE counted_view = TRUE;

COMMIT;
