DROP INDEX IF EXISTS idx_track_lyrics_type;
DROP INDEX IF EXISTS idx_track_lyrics_language_code;
DROP INDEX IF EXISTS idx_track_lyrics_status;

ALTER TABLE track_lyrics
    DROP CONSTRAINT IF EXISTS track_lyrics_publication_consistent,
    DROP CONSTRAINT IF EXISTS track_lyrics_content_matches_type,
    DROP CONSTRAINT IF EXISTS track_lyrics_language_code_valid,
    DROP CONSTRAINT IF EXISTS track_lyrics_source_valid,
    DROP CONSTRAINT IF EXISTS track_lyrics_status_valid,
    DROP CONSTRAINT IF EXISTS track_lyrics_type_valid;

ALTER TABLE track_lyrics
    DROP COLUMN IF EXISTS published_at,
    DROP COLUMN IF EXISTS rights_confirmed,
    DROP COLUMN IF EXISTS source,
    DROP COLUMN IF EXISTS status,
    DROP COLUMN IF EXISTS language_code,
    DROP COLUMN IF EXISTS lyrics_type;
