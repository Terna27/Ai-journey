package repository

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// PasswordResetRepository stores and consumes password reset
// tokens. Only SHA-256 hashes of raw tokens ever reach the
// database.
type PasswordResetRepository struct {
	DB *pgxpool.Pool
}

func NewPasswordResetRepository(
	db *pgxpool.Pool,
) *PasswordResetRepository {
	return &PasswordResetRepository{
		DB: db,
	}
}

// Create stores one reset token hash for a user.
func (r *PasswordResetRepository) Create(
	ctx context.Context,
	userID int,
	tokenHash string,
	expiresAt time.Time,
) error {
	query := `
		INSERT INTO password_reset_tokens (
			user_id,
			token_hash,
			expires_at
		)
		VALUES ($1, $2, $3)
	`

	_, err := r.DB.Exec(
		ctx,
		query,
		userID,
		tokenHash,
		expiresAt,
	)

	return err
}

// InvalidateForUser marks all of a user's outstanding reset
// tokens as used, so only the newest reset link stays valid.
func (r *PasswordResetRepository) InvalidateForUser(
	ctx context.Context,
	userID int,
) error {
	query := `
		UPDATE password_reset_tokens
		SET used_at = NOW()
		WHERE user_id = $1
		  AND used_at IS NULL
	`

	_, err := r.DB.Exec(
		ctx,
		query,
		userID,
	)

	return err
}

// Reset atomically consumes a valid reset token and updates the
// user's password hash.
//
// Both database changes happen inside one transaction. The token
// is consumed with the same validity conditions as the lookup
// (unused and unexpired), so a token can never be replayed and
// an expired token never changes a password. If either
// operation fails, neither change is committed.
func (r *PasswordResetRepository) Reset(
	ctx context.Context,
	tokenHash string,
	passwordHash string,
) error {
	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var userID int

	err = tx.QueryRow(
		ctx,
		`
			UPDATE password_reset_tokens
			SET used_at = NOW()
			WHERE token_hash = $1
			  AND used_at IS NULL
			  AND expires_at > NOW()
			RETURNING user_id
		`,
		tokenHash,
	).Scan(
		&userID,
	)

	if err != nil {
		if errors.Is(
			err,
			pgx.ErrNoRows,
		) {
			return pgx.ErrNoRows
		}

		return err
	}

	commandTag, err := tx.Exec(
		ctx,
		`
			UPDATE users
			SET
				password_hash = $2,
				updated_at = NOW()
			WHERE id = $1
		`,
		userID,
		passwordHash,
	)

	if err != nil {
		return err
	}

	if commandTag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}

	if err := tx.Commit(ctx); err != nil {
		return err
	}

	return nil
}
