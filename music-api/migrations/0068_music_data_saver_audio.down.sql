DROP INDEX IF EXISTS idx_music_data_saver_pending;
DROP TRIGGER IF EXISTS trg_music_invalidate_data_saver ON music;
DROP FUNCTION IF EXISTS invalidate_music_data_saver_on_audio_change();

ALTER TABLE music
    DROP COLUMN IF EXISTS data_saver_updated_at,
    DROP COLUMN IF EXISTS data_saver_audio_size_bytes,
    DROP COLUMN IF EXISTS audio_size_bytes,
    DROP COLUMN IF EXISTS data_saver_status,
    DROP COLUMN IF EXISTS data_saver_source_audio_public_id,
    DROP COLUMN IF EXISTS data_saver_source_audio_url,
    DROP COLUMN IF EXISTS data_saver_audio_public_id,
    DROP COLUMN IF EXISTS data_saver_audio_url;
