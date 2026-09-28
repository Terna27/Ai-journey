ALTER TABLE reels
    DROP CONSTRAINT IF EXISTS reels_original_audio_volume_range,
    DROP CONSTRAINT IF EXISTS reels_music_volume_range,
    DROP CONSTRAINT IF EXISTS reels_music_trim_window_valid,
    DROP CONSTRAINT IF EXISTS reels_music_end_ms_nonnegative,
    DROP CONSTRAINT IF EXISTS reels_music_start_ms_nonnegative;

ALTER TABLE reels
    DROP COLUMN IF EXISTS original_audio_muted,
    DROP COLUMN IF EXISTS original_audio_volume,
    DROP COLUMN IF EXISTS music_volume,
    DROP COLUMN IF EXISTS music_end_ms,
    DROP COLUMN IF EXISTS music_start_ms;
