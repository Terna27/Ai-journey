package repository

import (
	"context"
	"errors"
	"time"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	// ErrAuthSessionNotFound intentionally covers missing, expired,
	// revoked, and stale refresh credentials. Callers should not expose
	// which condition occurred.
	ErrAuthSessionNotFound = errors.New(
		"authentication session not found",
	)

	// ErrAuthSessionRotationConflict means the presented refresh-token
	// hash is no longer current for the session. This is the atomic
	// compare-and-swap boundary used during refresh-token rotation.
	ErrAuthSessionRotationConflict = errors.New(
		"authentication session rotation conflict",
	)
)

type AuthSessionRepository struct {
	DB *pgxpool.Pool
}

type CreateAuthSessionParams struct {
	UserID           int
	RefreshTokenHash string
	DeviceName       *string
	DevicePlatform   *string
	UserAgent        *string
	IPAddress        *string
	ExpiresAt        time.Time
}

func NewAuthSessionRepository(
	db *pgxpool.Pool,
) *AuthSessionRepository {
	return &AuthSessionRepository{
		DB: db,
	}
}

// Create persists a new authenticated client session.
func (r *AuthSessionRepository) Create(
	ctx context.Context,
	params CreateAuthSessionParams,
) (models.AuthSession, error) {
	query := `
		INSERT INTO auth_sessions (
			user_id,
			refresh_token_hash,
			device_name,
			device_platform,
			user_agent,
			ip_address,
			expires_at
		)
		VALUES (
			$1,
			$2,
			$3,
			$4,
			$5,
			NULLIF($6, '')::inet,
			$7
		)
		RETURNING
			id::text,
			user_id,
			refresh_token_hash,
			device_name,
			device_platform,
			user_agent,
			host(ip_address),
			created_at,
			last_used_at,
			expires_at,
			revoked_at
	`

	var session models.AuthSession

	var ipAddress string
	if params.IPAddress != nil {
		ipAddress = *params.IPAddress
	}

	err := r.DB.QueryRow(
		ctx,
		query,
		params.UserID,
		params.RefreshTokenHash,
		params.DeviceName,
		params.DevicePlatform,
		params.UserAgent,
		ipAddress,
		params.ExpiresAt,
	).Scan(
		&session.ID,
		&session.UserID,
		&session.RefreshTokenHash,
		&session.DeviceName,
		&session.DevicePlatform,
		&session.UserAgent,
		&session.IPAddress,
		&session.CreatedAt,
		&session.LastUsedAt,
		&session.ExpiresAt,
		&session.RevokedAt,
	)
	if err != nil {
		return models.AuthSession{}, err
	}

	return session, nil
}

// GetActiveByRefreshTokenHash returns only a currently active session.
//
// Expired and revoked sessions deliberately produce the same result as
// an unknown token so callers do not leak session state.
func (r *AuthSessionRepository) GetActiveByRefreshTokenHash(
	ctx context.Context,
	refreshTokenHash string,
) (models.AuthSession, error) {
	query := `
		SELECT
			id::text,
			user_id,
			refresh_token_hash,
			device_name,
			device_platform,
			user_agent,
			host(ip_address),
			created_at,
			last_used_at,
			expires_at,
			revoked_at
		FROM auth_sessions
		WHERE refresh_token_hash = $1
		  AND revoked_at IS NULL
		  AND expires_at > NOW()
	`

	var session models.AuthSession

	err := r.DB.QueryRow(
		ctx,
		query,
		refreshTokenHash,
	).Scan(
		&session.ID,
		&session.UserID,
		&session.RefreshTokenHash,
		&session.DeviceName,
		&session.DevicePlatform,
		&session.UserAgent,
		&session.IPAddress,
		&session.CreatedAt,
		&session.LastUsedAt,
		&session.ExpiresAt,
		&session.RevokedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.AuthSession{},
				ErrAuthSessionNotFound
		}

		return models.AuthSession{}, err
	}

	return session, nil
}

