package services

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"music-api/internal/models"
	"music-api/internal/repository"
)

const (
	DefaultAccessTokenTTL  = 15 * time.Minute
	DefaultRefreshTokenTTL = 30 * 24 * time.Hour

	refreshTokenBytes = 32
)

var (
	ErrRefreshTokenInvalid = errors.New(
		"refresh token is invalid or expired",
	)
)

type AuthSessionStore interface {
	Create(
		ctx context.Context,
		params repository.CreateAuthSessionParams,
	) (models.AuthSession, error)

	GetActiveByRefreshTokenHash(
		ctx context.Context,
		refreshTokenHash string,
	) (models.AuthSession, error)

	GetSessionIDByConsumedRefreshTokenHash(
		ctx context.Context,
		refreshTokenHash string,
	) (string, error)

	RotateRefreshToken(
		ctx context.Context,
		sessionID string,
		currentRefreshTokenHash string,
		newRefreshTokenHash string,
		newExpiresAt time.Time,
	) (models.AuthSession, error)

	RevokeByID(
		ctx context.Context,
		sessionID string,
	) error

	RevokeByRefreshTokenHash(
		ctx context.Context,
		refreshTokenHash string,
	) error

	RevokeAllForUser(
		ctx context.Context,
		userID int,
	) (int64, error)
}

type AuthUserStore interface {
	GetByID(
		ctx context.Context,
		id int,
	) (models.User, error)
}

type AuthSessionService struct {
	SessionStore AuthSessionStore
	UserStore    AuthUserStore
	JWTService   *JWTService

	AccessTokenTTL  time.Duration
	RefreshTokenTTL time.Duration

	Now func() time.Time
}

type CreateSessionInput struct {
	UserID         int
	Email          string
	DeviceName     *string
	DevicePlatform *string
	UserAgent      *string
	IPAddress      *string
}

type AuthTokens struct {
	AccessToken      string    `json:"access_token"`
	RefreshToken     string    `json:"refresh_token"`
	TokenType        string    `json:"token_type"`
	AccessExpiresAt  time.Time `json:"access_expires_at"`
	RefreshExpiresAt time.Time `json:"refresh_expires_at"`
}

type AuthSessionResult struct {
	Session models.AuthSession
	Tokens  AuthTokens
}

func NewAuthSessionService(
	sessionStore AuthSessionStore,
	userStore AuthUserStore,
	jwtService *JWTService,
) *AuthSessionService {
	return &AuthSessionService{
		SessionStore: sessionStore,
		UserStore:    userStore,
		JWTService:   jwtService,

		AccessTokenTTL:  DefaultAccessTokenTTL,
		RefreshTokenTTL: DefaultRefreshTokenTTL,

		Now: time.Now,
	}
}

// CreateSession creates one server-side session and returns the raw
// refresh credential exactly once to the caller.
//
// Only its SHA-256 hash is sent to the repository.
func (s *AuthSessionService) CreateSession(
	ctx context.Context,
	input CreateSessionInput,
) (AuthSessionResult, error) {
	if input.UserID <= 0 {
		return AuthSessionResult{},
			errors.New("user id is required")
	}

	email := strings.TrimSpace(input.Email)
	if email == "" {
		return AuthSessionResult{},
			errors.New("email is required")
	}

	now := s.now()

	refreshToken, err := generateRefreshToken()
	if err != nil {
		return AuthSessionResult{},
			fmt.Errorf(
				"generate refresh token: %w",
				err,
			)
	}

	refreshHash := hashRefreshToken(
		refreshToken,
	)

	refreshExpiresAt := now.Add(
		s.refreshTTL(),
	)

	session, err := s.SessionStore.Create(
		ctx,
		repository.CreateAuthSessionParams{
			UserID:           input.UserID,
			RefreshTokenHash: refreshHash,
			DeviceName:       input.DeviceName,
			DevicePlatform:   input.DevicePlatform,
			UserAgent:        input.UserAgent,
			IPAddress:        input.IPAddress,
			ExpiresAt:        refreshExpiresAt,
		},
	)
	if err != nil {
		return AuthSessionResult{},
			fmt.Errorf(
				"create authentication session: %w",
				err,
			)
	}

	accessToken, accessExpiresAt, err :=
		s.generateAccessToken(
			input.UserID,
			email,
			now,
		)
	if err != nil {
		// The session exists but no usable token pair can be returned.
		// Revoke it rather than leaving an orphaned active session.
		_ = s.SessionStore.RevokeByRefreshTokenHash(
			ctx,
			refreshHash,
		)

		return AuthSessionResult{},
			fmt.Errorf(
				"generate access token: %w",
				err,
			)
	}

	return AuthSessionResult{
		Session: session,
		Tokens: AuthTokens{
			AccessToken:      accessToken,
			RefreshToken:     refreshToken,
			TokenType:        "Bearer",
			AccessExpiresAt:  accessExpiresAt,
			RefreshExpiresAt: refreshExpiresAt,
		},
	}, nil
}

