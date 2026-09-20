package repository

import (
	"context"
	"encoding/json"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type LyricsRepository struct {
	DB *pgxpool.Pool
}

func NewLyricsRepository(
	db *pgxpool.Pool,
) *LyricsRepository {
	return &LyricsRepository{
		DB: db,
	}
}

// GetByMusicID returns the lyrics record for one track.
//
// Public visibility rules will be introduced through a
// dedicated published-read path in the lifecycle step.
// Keeping this method unchanged semantically preserves the
// current application while the migration is rolled out.
func (r *LyricsRepository) GetByMusicID(
	ctx context.Context,
	musicID int,
) (models.TrackLyrics, error) {
	query := `
		SELECT
			music_id,
			lyrics_type,
			language_code,
			status,
			source,
			rights_confirmed,
			published_at,
			plain_lyrics,
			synced_lines,
			created_at,
			updated_at
		FROM track_lyrics
		WHERE music_id = $1
	`

	return scanTrackLyrics(
		r.DB.QueryRow(
			ctx,
			query,
			musicID,
		),
	)
}

// UpsertOwned creates or replaces lyrics only when the
// supplied music track belongs to artistID.
//
// Ownership enforcement is deliberately inside the SQL
// mutation itself rather than being a separate pre-check.
func (r *LyricsRepository) UpsertOwned(
	ctx context.Context,
	musicID int,
	artistID int,
	lyricsType models.LyricsType,
	languageCode string,
	plainLyrics string,
	syncedLines []models.LyricLine,
) (models.TrackLyrics, error) {
	syncedJSON, err := json.Marshal(
		syncedLines,
	)
	if err != nil {
		return models.TrackLyrics{}, err
	}

	query := `
		INSERT INTO track_lyrics (
			music_id,
			lyrics_type,
			language_code,
			status,
			source,
			rights_confirmed,
			published_at,
			plain_lyrics,
			synced_lines
		)
		SELECT
			m.id,
			$3,
			$4,
			'DRAFT',
			'ARTIST',
			FALSE,
			NULL,
			$5,
			$6::jsonb
		FROM music AS m
		WHERE m.id = $1
		  AND m.artist_id = $2

		ON CONFLICT (music_id)
		DO UPDATE SET
			lyrics_type = EXCLUDED.lyrics_type,
			language_code = EXCLUDED.language_code,
			status = 'DRAFT',
			source = 'ARTIST',
			rights_confirmed = FALSE,
			published_at = NULL,
			plain_lyrics = EXCLUDED.plain_lyrics,
			synced_lines = EXCLUDED.synced_lines,
			updated_at = now()

		RETURNING
			music_id,
			lyrics_type,
			language_code,
			status,
			source,
			rights_confirmed,
			published_at,
			plain_lyrics,
			synced_lines,
			created_at,
			updated_at
	`

	return scanTrackLyrics(
		r.DB.QueryRow(
			ctx,
			query,
			musicID,
			artistID,
			lyricsType,
			languageCode,
			plainLyrics,
			syncedJSON,
		),
	)
}

// DeleteOwned removes lyrics only when the underlying
// track belongs to artistID.
//
// A non-owner receives the same no-row result as a
// nonexistent resource so ownership information is not
// leaked.
func (r *LyricsRepository) DeleteOwned(
	ctx context.Context,
	musicID int,
	artistID int,
) error {
	query := `
		DELETE FROM track_lyrics AS lyrics
		USING music AS m
		WHERE lyrics.music_id = $1
		  AND m.id = lyrics.music_id
		  AND m.artist_id = $2
	`

	result, err := r.DB.Exec(
		ctx,
		query,
		musicID,
		artistID,
	)
	if err != nil {
		return err
	}

	if result.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}

	return nil
}

type trackLyricsRow interface {
	Scan(dest ...any) error
}

func scanTrackLyrics(
	row trackLyricsRow,
) (models.TrackLyrics, error) {
	var lyrics models.TrackLyrics

	var syncedJSON []byte

	err := row.Scan(
		&lyrics.MusicID,
		&lyrics.LyricsType,
		&lyrics.LanguageCode,
		&lyrics.Status,
		&lyrics.Source,
		&lyrics.RightsConfirmed,
		&lyrics.PublishedAt,
		&lyrics.PlainLyrics,
		&syncedJSON,
		&lyrics.CreatedAt,
		&lyrics.UpdatedAt,
	)
	if err != nil {
		return models.TrackLyrics{}, err
	}

	if len(syncedJSON) == 0 {
		lyrics.SyncedLines =
			[]models.LyricLine{}

		return lyrics, nil
	}

	if err := json.Unmarshal(
		syncedJSON,
		&lyrics.SyncedLines,
	); err != nil {
		return models.TrackLyrics{}, err
	}

	if lyrics.SyncedLines == nil {
		lyrics.SyncedLines =
			[]models.LyricLine{}
	}

	return lyrics, nil
}