// RotateRefreshToken atomically replaces the current refresh-token hash.
//
// The UPDATE includes the old hash and active-session predicates so a
// refresh credential can only win one rotation. A concurrent or replayed
// request using the stale hash cannot silently rotate the session again.
func (r *AuthSessionRepository) RotateRefreshToken(
	ctx context.Context,
	sessionID string,
	currentRefreshTokenHash string,
	newRefreshTokenHash string,
	newExpiresAt time.Time,
) (models.AuthSession, error) {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return models.AuthSession{},
			err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	query := `
		UPDATE auth_sessions
		SET
			refresh_token_hash = $3,
			last_used_at = NOW(),
			expires_at = $4
		WHERE id = $1::uuid
		  AND refresh_token_hash = $2
		  AND revoked_at IS NULL
		  AND expires_at > NOW()
		RETURNING
			id::text,
			user_id,
			refresh_token_hash,
			device_name,
			device_platform,
			user_agent,
			host(ip_address),
			created_at,
			last_used_at,
			expires_at,
			revoked_at
	`

	var session models.AuthSession

	err = tx.QueryRow(
		ctx,
		query,
		sessionID,
		currentRefreshTokenHash,
		newRefreshTokenHash,
		newExpiresAt,
	).Scan(
		&session.ID,
		&session.UserID,
		&session.RefreshTokenHash,
		&session.DeviceName,
		&session.DevicePlatform,
		&session.UserAgent,
		&session.IPAddress,
		&session.CreatedAt,
		&session.LastUsedAt,
		&session.ExpiresAt,
		&session.RevokedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.AuthSession{},
				ErrAuthSessionRotationConflict
		}

		return models.AuthSession{}, err
	}

	_, err = tx.Exec(
		ctx,
		`
			INSERT INTO auth_refresh_token_history (
				session_id,
				refresh_token_hash
			)
			VALUES (
				$1::uuid,
				$2
			)
		`,
		sessionID,
		currentRefreshTokenHash,
	)
	if err != nil {
		return models.AuthSession{},
			err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.AuthSession{},
			err
	}

	return session, nil
}

// GetSessionIDByConsumedRefreshTokenHash determines whether a refresh
// credential was previously valid and already consumed by rotation.
//
// A match is security-sensitive: presentation of a consumed credential
// indicates refresh-token replay. The caller can revoke the associated
// session/token family without exposing that distinction to the client.
func (r *AuthSessionRepository) GetSessionIDByConsumedRefreshTokenHash(
	ctx context.Context,
	refreshTokenHash string,
) (string, error) {
	query := `
		SELECT session_id::text
		FROM auth_refresh_token_history
		WHERE refresh_token_hash = $1
	`

	var sessionID string

	err := r.DB.QueryRow(
		ctx,
		query,
		refreshTokenHash,
	).Scan(
		&sessionID,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "",
				ErrAuthSessionNotFound
		}

		return "", err
	}

	return sessionID, nil
}

// RevokeByID revokes one session. It is idempotent: an already revoked
// or nonexistent session requires no further state change.
func (r *AuthSessionRepository) RevokeByID(
	ctx context.Context,
	sessionID string,
) error {
	query := `
		UPDATE auth_sessions
		SET revoked_at = COALESCE(
			revoked_at,
			NOW()
		)
		WHERE id = $1::uuid
	`

	_, err := r.DB.Exec(
		ctx,
		query,
		sessionID,
	)

	return err
}

// RevokeByRefreshTokenHash revokes the session represented by a refresh
// credential. Unknown tokens are deliberately treated as already revoked.
func (r *AuthSessionRepository) RevokeByRefreshTokenHash(
	ctx context.Context,
	refreshTokenHash string,
) error {
	query := `
		UPDATE auth_sessions
		SET revoked_at = COALESCE(
			revoked_at,
			NOW()
		)
		WHERE refresh_token_hash = $1
	`

	_, err := r.DB.Exec(
		ctx,
		query,
		refreshTokenHash,
	)

	return err
}

// RevokeAllForUser invalidates every currently active session belonging
// to a user and returns the number of sessions changed.
func (r *AuthSessionRepository) RevokeAllForUser(
	ctx context.Context,
	userID int,
) (int64, error) {
	query := `
		UPDATE auth_sessions
		SET revoked_at = NOW()
		WHERE user_id = $1
		  AND revoked_at IS NULL
	`

	commandTag, err := r.DB.Exec(
		ctx,
		query,
		userID,
	)
	if err != nil {
		return 0, err
	}

	return commandTag.RowsAffected(), nil
}

// DeleteExpiredBefore removes old expired session records.
//
// This is intentionally separate from authentication. Production can
// invoke it from scheduled maintenance without affecting token checks.
func (r *AuthSessionRepository) DeleteExpiredBefore(
	ctx context.Context,
	before time.Time,
) (int64, error) {
	query := `
		DELETE FROM auth_sessions
		WHERE expires_at < $1
	`

	commandTag, err := r.DB.Exec(
		ctx,
		query,
		before,
	)
	if err != nil {
		return 0, err
	}

	return commandTag.RowsAffected(), nil
}
