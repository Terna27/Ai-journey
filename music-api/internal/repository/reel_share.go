package repository

import (
	"context"
	"errors"
	"strings"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrReelShareNotFound = errors.New(
	"reel is not publicly viewable",
)

type ReelShareRepository struct {
	db *pgxpool.Pool
}

func NewReelShareRepository(
	db *pgxpool.Pool,
) *ReelShareRepository {
	return &ReelShareRepository{
		db: db,
	}
}

func (r *ReelShareRepository) Record(
	ctx context.Context,
	reelID int64,
	userID int,
	shareTarget string,
) (models.ReelShareResult, error) {
	tx, err := r.db.BeginTx(
		ctx,
		pgx.TxOptions{},
	)
	if err != nil {
		return models.ReelShareResult{}, err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var publicReelExists bool

	err = tx.QueryRow(
		ctx,
		`
			SELECT EXISTS (
				SELECT 1
				FROM reels
				WHERE id = $1
				  AND visibility = 'PUBLIC'
				  AND processing_status = 'READY'
				  AND moderation_status = 'APPROVED'
				  AND published_at IS NOT NULL
				  AND published_at <= NOW()
				  AND deleted_at IS NULL
			)
		`,
		reelID,
	).Scan(
		&publicReelExists,
	)
	if err != nil {
		return models.ReelShareResult{}, err
	}

	if !publicReelExists {
		return models.ReelShareResult{},
			ErrReelShareNotFound
	}

	shareTarget = strings.TrimSpace(
		shareTarget,
	)

	var nullableTarget any

	if shareTarget != "" {
		nullableTarget = shareTarget
	}

	_, err = tx.Exec(
		ctx,
		`
			INSERT INTO reel_shares (
				reel_id,
				user_id,
				share_target
			)
			VALUES ($1, $2, $3)
		`,
		reelID,
		userID,
		nullableTarget,
	)
	if err != nil {
		return models.ReelShareResult{}, err
	}

	var result models.ReelShareResult

	err = tx.QueryRow(
		ctx,
		`
			UPDATE reels
			SET share_count = share_count + 1
			WHERE id = $1
			RETURNING share_count
		`,
		reelID,
	).Scan(
		&result.ShareCount,
	)
	if err != nil {
		return models.ReelShareResult{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.ReelShareResult{}, err
	}

	return result, nil
}
