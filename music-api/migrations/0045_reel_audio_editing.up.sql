ALTER TABLE reels
    ADD COLUMN music_start_ms BIGINT,
    ADD COLUMN music_end_ms BIGINT,
    ADD COLUMN music_volume DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    ADD COLUMN original_audio_volume DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    ADD COLUMN original_audio_muted BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE reels
    ADD CONSTRAINT reels_music_start_ms_nonnegative
        CHECK (
            music_start_ms IS NULL
            OR music_start_ms >= 0
        ),

    ADD CONSTRAINT reels_music_end_ms_nonnegative
        CHECK (
            music_end_ms IS NULL
            OR music_end_ms >= 0
        ),

    ADD CONSTRAINT reels_music_trim_window_valid
        CHECK (
            (
                music_start_ms IS NULL
                AND music_end_ms IS NULL
            )
            OR
            (
                music_id IS NOT NULL
                AND music_start_ms IS NOT NULL
                AND music_end_ms IS NOT NULL
                AND music_end_ms > music_start_ms
            )
        ),

    ADD CONSTRAINT reels_music_volume_range
        CHECK (
            music_volume >= 0.0
            AND music_volume <= 1.0
        ),

    ADD CONSTRAINT reels_original_audio_volume_range
        CHECK (
            original_audio_volume >= 0.0
            AND original_audio_volume <= 1.0
        );
