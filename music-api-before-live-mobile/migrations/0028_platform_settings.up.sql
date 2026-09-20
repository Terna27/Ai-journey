CREATE TABLE platform_settings (
    id SMALLINT PRIMARY KEY DEFAULT 1
        CHECK (id = 1),

    platform_name VARCHAR(80) NOT NULL
        DEFAULT 'Salem-X'
        CHECK (
            length(btrim(platform_name)) BETWEEN 1 AND 80
        ),

    logo_url TEXT,
    logo_public_id TEXT,

    updated_by BIGINT REFERENCES users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT platform_settings_logo_pair_check
        CHECK (
            (logo_url IS NULL AND logo_public_id IS NULL)
            OR
            (logo_url IS NOT NULL AND logo_public_id IS NOT NULL)
        )
);

INSERT INTO platform_settings (
    id,
    platform_name
)
VALUES (
    1,
    'Salem-X'
)
ON CONFLICT (id) DO NOTHING;
