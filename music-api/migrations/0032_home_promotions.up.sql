CREATE TABLE IF NOT EXISTS home_promotions (
    id BIGSERIAL PRIMARY KEY,

    placement TEXT NOT NULL
        CHECK (
            placement IN (
                'HOME_AFTER_NEW_MUSIC',
                'HOME_AFTER_NEW_RELEASES'
            )
        ),

    content_type TEXT NOT NULL
        CHECK (
            content_type IN (
                'MUSIC_AD',
                'PLATFORM_AD',
                'PODCAST_AD',
                'UPCOMING_PODCAST',
                'PODCAST',
                'LIVE_PODCAST'
            )
        ),

    title TEXT NOT NULL,
    subtitle TEXT,

    video_url TEXT,
    poster_url TEXT,

    target_type TEXT
        CHECK (
            target_type IS NULL OR
            target_type IN (
                'NONE',
                'ARTIST',
                'RELEASE',
                'PODCAST',
                'PODCAST_EPISODE',
                'EXTERNAL'
            )
        ),

    target_id BIGINT,
    target_url TEXT,
    cta_label TEXT,

    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,

    priority INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,

    created_by BIGINT REFERENCES users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT home_promotions_schedule_check
        CHECK (
            ends_at IS NULL OR
            starts_at IS NULL OR
            ends_at > starts_at
        )
);

CREATE INDEX IF NOT EXISTS
    idx_home_promotions_public
ON home_promotions (
    placement,
    is_active,
    priority DESC
);

CREATE INDEX IF NOT EXISTS
    idx_home_promotions_schedule
ON home_promotions (
    starts_at,
    ends_at
);

CREATE INDEX IF NOT EXISTS
    idx_home_promotions_created_at
ON home_promotions (
    created_at DESC
);
