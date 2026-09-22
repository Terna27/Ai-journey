BEGIN;

CREATE TABLE reels (
    id BIGSERIAL PRIMARY KEY,

    /*
     * Every reel belongs to the user who created it.
     *
     * An artist profile is optional because Salem-X may later
     * allow ordinary listeners, podcasters, admins and other
     * creator types to publish reels.
     */
    creator_user_id BIGINT NOT NULL
        REFERENCES users(id)
        ON DELETE RESTRICT,

    artist_id BIGINT
        REFERENCES artists(id)
        ON DELETE SET NULL,

    /*
     * Primary reel media.
     *
     * video_url will initially point to the playable reel asset.
     * Later the upload/transcoding pipeline can populate it after
     * processing by FFmpeg / Cloudflare.
     */
    video_url TEXT NOT NULL,

    poster_url TEXT,

    caption TEXT,

    /*
     * Optional Salem-X content relationships.
     *
     * A reel may promote a music track, podcast episode,
     * live podcast session, or simply exist independently.
     */
    music_id BIGINT
        REFERENCES music(id)
        ON DELETE SET NULL,

    podcast_episode_id BIGINT
        REFERENCES podcast_episodes(id)
        ON DELETE SET NULL,

    live_session_id UUID
        REFERENCES podcast_live_sessions(id)
        ON DELETE SET NULL,

    /*
     * Milliseconds are used throughout the platform so future
     * analytics and offline playback can use integer arithmetic.
     */
    duration_ms BIGINT NOT NULL DEFAULT 0
        CHECK (duration_ms >= 0),

    /*
     * Visibility controls who may receive the reel.
     */
    visibility VARCHAR(20) NOT NULL DEFAULT 'PUBLIC'
        CHECK (
            visibility IN (
                'PUBLIC',
                'FOLLOWERS',
                'PRIVATE'
            )
        ),

    /*
     * Processing status is separate from moderation.
     *
     * A technically-ready video may still be awaiting moderation.
     */
    processing_status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (
            processing_status IN (
                'PENDING',
                'PROCESSING',
                'READY',
                'FAILED'
            )
        ),

    moderation_status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (
            moderation_status IN (
                'PENDING',
                'APPROVED',
                'REJECTED',
                'BLOCKED'
            )
        ),

    /*
     * published_at remains nullable until the reel is actually
     * eligible for the public feed.
     */
    published_at TIMESTAMPTZ,

    /*
     * Denormalized counters provide fast feed rendering.
     *
     * Authoritative interaction rows will be added in later
     * migrations.
     */
    view_count BIGINT NOT NULL DEFAULT 0
        CHECK (view_count >= 0),

    like_count BIGINT NOT NULL DEFAULT 0
        CHECK (like_count >= 0),

    comment_count BIGINT NOT NULL DEFAULT 0
        CHECK (comment_count >= 0),

    save_count BIGINT NOT NULL DEFAULT 0
        CHECK (save_count >= 0),

    share_count BIGINT NOT NULL DEFAULT 0
        CHECK (share_count >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    /*
     * Soft deletion is important for moderation, analytics,
     * copyright disputes and audit history.
     */
    deleted_at TIMESTAMPTZ,

    CONSTRAINT reels_caption_length
        CHECK (
            caption IS NULL
            OR char_length(caption) <= 2200
        ),

    /*
     * Once published, the reel should already be in a usable
     * technical state.
     */
    CONSTRAINT reels_published_requires_ready
        CHECK (
            published_at IS NULL
            OR processing_status = 'READY'
        )
);

CREATE INDEX idx_reels_creator_user
    ON reels (creator_user_id, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_reels_artist
    ON reels (artist_id, created_at DESC)
    WHERE artist_id IS NOT NULL
      AND deleted_at IS NULL;

CREATE INDEX idx_reels_music
    ON reels (music_id, created_at DESC)
    WHERE music_id IS NOT NULL
      AND deleted_at IS NULL;

CREATE INDEX idx_reels_podcast_episode
    ON reels (podcast_episode_id, created_at DESC)
    WHERE podcast_episode_id IS NOT NULL
      AND deleted_at IS NULL;

CREATE INDEX idx_reels_live_session
    ON reels (live_session_id, created_at DESC)
    WHERE live_session_id IS NOT NULL
      AND deleted_at IS NULL;

CREATE INDEX idx_reels_processing_status
    ON reels (processing_status, created_at)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_reels_moderation_status
    ON reels (moderation_status, created_at)
    WHERE deleted_at IS NULL;

CREATE INDEX idx_reels_published
    ON reels (published_at DESC, id DESC)
    WHERE visibility = 'PUBLIC'
      AND processing_status = 'READY'
      AND moderation_status = 'APPROVED'
      AND published_at IS NOT NULL
      AND deleted_at IS NULL;

COMMIT;
