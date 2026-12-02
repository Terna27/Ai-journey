BEGIN;

ALTER TABLE reels
    DROP COLUMN IF EXISTS render_attempts,
    DROP COLUMN IF EXISTS render_error;

ALTER TABLE music
    DROP COLUMN IF EXISTS allow_reels_sync;

COMMIT;
