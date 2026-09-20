package services

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"
)

// fakePasswordResetRepo mirrors password_reset_tokens in
// memory: one stored hash per create, consumed by Reset.
type fakePasswordResetRepo struct {
	created     int
	invalidated []int
	resetHashes []string

	// tokenUserIDs maps a live token hash to its user; entries
	// are deleted on invalidation or consumption in Reset.
	tokenUserIDs map[string]int

	// tokenExpiries maps a token hash to its expires_at, so
	// Reset can enforce the same expires_at > NOW() rule as
	// the SQL repository.
	tokenExpiries map[string]time.Time

	resetErr error
}

func newFakePasswordResetRepo() *fakePasswordResetRepo {
	return &fakePasswordResetRepo{
		tokenUserIDs:  map[string]int{},
		tokenExpiries: map[string]time.Time{},
	}
}

func (f *fakePasswordResetRepo) Create(
	ctx context.Context,
	userID int,
	tokenHash string,
	expiresAt time.Time,
) error {
	f.created++
	f.tokenUserIDs[tokenHash] = userID
	f.tokenExpiries[tokenHash] = expiresAt

	return nil
}

func (f *fakePasswordResetRepo) InvalidateForUser(
	ctx context.Context,
	userID int,
) error {
	f.invalidated = append(
		f.invalidated,
		userID,
	)

	for hash, uid := range f.tokenUserIDs {
		if uid == userID {
			delete(f.tokenUserIDs, hash)
			delete(f.tokenExpiries, hash)
		}
	}

	return nil
}

func (f *fakePasswordResetRepo) Reset(
	ctx context.Context,
	tokenHash string,
	passwordHash string,
) error {
	if f.resetErr != nil {
		return f.resetErr
	}

	userID, ok := f.tokenUserIDs[tokenHash]

	if !ok || userID == 0 {
		return pgx.ErrNoRows
	}

	if !f.tokenExpiries[tokenHash].After(time.Now()) {
		return pgx.ErrNoRows
	}

	// One-time use: consuming the token removes it.
	delete(f.tokenUserIDs, tokenHash)
	delete(f.tokenExpiries, tokenHash)
	f.resetHashes = append(
		f.resetHashes,
		passwordHash,
	)

	return nil
}

// fakePasswordResetUserRepo serves user lookups by email.
type fakePasswordResetUserRepo struct {
	users map[string]models.User
}

func (f *fakePasswordResetUserRepo) GetByEmail(
	ctx context.Context,
	email string,
) (models.User, error) {
	user, ok := f.users[email]

	if !ok {
		return models.User{}, pgx.ErrNoRows
	}

	return user, nil
}

// fakePasswordResetEmailSender records sent reset emails.
type fakePasswordResetEmailSender struct {
	sentTo  []string
	sentURL []string

	fail bool
}

func (f *fakePasswordResetEmailSender) SendPasswordResetEmail(
	ctx context.Context,
	to string,
	name string,
	resetURL string,
) error {
	if f.fail {
		return errors.New("email provider unavailable")
	}

	f.sentTo = append(f.sentTo, to)
	f.sentURL = append(f.sentURL, resetURL)

	return nil
}

func newPasswordResetServiceForTest() (
	*PasswordResetService,
	*fakePasswordResetRepo,
	*fakePasswordResetUserRepo,
	*fakePasswordResetEmailSender,
) {
	repo := newFakePasswordResetRepo()

	userRepo := &fakePasswordResetUserRepo{
		users: map[string]models.User{
			"listener@example.com": {
				ID:            42,
				Name:          "Listener",
				Email:         "listener@example.com",
				EmailVerified: true,
				PasswordHash:  "$2a$10$oldhasholdhasholdhasholdhasholdhasholdhasholdhash",
			},
		},
	}

	sender := &fakePasswordResetEmailSender{}

	service := NewPasswordResetService(
		repo,
		userRepo,
		sender,
		"http://localhost:5173",
	)

	return service, repo, userRepo, sender
}

