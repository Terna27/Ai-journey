ALTER TABLE track_lyrics
    ADD COLUMN lyrics_type TEXT NOT NULL DEFAULT 'PLAIN',
    ADD COLUMN language_code TEXT NOT NULL DEFAULT 'und',
    ADD COLUMN status TEXT NOT NULL DEFAULT 'DRAFT',
    ADD COLUMN source TEXT NOT NULL DEFAULT 'ARTIST',
    ADD COLUMN rights_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN published_at TIMESTAMPTZ;

-- Preserve the meaning of all lyrics created before this migration.
--
-- Rows containing synchronized timing data are SYNCED.
-- All other existing rows contain plain lyrics because the previous
-- service rejected completely empty lyrics.
UPDATE track_lyrics
SET lyrics_type = CASE
    WHEN jsonb_array_length(synced_lines) > 0 THEN 'SYNCED'
    ELSE 'PLAIN'
END;

ALTER TABLE track_lyrics
    ADD CONSTRAINT track_lyrics_type_valid
        CHECK (
            lyrics_type IN (
                'PLAIN',
                'SYNCED',
                'INSTRUMENTAL'
            )
        ),

    ADD CONSTRAINT track_lyrics_status_valid
        CHECK (
            status IN (
                'DRAFT',
                'PUBLISHED'
            )
        ),

    ADD CONSTRAINT track_lyrics_source_valid
        CHECK (
            source IN (
                'ARTIST',
                'LABEL',
                'ADMIN',
                'IMPORT'
            )
        ),

    ADD CONSTRAINT track_lyrics_language_code_valid
        CHECK (
            char_length(language_code) BETWEEN 2 AND 35
            AND language_code ~ '^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$'
        ),

    ADD CONSTRAINT track_lyrics_content_matches_type
        CHECK (
            (
                lyrics_type = 'PLAIN'
                AND btrim(plain_lyrics) <> ''
            )
            OR
            (
                lyrics_type = 'SYNCED'
                AND jsonb_array_length(synced_lines) > 0
            )
            OR
            (
                lyrics_type = 'INSTRUMENTAL'
                AND btrim(plain_lyrics) = ''
                AND jsonb_array_length(synced_lines) = 0
            )
        ),

    ADD CONSTRAINT track_lyrics_publication_consistent
        CHECK (
            (
                status = 'DRAFT'
                AND published_at IS NULL
            )
            OR
            (
                status = 'PUBLISHED'
                AND published_at IS NOT NULL
                AND rights_confirmed = TRUE
            )
        );

CREATE INDEX idx_track_lyrics_status
    ON track_lyrics(status);

CREATE INDEX idx_track_lyrics_language_code
    ON track_lyrics(language_code);

CREATE INDEX idx_track_lyrics_type
    ON track_lyrics(lyrics_type);
