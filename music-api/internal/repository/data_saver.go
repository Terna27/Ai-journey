package repository

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// DataSaverTrackState represents a track's source audio and current Data Saver variant state.
type DataSaverTrackState struct {
	ID                         int
	SongTitle                  string
	AudioURL                   string
	AudioPublicID              string
	DataSaverAudioURL          string
	DataSaverAudioPublicID     string
	DataSaverSourceAudioURL    string
	DataSaverSourcePublicID    string
	DataSaverStatus            string
	AudioSizeBytes             *int64
	DataSaverAudioSizeBytes    *int64
	DataSaverUpdatedAt         *time.Time
}

// DataSaverVariantUpdate records the result of generating (or skipping) a track's Data Saver variant.
type DataSaverVariantUpdate struct {
	TrackID                    int
	SourceAudioURL             string
	SourceAudioPublicID        string
	DataSaverAudioURL          string
	DataSaverAudioPublicID     string
	Status                     string
	AudioSizeBytes             int64
	DataSaverAudioSizeBytes    int64
}

type DataSaverRepository struct {
	DB *pgxpool.Pool
}

func NewDataSaverRepository(db *pgxpool.Pool) *DataSaverRepository {
	return &DataSaverRepository{DB: db}
}

// NeedsProcessing reports whether this track needs Data Saver generation when force is false.
func (t DataSaverTrackState) NeedsProcessing(force bool) bool {
	if t.AudioURL == "" {
		return false
	}
	if force {
		return true
	}
	sourceMatches := t.DataSaverSourceAudioURL == t.AudioURL &&
		t.DataSaverSourcePublicID == t.AudioPublicID
	if !sourceMatches {
		return true
	}
	switch t.DataSaverStatus {
	case "ready":
		return t.DataSaverAudioURL == ""
	case "skipped":
		return false
	default:
		return true
	}
}

func (r *DataSaverRepository) GetTrack(ctx context.Context, trackID int) (DataSaverTrackState, error) {
	query := `
		SELECT
			id,
			song_title,
			COALESCE(audio_url, ''),
			COALESCE(audio_public_id, ''),
			COALESCE(data_saver_audio_url, ''),
			COALESCE(data_saver_audio_public_id, ''),
			COALESCE(data_saver_source_audio_url, ''),
			COALESCE(data_saver_source_audio_public_id, ''),
			COALESCE(data_saver_status, ''),
			audio_size_bytes,
			data_saver_audio_size_bytes,
			data_saver_updated_at
		FROM music
		WHERE id = $1
	`
	var state DataSaverTrackState
	err := r.DB.QueryRow(ctx, query, trackID).Scan(
		&state.ID,
		&state.SongTitle,
		&state.AudioURL,
		&state.AudioPublicID,
		&state.DataSaverAudioURL,
		&state.DataSaverAudioPublicID,
		&state.DataSaverSourceAudioURL,
		&state.DataSaverSourcePublicID,
		&state.DataSaverStatus,
		&state.AudioSizeBytes,
		&state.DataSaverAudioSizeBytes,
		&state.DataSaverUpdatedAt,
	)
	return state, err
}

