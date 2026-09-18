CREATE TABLE IF NOT EXISTS platform_mood_media (
    id BIGINT PRIMARY KEY
        CHECK (id = 1),

    video_url TEXT,
    video_public_id TEXT,

    updated_by BIGINT
        REFERENCES users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW(),

    updated_at TIMESTAMPTZ
        NOT NULL
        DEFAULT NOW(),

    CONSTRAINT platform_mood_media_video_pair
    CHECK (
        (
            video_url IS NULL
            AND video_public_id IS NULL
        )
        OR
        (
            NULLIF(BTRIM(video_url), '') IS NOT NULL
            AND
            NULLIF(BTRIM(video_public_id), '') IS NOT NULL
        )
    )
);

INSERT INTO platform_mood_media (
    id
)
VALUES (1)
ON CONFLICT (id)
DO NOTHING;
