-- 0020_content_moderation.up.sql
--
-- Phase 4.3: reversible content moderation.
--
-- Adds a moderation flag to every publicly visible content type:
-- music, releases, artists, podcasts, and podcast episodes.
--
-- Design notes:
--   * Moderation is REVERSIBLE by design. Hiding content sets the
--     flag; restoring clears it. Rows are never deleted, so creator
--     ownership and history are fully preserved.
--   * The flag is a plain boolean rather than a status enum: each
--     content type already has its own lifecycle status
--     (is_published, podcast status DRAFT/PUBLISHED/...), and
--     moderation is an orthogonal, admin-controlled layer on top.
--   * Public queries filter hidden content with `NOT is_moderated`.
--     Owner ("my content") queries intentionally do NOT filter, so
--     creators can still see and manage their hidden content.

BEGIN;

ALTER TABLE music
ADD COLUMN IF NOT EXISTS is_moderated BOOLEAN NOT NULL
    DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS moderation_reason TEXT;

ALTER TABLE releases
ADD COLUMN IF NOT EXISTS is_moderated BOOLEAN NOT NULL
    DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS moderation_reason TEXT;

ALTER TABLE artists
ADD COLUMN IF NOT EXISTS is_moderated BOOLEAN NOT NULL
    DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS moderation_reason TEXT;

ALTER TABLE podcasts
ADD COLUMN IF NOT EXISTS is_moderated BOOLEAN NOT NULL
    DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS moderation_reason TEXT;

ALTER TABLE podcast_episodes
ADD COLUMN IF NOT EXISTS is_moderated BOOLEAN NOT NULL
    DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS moderation_reason TEXT;

-- Partial indexes keep the public-query filters cheap on large
-- tables: almost every row is expected to be unmoderated.
CREATE INDEX IF NOT EXISTS idx_music_is_moderated
ON music (is_moderated)
WHERE is_moderated;

CREATE INDEX IF NOT EXISTS idx_releases_is_moderated
ON releases (is_moderated)
WHERE is_moderated;

CREATE INDEX IF NOT EXISTS idx_artists_is_moderated
ON artists (is_moderated)
WHERE is_moderated;

CREATE INDEX IF NOT EXISTS idx_podcasts_is_moderated
ON podcasts (is_moderated)
WHERE is_moderated;

CREATE INDEX IF NOT EXISTS idx_podcast_episodes_is_moderated
ON podcast_episodes (is_moderated)
WHERE is_moderated;

COMMIT;