// ListCandidateTracks returns tracks eligible for Data Saver processing in ascending ID order.
func (r *DataSaverRepository) ListCandidateTracks(
	ctx context.Context,
	trackID int,
	limit int,
	force bool,
) ([]DataSaverTrackState, error) {
	if trackID > 0 {
		state, err := r.GetTrack(ctx, trackID)
		if err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return []DataSaverTrackState{}, nil
			}
			return nil, err
		}
		if state.AudioURL == "" {
			return []DataSaverTrackState{}, nil
		}
		return []DataSaverTrackState{state}, nil
	}

	if limit <= 0 {
		limit = 500
	}

	query := `
		SELECT
			id,
			song_title,
			COALESCE(audio_url, ''),
			COALESCE(audio_public_id, ''),
			COALESCE(data_saver_audio_url, ''),
			COALESCE(data_saver_audio_public_id, ''),
			COALESCE(data_saver_source_audio_url, ''),
			COALESCE(data_saver_source_audio_public_id, ''),
			COALESCE(data_saver_status, ''),
			audio_size_bytes,
			data_saver_audio_size_bytes,
			data_saver_updated_at
		FROM music
		WHERE NULLIF(BTRIM(audio_url), '') IS NOT NULL
		  AND (
			$1::boolean
			OR COALESCE(data_saver_source_audio_url, '') <> COALESCE(audio_url, '')
			OR COALESCE(data_saver_source_audio_public_id, '') <> COALESCE(audio_public_id, '')
			OR data_saver_status NOT IN ('ready', 'skipped')
			OR (data_saver_status = 'ready' AND COALESCE(data_saver_audio_url, '') = '')
		  )
		ORDER BY id ASC
		LIMIT $2
	`
	rows, err := r.DB.Query(ctx, query, force, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	tracks := make([]DataSaverTrackState, 0)
	for rows.Next() {
		var state DataSaverTrackState
		if err := rows.Scan(
			&state.ID,
			&state.SongTitle,
			&state.AudioURL,
			&state.AudioPublicID,
			&state.DataSaverAudioURL,
			&state.DataSaverAudioPublicID,
			&state.DataSaverSourceAudioURL,
			&state.DataSaverSourcePublicID,
			&state.DataSaverStatus,
			&state.AudioSizeBytes,
			&state.DataSaverAudioSizeBytes,
			&state.DataSaverUpdatedAt,
		); err != nil {
			return nil, err
		}
		tracks = append(tracks, state)
	}
	return tracks, rows.Err()
}

// SaveVariant atomically stores a generated or skipped Data Saver state only if the
// track's source audio still matches the snapshot that was transcoded.
func (r *DataSaverRepository) SaveVariant(
	ctx context.Context,
	update DataSaverVariantUpdate,
) (applied bool, supersededPublicID string, err error) {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return false, "", err
	}
	defer tx.Rollback(ctx)

	var currentURL, currentPublicID, oldVariantPublicID string
	err = tx.QueryRow(ctx, `
		SELECT
			COALESCE(audio_url, ''),
			COALESCE(audio_public_id, ''),
			COALESCE(data_saver_audio_public_id, '')
		FROM music
		WHERE id = $1
		FOR UPDATE
	`, update.TrackID).Scan(&currentURL, &currentPublicID, &oldVariantPublicID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return false, "", nil
		}
		return false, "", err
	}

	// If the original audio was replaced while transcoding, discard this variant.
	if currentURL != update.SourceAudioURL || currentPublicID != update.SourceAudioPublicID {
		return false, "", nil
	}

	var variantSizeArg any
	if update.DataSaverAudioSizeBytes > 0 {
		variantSizeArg = update.DataSaverAudioSizeBytes
	}
	var origSizeArg any
	if update.AudioSizeBytes > 0 {
		origSizeArg = update.AudioSizeBytes
	}

	_, err = tx.Exec(ctx, `
		UPDATE music
		SET
			data_saver_audio_url = NULLIF($2, ''),
			data_saver_audio_public_id = NULLIF($3, ''),
			data_saver_source_audio_url = $4,
			data_saver_source_audio_public_id = $5,
			data_saver_status = $6,
			audio_size_bytes = $7,
			data_saver_audio_size_bytes = $8,
			data_saver_updated_at = NOW()
		WHERE id = $1
	`,
		update.TrackID,
		update.DataSaverAudioURL,
		update.DataSaverAudioPublicID,
		update.SourceAudioURL,
		update.SourceAudioPublicID,
		update.Status,
		origSizeArg,
		variantSizeArg,
	)
	if err != nil {
		return false, "", err
	}

	if err := tx.Commit(ctx); err != nil {
		return false, "", err
	}

	if oldVariantPublicID != "" && oldVariantPublicID != update.DataSaverAudioPublicID {
		return true, oldVariantPublicID, nil
	}
	return true, "", nil
}