// Refresh validates an active refresh credential and atomically rotates
// it. The old credential becomes unusable immediately after success.
func (s *AuthSessionService) Refresh(
	ctx context.Context,
	refreshToken string,
) (AuthSessionResult, error) {
	refreshToken = strings.TrimSpace(
		refreshToken,
	)

	if refreshToken == "" {
		return AuthSessionResult{},
			ErrRefreshTokenInvalid
	}

	currentHash := hashRefreshToken(
		refreshToken,
	)

	session, err :=
		s.SessionStore.GetActiveByRefreshTokenHash(
			ctx,
			currentHash,
		)
	if err != nil {
		if errors.Is(
			err,
			repository.ErrAuthSessionNotFound,
		) {
			// The credential is not the current active refresh hash.
			//
			// It may simply be unknown/expired/revoked, or it may be a
			// previously consumed refresh credential being replayed.
			//
			// Historical matches are security-sensitive: revoke the
			// associated session/token family before returning the same
			// generic invalid-token error used for unknown credentials.
			consumedSessionID, historyErr :=
				s.SessionStore.
					GetSessionIDByConsumedRefreshTokenHash(
						ctx,
						currentHash,
					)

			if historyErr == nil {
				if revokeErr :=
					s.SessionStore.RevokeByID(
						ctx,
						consumedSessionID,
					); revokeErr != nil {

					return AuthSessionResult{},
						fmt.Errorf(
							"revoke replayed authentication session: %w",
							revokeErr,
						)
				}

				return AuthSessionResult{},
					ErrRefreshTokenInvalid
			}

			if errors.Is(
				historyErr,
				repository.ErrAuthSessionNotFound,
			) {
				return AuthSessionResult{},
					ErrRefreshTokenInvalid
			}

			return AuthSessionResult{},
				fmt.Errorf(
					"check refresh-token replay history: %w",
					historyErr,
				)
		}

		return AuthSessionResult{},
			fmt.Errorf(
				"load authentication session: %w",
				err,
			)
	}

	user, err := s.UserStore.GetByID(
		ctx,
		session.UserID,
	)
	if err != nil {
		return AuthSessionResult{},
			ErrRefreshTokenInvalid
	}

	if user.IsSuspended {
		return AuthSessionResult{},
			ErrRefreshTokenInvalid
	}

	newRefreshToken, err :=
		generateRefreshToken()
	if err != nil {
		return AuthSessionResult{},
			fmt.Errorf(
				"generate refresh token: %w",
				err,
			)
	}

	newHash := hashRefreshToken(
		newRefreshToken,
	)

	now := s.now()

	newRefreshExpiresAt := now.Add(
		s.refreshTTL(),
	)

	rotatedSession, err :=
		s.SessionStore.RotateRefreshToken(
			ctx,
			session.ID,
			currentHash,
			newHash,
			newRefreshExpiresAt,
		)
	if err != nil {
		if errors.Is(
			err,
			repository.ErrAuthSessionRotationConflict,
		) {
			return AuthSessionResult{},
				ErrRefreshTokenInvalid
		}

		return AuthSessionResult{},
			fmt.Errorf(
				"rotate refresh token: %w",
				err,
			)
	}

	accessToken, accessExpiresAt, err :=
		s.generateAccessToken(
			session.UserID,
			user.Email,
			now,
		)
	if err != nil {
		// Rotation has already happened and the caller does not know
		// the new refresh credential. Revoke the newly rotated session
		// rather than leaving an inaccessible active session.
		_ = s.SessionStore.RevokeByRefreshTokenHash(
			ctx,
			newHash,
		)

		return AuthSessionResult{},
			fmt.Errorf(
				"generate access token: %w",
				err,
			)
	}

	return AuthSessionResult{
		Session: rotatedSession,
		Tokens: AuthTokens{
			AccessToken:      accessToken,
			RefreshToken:     newRefreshToken,
			TokenType:        "Bearer",
			AccessExpiresAt:  accessExpiresAt,
			RefreshExpiresAt: newRefreshExpiresAt,
		},
	}, nil
}

