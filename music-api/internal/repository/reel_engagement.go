package repository

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrReelEngagementNotFound = errors.New(
		"reel is not publicly available",
	)
)

type ReelEngagementState struct {
	Liked     bool  `json:"liked"`
	Saved     bool  `json:"saved"`
	LikeCount int64 `json:"like_count"`
	SaveCount int64 `json:"save_count"`
}

type ReelEngagementRepository struct {
	db *pgxpool.Pool
}

func NewReelEngagementRepository(
	db *pgxpool.Pool,
) *ReelEngagementRepository {
	return &ReelEngagementRepository{
		db: db,
	}
}

func (r *ReelEngagementRepository) Like(
	ctx context.Context,
	userID int,
	reelID int64,
) (ReelEngagementState, error) {
	return r.setLike(
		ctx,
		userID,
		reelID,
		true,
	)
}

func (r *ReelEngagementRepository) Unlike(
	ctx context.Context,
	userID int,
	reelID int64,
) (ReelEngagementState, error) {
	return r.setLike(
		ctx,
		userID,
		reelID,
		false,
	)
}

func (r *ReelEngagementRepository) Save(
	ctx context.Context,
	userID int,
	reelID int64,
) (ReelEngagementState, error) {
	return r.setSave(
		ctx,
		userID,
		reelID,
		true,
	)
}

func (r *ReelEngagementRepository) Unsave(
	ctx context.Context,
	userID int,
	reelID int64,
) (ReelEngagementState, error) {
	return r.setSave(
		ctx,
		userID,
		reelID,
		false,
	)
}

func (r *ReelEngagementRepository) GetState(
	ctx context.Context,
	userID int,
	reelID int64,
) (ReelEngagementState, error) {
	var state ReelEngagementState

	err := r.db.QueryRow(
		ctx,
		`
			SELECT
				EXISTS (
					SELECT 1
					FROM reel_likes
					WHERE reel_id = r.id
					  AND user_id = $2
				),
				EXISTS (
					SELECT 1
					FROM reel_saves
					WHERE reel_id = r.id
					  AND user_id = $2
				),
				r.like_count,
				r.save_count
			FROM reels r
			WHERE r.id = $1
			  AND r.visibility = 'PUBLIC'
			  AND r.processing_status = 'READY'
			  AND r.moderation_status = 'APPROVED'
			  AND r.published_at IS NOT NULL
			  AND r.published_at <= NOW()
			  AND r.deleted_at IS NULL
		`,
		reelID,
		userID,
	).Scan(
		&state.Liked,
		&state.Saved,
		&state.LikeCount,
		&state.SaveCount,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return ReelEngagementState{},
			ErrReelEngagementNotFound
	}
	if err != nil {
		return ReelEngagementState{}, err
	}

	return state, nil
}

