package services

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"strings"

	"music-api/internal/models"
	"music-api/internal/repository"

	"github.com/jackc/pgx/v5"
	"google.golang.org/api/idtoken"
)

const googleAuthProvider = "GOOGLE"

var (
	ErrGoogleAuthNotConfigured = errors.New(
		"google authentication is not configured",
	)

	ErrInvalidGoogleToken = errors.New(
		"invalid google identity token",
	)

	ErrGoogleEmailNotVerified = errors.New(
		"google email is not verified",
	)

	ErrGoogleAccountLinkRequired = errors.New(
		"sign in with your existing Salem-X account before linking this Google account",
	)
)

type GoogleAuthService struct {
	userService  *UserService
	identityRepo *repository.AuthIdentityRepository
	clientIDs    []string
}

func parseClientIDs(raw string) []string {
	var ids []string
	for _, part := range strings.Split(raw, ",") {
		cleaned := strings.TrimSpace(part)
		if cleaned != "" {
			ids = append(ids, cleaned)
		}
	}
	return ids
}

func NewGoogleAuthService(
	userService *UserService,
	identityRepo *repository.AuthIdentityRepository,
	clientID string,
) *GoogleAuthService {
	return &GoogleAuthService{
		userService:  userService,
		identityRepo: identityRepo,
		clientIDs:    parseClientIDs(clientID),
	}
}

func (s *GoogleAuthService) Authenticate(
	ctx context.Context,
	rawIDToken string,
) (models.User, error) {
	if len(s.clientIDs) == 0 {
		return models.User{},
			ErrGoogleAuthNotConfigured
	}

	rawIDToken = strings.TrimSpace(rawIDToken)

	if rawIDToken == "" {
		return models.User{},
			ErrInvalidGoogleToken
	}

	var payload *idtoken.Payload
	var lastErr error
	for _, cid := range s.clientIDs {
		payload, lastErr = idtoken.Validate(
			ctx,
			rawIDToken,
			cid,
		)
		if lastErr == nil {
			break
		}
	}

	if payload == nil {
		return models.User{},
			ErrInvalidGoogleToken
	}

	subject := googleStringClaim(
		payload.Claims,
		"sub",
	)

	email := strings.ToLower(
		strings.TrimSpace(
			googleStringClaim(
				payload.Claims,
				"email",
			),
		),
	)

	name := strings.TrimSpace(
		googleStringClaim(
			payload.Claims,
			"name",
		),
	)

	hostedDomain := strings.TrimSpace(
		googleStringClaim(
			payload.Claims,
			"hd",
		),
	)

	emailVerified :=
		googleBoolClaim(
			payload.Claims,
			"email_verified",
		)

	if subject == "" || email == "" {
		return models.User{},
			ErrInvalidGoogleToken
	}

	if !emailVerified {
		return models.User{},
			ErrGoogleEmailNotVerified
	}

	// First choice is always Google's stable provider subject.
	// Email is not used as the provider identity.
	user, err :=
		s.identityRepo.GetUserByProviderSubject(
			ctx,
			googleAuthProvider,
			subject,
		)

	if err == nil {
		return user, nil
	}

	if !errors.Is(err, pgx.ErrNoRows) {
		return models.User{}, err
	}

	// No provider link exists yet. Check whether Salem-X
	// already has an account using this email.
	existingUser, err :=
		s.userService.GetByEmail(
			ctx,
			email,
		)

	if err == nil {
		// Automatic linking is intentionally restricted.
		//
		// Google documents that it is authoritative for Gmail,
		// or for a verified Google Workspace address carrying
		// the hosted-domain (hd) claim.
		if !googleAuthoritativeForEmail(
			email,
			hostedDomain,
		) {
			return models.User{},
				ErrGoogleAccountLinkRequired
		}

		if !existingUser.EmailVerified {
			if err :=
				s.userService.MarkEmailVerified(
					ctx,
					existingUser.ID,
				); err != nil {
				return models.User{}, err
			}
		}

		if err :=
			s.identityRepo.Link(
				ctx,
				existingUser.ID,
				googleAuthProvider,
				subject,
				email,
			); err != nil {

			if errors.Is(
				err,
				repository.ErrAuthIdentityConflict,
			) {
				linkedUser, lookupErr :=
					s.identityRepo.
						GetUserByProviderSubject(
							ctx,
							googleAuthProvider,
							subject,
						)

				if lookupErr == nil &&
					linkedUser.ID ==
						existingUser.ID {
					return linkedUser, nil
				}

				return models.User{},
					ErrGoogleAccountLinkRequired
			}

			return models.User{}, err
		}

		return s.userService.GetByID(
			ctx,
			existingUser.ID,
		)
	}

	if !errors.Is(err, pgx.ErrNoRows) {
		return models.User{}, err
	}

	if name == "" {
		name = googleFallbackName(email)
	}

	password, err :=
		newFederatedAccountPassword()
	if err != nil {
		return models.User{}, err
	}

	user, err =
		s.userService.Register(
			ctx,
			name,
			email,
			password,
		)
	if err != nil {
		// A concurrent request may have created the account
		// between the lookup above and this INSERT.
		if errors.Is(
			err,
			ErrUserAlreadyExists,
		) {
			return s.Authenticate(
				ctx,
				rawIDToken,
			)
		}

		return models.User{}, err
	}

	if err :=
		s.userService.MarkEmailVerified(
			ctx,
			user.ID,
		); err != nil {
		return models.User{}, err
	}

	if err :=
		s.identityRepo.Link(
			ctx,
			user.ID,
			googleAuthProvider,
			subject,
			email,
		); err != nil {
		return models.User{}, err
	}

	return s.userService.GetByID(
		ctx,
		user.ID,
	)
}

func googleStringClaim(
	claims map[string]interface{},
	key string,
) string {
	value, ok := claims[key]
	if !ok {
		return ""
	}

	text, ok := value.(string)
	if !ok {
		return ""
	}

	return text
}

func googleBoolClaim(
	claims map[string]interface{},
	key string,
) bool {
	value, ok := claims[key]
	if !ok {
		return false
	}

	boolean, ok := value.(bool)
	return ok && boolean
}

func googleAuthoritativeForEmail(
	email string,
	hostedDomain string,
) bool {
	return strings.HasSuffix(
		strings.ToLower(email),
		"@gmail.com",
	) ||
		strings.TrimSpace(
			hostedDomain,
		) != ""
}

func googleFallbackName(
	email string,
) string {
	beforeAt, _, found :=
		strings.Cut(email, "@")

	if found &&
		strings.TrimSpace(beforeAt) != "" {
		return beforeAt
	}

	return "Salem-X User"
}

func newFederatedAccountPassword() (
	string,
	error,
) {
	buffer := make([]byte, 32)

	if _, err := rand.Read(buffer); err != nil {
		return "", err
	}

	return base64.RawURLEncoding.
		EncodeToString(buffer), nil
}