// Logout revokes the session represented by the supplied refresh token.
//
// The operation is intentionally idempotent. Unknown credentials do not
// reveal whether a session ever existed.
func (s *AuthSessionService) Logout(
	ctx context.Context,
	refreshToken string,
) error {
	refreshToken = strings.TrimSpace(
		refreshToken,
	)

	if refreshToken == "" {
		return nil
	}

	refreshHash := hashRefreshToken(
		refreshToken,
	)

	if err := s.SessionStore.RevokeByRefreshTokenHash(
		ctx,
		refreshHash,
	); err != nil {
		return fmt.Errorf(
			"revoke authentication session: %w",
			err,
		)
	}

	return nil
}

// LogoutAll revokes every active session belonging to the user.
func (s *AuthSessionService) LogoutAll(
	ctx context.Context,
	userID int,
) (int64, error) {
	if userID <= 0 {
		return 0, errors.New(
			"user id is required",
		)
	}

	count, err :=
		s.SessionStore.RevokeAllForUser(
			ctx,
			userID,
		)
	if err != nil {
		return 0, fmt.Errorf(
			"revoke user authentication sessions: %w",
			err,
		)
	}

	return count, nil
}

func (s *AuthSessionService) generateAccessToken(
	userID int,
	email string,
	now time.Time,
) (string, time.Time, error) {
	expiresAt := now.Add(
		s.accessTTL(),
	)

	token, err :=
		s.JWTService.GenerateUserTokenWithExpiry(
			userID,
			email,
			now,
			expiresAt,
		)
	if err != nil {
		return "", time.Time{}, err
	}

	return token, expiresAt, nil
}

func (s *AuthSessionService) accessTTL() time.Duration {
	if s.AccessTokenTTL <= 0 {
		return DefaultAccessTokenTTL
	}

	return s.AccessTokenTTL
}

func (s *AuthSessionService) refreshTTL() time.Duration {
	if s.RefreshTokenTTL <= 0 {
		return DefaultRefreshTokenTTL
	}

	return s.RefreshTokenTTL
}

func (s *AuthSessionService) now() time.Time {
	if s.Now == nil {
		return time.Now()
	}

	return s.Now()
}

func generateRefreshToken() (string, error) {
	raw := make(
		[]byte,
		refreshTokenBytes,
	)

	if _, err := rand.Read(raw); err != nil {
		return "", err
	}

	return base64.RawURLEncoding.EncodeToString(
		raw,
	), nil
}

func hashRefreshToken(
	refreshToken string,
) string {
	sum := sha256.Sum256(
		[]byte(refreshToken),
	)

	return hex.EncodeToString(
		sum[:],
	)
}
