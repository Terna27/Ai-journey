ALTER TABLE platform_settings
    ADD COLUMN IF NOT EXISTS favicon_url TEXT,
    ADD COLUMN IF NOT EXISTS favicon_public_id TEXT;

ALTER TABLE platform_settings
    DROP CONSTRAINT IF EXISTS platform_settings_favicon_pair_check;

ALTER TABLE platform_settings
    ADD CONSTRAINT platform_settings_favicon_pair_check
        CHECK (
            (favicon_url IS NULL AND favicon_public_id IS NULL)
            OR
            (favicon_url IS NOT NULL AND favicon_public_id IS NOT NULL)
        );
