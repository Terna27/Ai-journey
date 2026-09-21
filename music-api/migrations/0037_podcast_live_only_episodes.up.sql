BEGIN;

ALTER TABLE podcast_episodes
ADD COLUMN IF NOT EXISTS is_live_only BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_podcast_episodes_live_only
ON podcast_episodes (
    podcast_id,
    is_live_only,
    status,
    created_at DESC
);

COMMIT;
