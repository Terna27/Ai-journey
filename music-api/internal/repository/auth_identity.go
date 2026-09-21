package repository

import (
	"context"
	"errors"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrAuthIdentityConflict = errors.New(
	"authentication identity is already linked",
)

type AuthIdentityRepository struct {
	DB *pgxpool.Pool
}

func NewAuthIdentityRepository(
	db *pgxpool.Pool,
) *AuthIdentityRepository {
	return &AuthIdentityRepository{
		DB: db,
	}
}

func (r *AuthIdentityRepository) GetUserByProviderSubject(
	ctx context.Context,
	provider string,
	subject string,
) (models.User, error) {
	query := `
		SELECT
			u.id,
			u.name,
			u.email,
			u.password_hash,
			u.email_verified,
			u.email_verified_at,
			u.platform_role,
			u.is_suspended,
			u.suspended_at,
			u.suspended_reason,
			u.created_at,
			u.updated_at
		FROM auth_identities ai
		JOIN users u
			ON u.id = ai.user_id
		WHERE ai.provider = $1
		  AND ai.provider_subject = $2
	`

	var user models.User

	err := r.DB.QueryRow(
		ctx,
		query,
		provider,
		subject,
	).Scan(
		&user.ID,
		&user.Name,
		&user.Email,
		&user.PasswordHash,
		&user.EmailVerified,
		&user.EmailVerifiedAt,
		&user.PlatformRole,
		&user.IsSuspended,
		&user.SuspendedAt,
		&user.SuspendedReason,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if err != nil {
		return models.User{}, err
	}

	return user, nil
}

func (r *AuthIdentityRepository) Link(
	ctx context.Context,
	userID int,
	provider string,
	subject string,
	email string,
) error {
	query := `
		INSERT INTO auth_identities (
			user_id,
			provider,
			provider_subject,
			provider_email
		)
		VALUES ($1, $2, $3, $4)
	`

	_, err := r.DB.Exec(
		ctx,
		query,
		userID,
		provider,
		subject,
		email,
	)
	if err == nil {
		return nil
	}

	var pgErr *pgconn.PgError

	if errors.As(err, &pgErr) &&
		pgErr.Code == "23505" {
		return ErrAuthIdentityConflict
	}

	return err
}

func IsAuthIdentityNotFound(err error) bool {
	return errors.Is(err, pgx.ErrNoRows)
}