func (r *ReelEngagementRepository) setLike(
	ctx context.Context,
	userID int,
	reelID int64,
	liked bool,
) (ReelEngagementState, error) {
	tx, err := r.db.BeginTx(
		ctx,
		pgx.TxOptions{},
	)
	if err != nil {
		return ReelEngagementState{}, err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	if err := ensurePublicReelForEngagement(
		ctx,
		tx,
		reelID,
	); err != nil {
		return ReelEngagementState{}, err
	}

	var changed bool

	if liked {
		commandTag, err := tx.Exec(
			ctx,
			`
				INSERT INTO reel_likes (
					reel_id,
					user_id
				)
				VALUES ($1, $2)
				ON CONFLICT (reel_id, user_id)
				DO NOTHING
			`,
			reelID,
			userID,
		)
		if err != nil {
			return ReelEngagementState{}, err
		}

		changed = commandTag.RowsAffected() > 0

		if changed {
			_, err = tx.Exec(
				ctx,
				`
					UPDATE reels
					SET like_count = like_count + 1
					WHERE id = $1
				`,
				reelID,
			)
			if err != nil {
				return ReelEngagementState{}, err
			}
		}
	} else {
		commandTag, err := tx.Exec(
			ctx,
			`
				DELETE FROM reel_likes
				WHERE reel_id = $1
				  AND user_id = $2
			`,
			reelID,
			userID,
		)
		if err != nil {
			return ReelEngagementState{}, err
		}

		changed = commandTag.RowsAffected() > 0

		if changed {
			_, err = tx.Exec(
				ctx,
				`
					UPDATE reels
					SET like_count =
						GREATEST(like_count - 1, 0)
					WHERE id = $1
				`,
				reelID,
			)
			if err != nil {
				return ReelEngagementState{}, err
			}
		}
	}

	state, err :=
		getReelEngagementStateTx(
			ctx,
			tx,
			userID,
			reelID,
		)
	if err != nil {
		return ReelEngagementState{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return ReelEngagementState{}, err
	}

	return state, nil
}

func (r *ReelEngagementRepository) setSave(
	ctx context.Context,
	userID int,
	reelID int64,
	saved bool,
) (ReelEngagementState, error) {
	tx, err := r.db.BeginTx(
		ctx,
		pgx.TxOptions{},
	)
	if err != nil {
		return ReelEngagementState{}, err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	if err := ensurePublicReelForEngagement(
		ctx,
		tx,
		reelID,
	); err != nil {
		return ReelEngagementState{}, err
	}

	var changed bool

	if saved {
		commandTag, err := tx.Exec(
			ctx,
			`
				INSERT INTO reel_saves (
					reel_id,
					user_id
				)
				VALUES ($1, $2)
				ON CONFLICT (reel_id, user_id)
				DO NOTHING
			`,
			reelID,
			userID,
		)
		if err != nil {
			return ReelEngagementState{}, err
		}

		changed = commandTag.RowsAffected() > 0

		if changed {
			_, err = tx.Exec(
				ctx,
				`
					UPDATE reels
					SET save_count = save_count + 1
					WHERE id = $1
				`,
				reelID,
			)
			if err != nil {
				return ReelEngagementState{}, err
			}
		}
	} else {
		commandTag, err := tx.Exec(
			ctx,
			`
				DELETE FROM reel_saves
				WHERE reel_id = $1
				  AND user_id = $2
			`,
			reelID,
			userID,
		)
		if err != nil {
			return ReelEngagementState{}, err
		}

		changed = commandTag.RowsAffected() > 0

		if changed {
			_, err = tx.Exec(
				ctx,
				`
					UPDATE reels
					SET save_count =
						GREATEST(save_count - 1, 0)
					WHERE id = $1
				`,
				reelID,
			)
			if err != nil {
				return ReelEngagementState{}, err
			}
		}
	}

	state, err :=
		getReelEngagementStateTx(
			ctx,
			tx,
			userID,
			reelID,
		)
	if err != nil {
		return ReelEngagementState{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return ReelEngagementState{}, err
	}

	return state, nil
}

func ensurePublicReelForEngagement(
	ctx context.Context,
	tx pgx.Tx,
	reelID int64,
) error {
	var exists bool

	err := tx.QueryRow(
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
	).Scan(&exists)
	if err != nil {
		return err
	}

	if !exists {
		return ErrReelEngagementNotFound
	}

	return nil
}

func getReelEngagementStateTx(
	ctx context.Context,
	tx pgx.Tx,
	userID int,
	reelID int64,
) (ReelEngagementState, error) {
	var state ReelEngagementState

	err := tx.QueryRow(
		ctx,
		`
			SELECT
				EXISTS (
					SELECT 1
					FROM reel_likes
					WHERE reel_id = r.id
					  AND user_id = $2
				),
				EXISTS (
					SELECT 1
					FROM reel_saves
					WHERE reel_id = r.id
					  AND user_id = $2
				),
				r.like_count,
				r.save_count
			FROM reels r
			WHERE r.id = $1
		`,
		reelID,
		userID,
	).Scan(
		&state.Liked,
		&state.Saved,
		&state.LikeCount,
		&state.SaveCount,
	)

	return state, err
}
