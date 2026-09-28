package repository

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"music-api/internal/models"
)

// ClaimNextPendingRender atomically claims one Reel for rendering.
//
// FOR UPDATE SKIP LOCKED allows multiple server/worker instances to run
// without rendering the same Reel simultaneously.
func (r *ReelRepository) ClaimNextPendingRender(
	ctx context.Context,
) (models.Reel, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.Reel{}, err
	}
	defer tx.Rollback(ctx)

	var id int64

	err = tx.QueryRow(
		ctx,
		`
			SELECT id
			FROM reels
			WHERE processing_status = 'PENDING'
			  AND deleted_at IS NULL
			ORDER BY created_at ASC, id ASC
			FOR UPDATE SKIP LOCKED
			LIMIT 1
		`,
	).Scan(&id)

	if err != nil {
		return models.Reel{}, err
	}

	_, err = tx.Exec(
		ctx,
		`
			UPDATE reels
			SET
				processing_status = 'PROCESSING',
				updated_at = NOW()
			WHERE id = $1
		`,
		id,
	)
	if err != nil {
		return models.Reel{}, err
	}

	query := `
		SELECT
	` + reelColumns("") + `
		FROM reels
		WHERE id = $1
		  AND deleted_at IS NULL
	`

	reel, err := scanReel(
		tx.QueryRow(
			ctx,
			query,
			id,
		),
	)
	if err != nil {
		return models.Reel{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.Reel{}, err
	}

	return reel, nil
}

func (r *ReelRepository) CompleteRender(
	ctx context.Context,
	reelID int64,
	videoURL string,
	videoPublicID string,
) error {
	tag, err := r.db.Exec(
		ctx,
		`
			UPDATE reels
			SET
				video_url = $2,
				video_public_id = $3,
				processing_status = 'READY',
				updated_at = NOW()
			WHERE id = $1
			  AND processing_status = 'PROCESSING'
			  AND deleted_at IS NULL
		`,
		reelID,
		videoURL,
		videoPublicID,
	)

	if err != nil {
		return err
	}

	if tag.RowsAffected() != 1 {
		return pgx.ErrNoRows
	}

	return nil
}

func (r *ReelRepository) FailRender(
	ctx context.Context,
	reelID int64,
) error {
	tag, err := r.db.Exec(
		ctx,
		`
			UPDATE reels
			SET
				processing_status = 'FAILED',
				updated_at = NOW()
			WHERE id = $1
			  AND processing_status IN ('PENDING', 'PROCESSING')
			  AND deleted_at IS NULL
		`,
		reelID,
	)

	if err != nil {
		return err
	}

	if tag.RowsAffected() == 0 {
		return errors.New("reel render state was not updated")
	}

	return nil
}

// RecoverInterruptedRenders makes processing restart-safe.
//
// If the API process dies while FFmpeg is running, those rows would otherwise
// remain PROCESSING forever. At startup they go back to PENDING and can be
// claimed again.
func (r *ReelRepository) RecoverInterruptedRenders(
	ctx context.Context,
) error {
	_, err := r.db.Exec(
		ctx,
		`
			UPDATE reels
			SET
				processing_status = 'PENDING',
				updated_at = NOW()
			WHERE processing_status = 'PROCESSING'
			  AND deleted_at IS NULL
		`,
	)

	return err
}
