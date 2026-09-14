package services

import (
	"context"
	"errors"
	"log"
	"net/url"
	"strings"
	"time"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"
)

// ErrResetTokenInvalid reports a password reset token that is
// unknown, already used, or expired. The cases are deliberately
// indistinguishable.
var ErrResetTokenInvalid = errors.New(
	"password reset token is invalid or expired",
)

const passwordResetTokenTTL = time.Hour

// PasswordResetRepo is the persistence surface the password
// reset service depends on. It is satisfied by
// *repository.PasswordResetRepository.
type PasswordResetRepo interface {
	Create(
		ctx context.Context,
		userID int,
		tokenHash string,
		expiresAt time.Time,
	) error

	InvalidateForUser(
		ctx context.Context,
		userID int,
	) error

	Reset(
		ctx context.Context,
		tokenHash string,
		passwordHash string,
	) error
}

// PasswordResetUserRepo is the user-lookup surface the password
// reset service depends on. It is satisfied by
// *repository.UserRepository.
type PasswordResetUserRepo interface {
	GetByEmail(
		ctx context.Context,
		email string,
	) (models.User, error)
}

// PasswordResetEmailSender sends the password reset email. It
// is satisfied by *EmailService and by test fakes.
type PasswordResetEmailSender interface {
	SendPasswordResetEmail(
		ctx context.Context,
		to string,
		name string,
		resetURL string,
	) error
}

// PasswordResetService implements the password recovery flow.
//
// Anti-enumeration contract: RequestReset never reveals whether
// an email address belongs to an account. Unknown addresses and
// delivery failures produce the same (nil error) outcome as a
// successful send — a send failure is only logged.
type PasswordResetService struct {
	repo        PasswordResetRepo
	userRepo    PasswordResetUserRepo
	emailSender PasswordResetEmailSender

	frontendURL string
	tokenTTL    time.Duration
}

func NewPasswordResetService(
	repo PasswordResetRepo,
	userRepo PasswordResetUserRepo,
	emailSender PasswordResetEmailSender,
	frontendURL string,
) *PasswordResetService {
	return &PasswordResetService{
		repo:        repo,
		userRepo:    userRepo,
		emailSender: emailSender,

		frontendURL: strings.TrimRight(
			strings.TrimSpace(frontendURL),
			"/",
		),

		tokenTTL: passwordResetTokenTTL,
	}
}

// RequestReset starts password recovery for an email address.
//
// The response is deliberately identical whether or not the
// address belongs to an account: for an existing account a
// one-time reset token is created (invalidating any previous
// one) and emailed; for anything else nothing happens. Email
// delivery failures are logged, never surfaced, so the endpoint
// cannot be used to discover accounts.
func (s *PasswordResetService) RequestReset(
	ctx context.Context,
	email string,
) error {
	email = strings.ToLower(
		strings.TrimSpace(email),
	)

	if email == "" {
		return ErrUserEmailRequired
	}

	user, err :=
		s.userRepo.GetByEmail(
			ctx,
			email,
		)

	if err != nil {
		if errors.Is(
			err,
			pgx.ErrNoRows,
		) {
			// Unknown address: same outcome as success so
			// the response reveals nothing.
			return nil
		}

		return err
	}

	rawToken, err :=
		generateVerificationToken()

	if err != nil {
		return err
	}

	tokenHash :=
		hashVerificationToken(
			rawToken,
		)

	// Only the newest reset link should remain valid.
	if err := s.repo.InvalidateForUser(
		ctx,
		user.ID,
	); err != nil {
		return err
	}

	expiresAt :=
		time.Now().Add(
			s.tokenTTL,
		)

	if err := s.repo.Create(
		ctx,
		user.ID,
		tokenHash,
		expiresAt,
	); err != nil {
		return err
	}

	resetURL, err :=
		s.buildResetURL(
			rawToken,
		)

	if err != nil {
		return err
	}

	// Delivery failures stay invisible to the caller: an
	// error here would reveal that the account exists.
	if err :=
		s.emailSender.SendPasswordResetEmail(
			ctx,
			user.Email,
			user.Name,
			resetURL,
		); err != nil {

		log.Printf(
			"RequestReset: password reset email failed for user %d: %v",
			user.ID,
			err,
		)
	}

	return nil
}

// ResetPassword validates a reset token and, when valid,
// replaces the account password with a new bcrypt hash inside
// one transaction. The consumed token can never be reused.
//
// Note: issued JWTs are stateless and cannot be revoked by this
// flow; they remain valid until their natural expiry.
func (s *PasswordResetService) ResetPassword(
	ctx context.Context,
	rawToken string,
	newPassword string,
) error {
	rawToken =
		strings.TrimSpace(
			rawToken,
		)

	if rawToken == "" {
		return ErrResetTokenInvalid
	}

	if newPassword == "" {
		return ErrUserPasswordRequired
	}

	if len(newPassword) < 8 {
		return ErrUserPasswordTooShort
	}

	passwordHash, err := bcrypt.GenerateFromPassword(
		[]byte(newPassword),
		bcrypt.DefaultCost,
	)

	if err != nil {
		return err
	}

	tokenHash :=
		hashVerificationToken(
			rawToken,
		)

	err = s.repo.Reset(
		ctx,
		tokenHash,
		string(passwordHash),
	)

	if err != nil {
		if errors.Is(
			err,
			pgx.ErrNoRows,
		) {
			return ErrResetTokenInvalid
		}

		return err
	}

	return nil
}

func (s *PasswordResetService) buildResetURL(
	rawToken string,
) (string, error) {
	if s.frontendURL == "" {
		return "",
			errors.New(
				"frontend URL is required",
			)
	}

	parsedURL, err :=
		url.Parse(
			s.frontendURL +
				"/reset-password",
		)

	if err != nil {
		return "", err
	}

	query :=
		parsedURL.Query()

	query.Set(
		"token",
		rawToken,
	)

	parsedURL.RawQuery =
		query.Encode()

	return parsedURL.String(), nil
}
