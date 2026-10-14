package repository

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

var (
	ErrReelViewNotFound = errors.New(
		"reel is not publicly viewable",
	)

	ErrReelViewSessionOwnership = errors.New(
		"reel view session belongs to another user",
	)

	ErrReelViewInitialProgress = errors.New(
		"new reel view session must begin at zero watched time",
	)
)

const (
	reelWatchToleranceMS int64 = 1_000

	reelQualifiedViewMS int64 = 2_000

	reelCompletionWatchedPercent  int64 = 90
	reelCompletionPositionPercent int64 = 95
)

type RecordReelViewProgressInput struct {
	ReelID int64

	UserID int

	SessionID string

	DurationMS int64
	WatchedMS  int64
	PositionMS int64
}

type ReelViewRepository struct {
	db *pgxpool.Pool
}

func NewReelViewRepository(
	db *pgxpool.Pool,
) *ReelViewRepository {
	return &ReelViewRepository{
		db: db,
	}
}

func (r *ReelViewRepository) RecordProgress(
	ctx context.Context,
	input RecordReelViewProgressInput,
) (models.ReelViewSession, error) {
	tx, err := r.db.BeginTx(
		ctx,
		pgx.TxOptions{},
	)
	if err != nil {
		return models.ReelViewSession{}, err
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
		input.ReelID,
	).Scan(&publicReelExists)
	if err != nil {
		return models.ReelViewSession{}, err
	}

	if !publicReelExists {
		return models.ReelViewSession{},
			ErrReelViewNotFound
	}

	session, err :=
		getReelViewSessionForUpdate(
			ctx,
			tx,
			input.ReelID,
			input.SessionID,
		)

	if errors.Is(err, pgx.ErrNoRows) {
		if input.WatchedMS != 0 {
			return models.ReelViewSession{},
				ErrReelViewInitialProgress
		}

		positionMS :=
			clampReelPosition(
				input.PositionMS,
				input.DurationMS,
			)

		session, err =
			createReelViewSession(
				ctx,
				tx,
				input,
				positionMS,
			)
		if err != nil {
			return models.ReelViewSession{}, err
		}

		/*
		 * Merely becoming the active Reel does not count as a view.
		 *
		 * A later progress update must cross the genuine-watch
		 * qualification threshold first.
		 */
		if err := tx.Commit(ctx); err != nil {
			return models.ReelViewSession{}, err
		}

		return session, nil
	}

	if err != nil {
		return models.ReelViewSession{}, err
	}

	if session.UserID == nil ||
		*session.UserID != input.UserID {
		return models.ReelViewSession{},
			ErrReelViewSessionOwnership
	}

	now := time.Now().UTC()

	elapsedMS :=
		now.Sub(
			session.LastProgressAt,
		).Milliseconds()

	if elapsedMS < 0 {
		elapsedMS = 0
	}

	/*
	 * Client watched_ms is cumulative, but it is never trusted
	 * blindly.
	 *
	 * The accepted increase cannot exceed the real time elapsed
	 * since the previous accepted progress report plus a small
	 * scheduling/network tolerance.
	 */
	maxAcceptedWatched :=
		session.WatchedMS +
			elapsedMS +
			reelWatchToleranceMS

	watchedMS := input.WatchedMS

	if watchedMS < session.WatchedMS {
		watchedMS = session.WatchedMS
	}

	if watchedMS > maxAcceptedWatched {
		watchedMS = maxAcceptedWatched
	}

	durationMS := session.DurationMS

	if input.DurationMS > 0 {
		if durationMS == 0 {
			durationMS = input.DurationMS
		} else if input.DurationMS < durationMS {
			/*
			 * Prefer the smaller credible duration so clients
			 * cannot inflate completion requirements.
			 */
			durationMS = input.DurationMS
		}
	}

	positionMS :=
		clampReelPosition(
			input.PositionMS,
			durationMS,
		)

	completed :=
		session.Completed ||
			isReelViewComplete(
				watchedMS,
				positionMS,
				durationMS,
			)

	countedView := session.CountedView
	qualifiedAt := session.QualifiedAt

	/*
	 * A Reel becomes a counted view only once the viewer has
	 * accumulated genuine watch time.
	 *
	 * Known duration:
	 *     min(3 seconds, full duration)
	 *
	 * Unknown duration:
	 *     3 seconds
	 */
	if !countedView &&
		isQualifiedReelView(
			watchedMS,
			durationMS,
		) {
		countedView = true
		qualified := now
		qualifiedAt = &qualified

		_, err = tx.Exec(
			ctx,
			`WITH newly_counted AS (
                        INSERT INTO reel_unique_views (reel_id, user_id)
                        VALUES ($1, $2)
                        ON CONFLICT (reel_id, user_id) DO NOTHING
                        RETURNING reel_id
                    )
                    UPDATE reels
                    SET view_count = view_count + 1
                    WHERE id = $1
                      AND EXISTS (SELECT 1 FROM newly_counted)`,
			input.ReelID,
			input.UserID,
		)
		if err != nil {
			return models.ReelViewSession{}, err
		}
	}

	session, err =
		updateReelViewSession(
			ctx,
			tx,
			session.ID,
			durationMS,
			watchedMS,
			positionMS,
			completed,
			countedView,
			qualifiedAt,
			now,
		)
	if err != nil {
		return models.ReelViewSession{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.ReelViewSession{}, err
	}

	return session, nil
}

func getReelViewSessionForUpdate(
	ctx context.Context,
	tx pgx.Tx,
	reelID int64,
	sessionID string,
) (models.ReelViewSession, error) {
	var session models.ReelViewSession

	err := tx.QueryRow(
		ctx,
		`
			SELECT
				id,
				reel_id,
				user_id,
				session_id::text,
				duration_ms,
				watched_ms,
				position_ms,
				completed,
				replay_count,
				counted_view,
				qualified_at,
				started_at,
				last_progress_at,
				created_at,
				updated_at
			FROM reel_view_sessions
			WHERE reel_id = $1
			  AND session_id = $2::uuid
			FOR UPDATE
		`,
		reelID,
		sessionID,
	).Scan(
		&session.ID,
		&session.ReelID,
		&session.UserID,
		&session.SessionID,
		&session.DurationMS,
		&session.WatchedMS,
		&session.PositionMS,
		&session.Completed,
		&session.ReplayCount,
		&session.CountedView,
		&session.QualifiedAt,
		&session.StartedAt,
		&session.LastProgressAt,
		&session.CreatedAt,
		&session.UpdatedAt,
	)

	return session, err
}

func createReelViewSession(
	ctx context.Context,
	tx pgx.Tx,
	input RecordReelViewProgressInput,
	positionMS int64,
) (models.ReelViewSession, error) {
	var session models.ReelViewSession

	err := tx.QueryRow(
		ctx,
		`
			INSERT INTO reel_view_sessions (
				reel_id,
				user_id,
				session_id,
				duration_ms,
				watched_ms,
				position_ms
			)
			VALUES (
				$1,
				$2,
				$3::uuid,
				$4,
				0,
				$5
			)
			RETURNING
				id,
				reel_id,
				user_id,
				session_id::text,
				duration_ms,
				watched_ms,
				position_ms,
				completed,
				replay_count,
				counted_view,
				qualified_at,
				started_at,
				last_progress_at,
				created_at,
				updated_at
		`,
		input.ReelID,
		input.UserID,
		input.SessionID,
		input.DurationMS,
		positionMS,
	).Scan(
		&session.ID,
		&session.ReelID,
		&session.UserID,
		&session.SessionID,
		&session.DurationMS,
		&session.WatchedMS,
		&session.PositionMS,
		&session.Completed,
		&session.ReplayCount,
		&session.CountedView,
		&session.QualifiedAt,
		&session.StartedAt,
		&session.LastProgressAt,
		&session.CreatedAt,
		&session.UpdatedAt,
	)

	if err != nil {
		return models.ReelViewSession{}, err
	}

	return session, nil
}

func updateReelViewSession(
	ctx context.Context,
	tx pgx.Tx,
	sessionID int64,
	durationMS int64,
	watchedMS int64,
	positionMS int64,
	completed bool,
	countedView bool,
	qualifiedAt *time.Time,
	now time.Time,
) (models.ReelViewSession, error) {
	var session models.ReelViewSession

	err := tx.QueryRow(
		ctx,
		`
			UPDATE reel_view_sessions
			SET
				duration_ms = $2,
				watched_ms = $3,
				position_ms = $4,
				completed = $5,
				counted_view = $6,
				qualified_at = $7,
				last_progress_at = $8,
				updated_at = $8
			WHERE id = $1
			RETURNING
				id,
				reel_id,
				user_id,
				session_id::text,
				duration_ms,
				watched_ms,
				position_ms,
				completed,
				replay_count,
				counted_view,
				qualified_at,
				started_at,
				last_progress_at,
				created_at,
				updated_at
		`,
		sessionID,
		durationMS,
		watchedMS,
		positionMS,
		completed,
		countedView,
		qualifiedAt,
		now,
	).Scan(
		&session.ID,
		&session.ReelID,
		&session.UserID,
		&session.SessionID,
		&session.DurationMS,
		&session.WatchedMS,
		&session.PositionMS,
		&session.Completed,
		&session.ReplayCount,
		&session.CountedView,
		&session.QualifiedAt,
		&session.StartedAt,
		&session.LastProgressAt,
		&session.CreatedAt,
		&session.UpdatedAt,
	)

	if err != nil {
		return models.ReelViewSession{}, err
	}

	return session, nil
}

func clampReelPosition(
	positionMS int64,
	durationMS int64,
) int64 {
	if positionMS < 0 {
		return 0
	}

	if durationMS > 0 &&
		positionMS > durationMS {
		return durationMS
	}

	return positionMS
}

func qualifiedReelViewThreshold(
	durationMS int64,
) int64 {
	if durationMS > 0 &&
		durationMS < reelQualifiedViewMS {
		return durationMS
	}

	return reelQualifiedViewMS
}

func isQualifiedReelView(
	watchedMS int64,
	durationMS int64,
) bool {
	threshold :=
		qualifiedReelViewThreshold(
			durationMS,
		)

	return watchedMS >= threshold
}

func isReelViewComplete(
	watchedMS int64,
	positionMS int64,
	durationMS int64,
) bool {
	if durationMS <= 0 {
		return false
	}

	/*
	 * Completion needs both:
	 *
	 * 1. genuine accumulated watch time >= 90% of duration
	 * 2. playback position >= 95% of duration
	 *
	 * Seeking to the end therefore cannot manufacture completion.
	 */
	requiredWatchedMS :=
		(durationMS*reelCompletionWatchedPercent + 99) / 100

	requiredPositionMS :=
		(durationMS*reelCompletionPositionPercent + 99) / 100

	return watchedMS >= requiredWatchedMS &&
		positionMS >= requiredPositionMS
}
