BEGIN;
CREATE TABLE IF NOT EXISTS music_media_cleanup (
    id BIGSERIAL PRIMARY KEY,
    object_key TEXT NOT NULL UNIQUE CHECK (object_key <> ''),
    resource_type TEXT NOT NULL CHECK (resource_type IN ('image', 'video')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
COMMIT;