// TestRequestResetExistingAccount verifies a valid request
// creates one token, invalidates previous tokens, and emails a
// reset link built from the configured frontend URL.
func TestRequestResetExistingAccount(t *testing.T) {
	service, repo, _, sender :=
		newPasswordResetServiceForTest()

	err := service.RequestReset(
		context.Background(),
		"listener@example.com",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if repo.created != 1 {
		t.Fatalf(
			"tokens created = %d, want 1",
			repo.created,
		)
	}

	if len(sender.sentTo) != 1 ||
		sender.sentTo[0] != "listener@example.com" {
		t.Fatalf(
			"reset emails sent = %v, want [listener@example.com]",
			sender.sentTo,
		)
	}

	if len(sender.sentURL) != 1 ||
		!strings.HasPrefix(
			sender.sentURL[0],
			"http://localhost:5173/reset-password?token=",
		) {
		t.Fatalf(
			"reset URL = %v, want frontend reset-password URL",
			sender.sentURL,
		)
	}

	// A second request must invalidate the first token.
	err = service.RequestReset(
		context.Background(),
		"listener@example.com",
	)

	if err != nil {
		t.Fatalf(
			"second request: unexpected error: %v",
			err,
		)
	}

	if repo.created != 2 {
		t.Fatalf(
			"tokens created after second request = %d, want 2",
			repo.created,
		)
	}

	if len(repo.invalidated) != 2 {
		t.Fatalf(
			"invalidate calls = %d, want 2 (one per request)",
			len(repo.invalidated),
		)
	}
}

// TestRequestResetNonexistentEmailIsGeneric verifies an unknown
// address returns success (nil) without creating a token or
// sending email — the anti-enumeration contract.
func TestRequestResetNonexistentEmailIsGeneric(t *testing.T) {
	service, repo, _, sender :=
		newPasswordResetServiceForTest()

	err := service.RequestReset(
		context.Background(),
		"nobody@example.com",
	)

	if err != nil {
		t.Fatalf(
			"unknown email must not error, got %v",
			err,
		)
	}

	if repo.created != 0 {
		t.Fatalf(
			"tokens created for unknown email = %d, want 0",
			repo.created,
		)
	}

	if len(sender.sentTo) != 0 {
		t.Fatalf(
			"emails sent for unknown email = %d, want 0",
			len(sender.sentTo),
		)
	}
}

// TestRequestResetEmailFailureIsInvisible verifies a provider
// failure does not surface to the caller — the account-existence
// secrecy requirement.
func TestRequestResetEmailFailureIsInvisible(t *testing.T) {
	service, repo, _, sender :=
		newPasswordResetServiceForTest()

	sender.fail = true

	err := service.RequestReset(
		context.Background(),
		"listener@example.com",
	)

	if err != nil {
		t.Fatalf(
			"email failure must not surface, got %v",
			err,
		)
	}

	if repo.created != 1 {
		t.Fatalf(
			"tokens created despite send failure = %d, want 1 (token still consumed)",
			repo.created,
		)
	}
}

// TestRequestResetEmptyEmail verifies validation of a missing
// email.
func TestRequestResetEmptyEmail(t *testing.T) {
	service, _, _, _ :=
		newPasswordResetServiceForTest()

	err := service.RequestReset(
		context.Background(),
		"   ",
	)

	if !errors.Is(
		err,
		ErrUserEmailRequired,
	) {
		t.Fatalf(
			"empty email: error = %v, want ErrUserEmailRequired",
			err,
		)
	}
}

// TestResetPasswordHappyPath verifies a valid token changes the
// stored password hash to a bcrypt hash of the new password.
func TestResetPasswordHappyPath(t *testing.T) {
	service, repo, _, _ :=
		newPasswordResetServiceForTest()

	// Create a token through the service so the raw token is
	// the same shape the email link carries.
	sender := &fakePasswordResetEmailSender{}

	requestService := NewPasswordResetService(
		repo,
		&fakePasswordResetUserRepo{
			users: map[string]models.User{
				"listener@example.com": {
					ID:    42,
					Name:  "Listener",
					Email: "listener@example.com",
				},
			},
		},
		sender,
		"http://localhost:5173",
	)

	if err := requestService.RequestReset(
		context.Background(),
		"listener@example.com",
	); err != nil {
		t.Fatalf(
			"request failed: %v",
			err,
		)
	}

	rawToken := strings.TrimPrefix(
		sender.sentURL[0],
		"http://localhost:5173/reset-password?token=",
	)

	err := service.ResetPassword(
		context.Background(),
		rawToken,
		"new-password-123",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if len(repo.resetHashes) != 1 {
		t.Fatalf(
			"password updates = %d, want 1",
			len(repo.resetHashes),
		)
	}

	if err := bcrypt.CompareHashAndPassword(
		[]byte(repo.resetHashes[0]),
		[]byte("new-password-123"),
	); err != nil {
		t.Fatalf(
			"stored hash does not match the new password: %v",
			err,
		)
	}
}

// TestResetPasswordTokenLifecycle verifies invalid, used, and
// empty tokens are all rejected with the same error.
func TestResetPasswordTokenLifecycle(t *testing.T) {
	service, repo, _, sender :=
		newPasswordResetServiceForTest()

	if err := service.RequestReset(
		context.Background(),
		"listener@example.com",
	); err != nil {
		t.Fatalf(
			"request failed: %v",
			err,
		)
	}

	rawToken := strings.TrimPrefix(
		sender.sentURL[0],
		"http://localhost:5173/reset-password?token=",
	)

	// Unknown token.
	err := service.ResetPassword(
		context.Background(),
		"completely-unknown-token",
		"new-password-123",
	)

	if !errors.Is(
		err,
		ErrResetTokenInvalid,
	) {
		t.Fatalf(
			"unknown token: error = %v, want ErrResetTokenInvalid",
			err,
		)
	}

	// Empty token.
	err = service.ResetPassword(
		context.Background(),
		"   ",
		"new-password-123",
	)

	if !errors.Is(
		err,
		ErrResetTokenInvalid,
	) {
		t.Fatalf(
			"empty token: error = %v, want ErrResetTokenInvalid",
			err,
		)
	}

	// Valid once.
	if err := service.ResetPassword(
		context.Background(),
		rawToken,
		"new-password-123",
	); err != nil {
		t.Fatalf(
			"valid token: unexpected error: %v",
			err,
		)
	}

	// Same token again: consumed, must be rejected.
	err = service.ResetPassword(
		context.Background(),
		rawToken,
		"another-password-456",
	)

	if !errors.Is(
		err,
		ErrResetTokenInvalid,
	) {
		t.Fatalf(
			"reused token: error = %v, want ErrResetTokenInvalid",
			err,
		)
	}

	if len(repo.resetHashes) != 1 {
		t.Fatalf(
			"password updates = %d, want 1 (reuse must not update again)",
			len(repo.resetHashes),
		)
	}
}

// TestResetPasswordExpiredToken verifies a token whose
// expires_at has passed is rejected with the same error as an
// unknown token. The raw token is recovered from the emailed
// URL and re-hashed (same package) to locate the stored entry.
func TestResetPasswordExpiredToken(t *testing.T) {
	service, repo, _, sender :=
		newPasswordResetServiceForTest()

	if err := service.RequestReset(
		context.Background(),
		"listener@example.com",
	); err != nil {
		t.Fatalf(
			"request failed: %v",
			err,
		)
	}

	rawToken := strings.TrimPrefix(
		sender.sentURL[0],
		"http://localhost:5173/reset-password?token=",
	)

	// Age the stored entry into the past.
	repo.tokenExpiries[hashVerificationToken(rawToken)] =
		time.Now().Add(-time.Minute)

	err := service.ResetPassword(
		context.Background(),
		rawToken,
		"new-password-123",
	)

	if !errors.Is(
		err,
		ErrResetTokenInvalid,
	) {
		t.Fatalf(
			"expired token: error = %v, want ErrResetTokenInvalid",
			err,
		)
	}

	if len(repo.resetHashes) != 0 {
		t.Fatalf(
			"password updates = %d, want 0 (expired token must not update)",
			len(repo.resetHashes),
		)
	}
}

// TestResetPasswordValidation verifies the new-password rules.
func TestResetPasswordValidation(t *testing.T) {
	service, _, _, _ :=
		newPasswordResetServiceForTest()

	err := service.ResetPassword(
		context.Background(),
		"some-token",
		"",
	)

	if !errors.Is(
		err,
		ErrUserPasswordRequired,
	) {
		t.Fatalf(
			"empty password: error = %v, want ErrUserPasswordRequired",
			err,
		)
	}

	err = service.ResetPassword(
		context.Background(),
		"some-token",
		"short",
	)

	if !errors.Is(
		err,
		ErrUserPasswordTooShort,
	) {
		t.Fatalf(
			"short password: error = %v, want ErrUserPasswordTooShort",
			err,
		)
	}
}
