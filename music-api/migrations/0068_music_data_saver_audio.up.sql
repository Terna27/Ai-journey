-- Add optional Data Saver audio stream metadata to music tracks.
ALTER TABLE music
    ADD COLUMN IF NOT EXISTS data_saver_audio_url TEXT,
    ADD COLUMN IF NOT EXISTS data_saver_audio_public_id TEXT,
    ADD COLUMN IF NOT EXISTS data_saver_source_audio_url TEXT,
    ADD COLUMN IF NOT EXISTS data_saver_source_audio_public_id TEXT,
    ADD COLUMN IF NOT EXISTS data_saver_status TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS audio_size_bytes BIGINT,
    ADD COLUMN IF NOT EXISTS data_saver_audio_size_bytes BIGINT,
    ADD COLUMN IF NOT EXISTS data_saver_updated_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION invalidate_music_data_saver_on_audio_change()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.audio_url IS DISTINCT FROM OLD.audio_url
       OR NEW.audio_public_id IS DISTINCT FROM OLD.audio_public_id THEN
        IF COALESCE(BTRIM(OLD.data_saver_audio_public_id), '') <> ''
           AND to_regclass('music_media_cleanup') IS NOT NULL THEN
            INSERT INTO music_media_cleanup (object_key, resource_type)
            VALUES (OLD.data_saver_audio_public_id, 'video')
            ON CONFLICT (object_key) DO NOTHING;
        END IF;

        NEW.data_saver_audio_url := NULL;
        NEW.data_saver_audio_public_id := NULL;
        NEW.data_saver_source_audio_url := NULL;
        NEW.data_saver_source_audio_public_id := NULL;
        NEW.data_saver_status := '';
        NEW.audio_size_bytes := NULL;
        NEW.data_saver_audio_size_bytes := NULL;
        NEW.data_saver_updated_at := NULL;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_music_invalidate_data_saver ON music;

CREATE TRIGGER trg_music_invalidate_data_saver
    BEFORE UPDATE ON music
    FOR EACH ROW
    EXECUTE FUNCTION invalidate_music_data_saver_on_audio_change();

CREATE INDEX IF NOT EXISTS idx_music_data_saver_pending
    ON music (id)
    WHERE NULLIF(BTRIM(audio_url), '') IS NOT NULL
      AND (
          data_saver_status = ''
          OR COALESCE(data_saver_source_audio_url, '') <> COALESCE(audio_url, '')
          OR COALESCE(data_saver_source_audio_public_id, '') <> COALESCE(audio_public_id, '')
      );
