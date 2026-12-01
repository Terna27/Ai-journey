ALTER TABLE platform_settings
    DROP CONSTRAINT IF EXISTS platform_settings_favicon_pair_check;

ALTER TABLE platform_settings
    DROP COLUMN IF EXISTS favicon_public_id,
    DROP COLUMN IF EXISTS favicon_url;
