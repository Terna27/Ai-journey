ALTER TABLE home_promotions
    ADD COLUMN IF NOT EXISTS video_public_id TEXT,
    ADD COLUMN IF NOT EXISTS poster_public_id TEXT;
