package middleware

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"music-api/internal/models"
	"music-api/internal/repository"
	"music-api/internal/services"

	"github.com/jackc/pgx/v5"
)

type authContextKey string

const (
	userIDKey       authContextKey = "user_id"
	artistIDKey     authContextKey = "artist_id"
	platformRoleKey authContextKey = "platform_role"
)

type authErrorResponse struct {
	Error authAPIError `json:"error"`
}

type authAPIError struct {
	Code    string `json:"code"`
	Message string `json:"message"`
}

// JWTAuth authenticates both the new user tokens and temporary legacy
// artist tokens.
func JWTAuth(
	jwtService *services.JWTService,
	next http.Handler,
) http.Handler {
	return http.HandlerFunc(
		func(
			w http.ResponseWriter,
			r *http.Request,
		) {
			authHeader := strings.TrimSpace(
				r.Header.Get("Authorization"),
			)

			if authHeader == "" {
				writeAuthError(
					w,
					http.StatusUnauthorized,
					"AUTHENTICATION_REQUIRED",
					"authorization token is required",
				)
				return
			}

			parts := strings.Fields(
				authHeader,
			)

			if len(parts) != 2 ||
				!strings.EqualFold(
					parts[0],
					"Bearer",
				) ||
				parts[1] == "" {

				writeAuthError(
					w,
					http.StatusUnauthorized,
					"INVALID_AUTHORIZATION_HEADER",
					"authorization header must use Bearer token",
				)
				return
			}

			identity, err :=
				jwtService.ValidateIdentity(
					parts[1],
				)

			if err != nil {
				writeAuthError(
					w,
					http.StatusUnauthorized,
					"INVALID_TOKEN",
					"invalid or expired authentication token",
				)
				return
			}

			ctx := r.Context()

			if identity.UserID > 0 {
				SetUserID(
					ctx,
					strconv.Itoa(
						identity.UserID,
					),
				)

				ctx = WithUserID(
					ctx,
					identity.UserID,
				)
			}

			// Temporary support for old artist JWTs.
			if identity.ArtistID > 0 {
				SetUserID(
					ctx,
					strconv.Itoa(
						identity.ArtistID,
					),
				)

				ctx = context.WithValue(
					ctx,
					artistIDKey,
					identity.ArtistID,
				)
			}

			next.ServeHTTP(
				w,
				r.WithContext(ctx),
			)
		},
	)
}

// RequireVerifiedUser ensures that the authenticated user has
// verified ownership of their email address.
//
// This middleware must run after JWTAuth.
func RequireVerifiedUser(
	userRepo UserLookup,
	next http.Handler,
) http.Handler {
	return http.HandlerFunc(
		func(
			w http.ResponseWriter,
			r *http.Request,
		) {
			userID, ok :=
				UserIDFromContext(
					r.Context(),
				)

			if !ok {
				// Legacy artist tokens do not contain user_id.
				//
				// We intentionally do not treat artist_id as user_id.
				// Those are separate identities and their numeric values
				// must never be assumed to match.
				writeAuthError(
					w,
					http.StatusUnauthorized,
					"USER_AUTHENTICATION_REQUIRED",
					"a user authentication token is required for this action",
				)
				return
			}

			user, err :=
				userRepo.GetByID(
					r.Context(),
					userID,
				)

			if err != nil {
				if errors.Is(
					err,
					pgx.ErrNoRows,
				) {
					writeAuthError(
						w,
						http.StatusUnauthorized,
						"USER_NOT_FOUND",
						"authenticated user could not be found",
					)
					return
				}

				writeAuthError(
					w,
					http.StatusInternalServerError,
					"INTERNAL_ERROR",
					"failed to verify user account",
				)
				return
			}

			// Suspension is enforced here, on every authenticated
			// request, rather than at token issue time. The JWT is
			// long-lived (24h); re-checking the account row means a
			// suspension takes effect immediately even for tokens
			// issued before the suspension.
			if user.IsSuspended {
				writeAuthError(
					w,
					http.StatusForbidden,
					"ACCOUNT_SUSPENDED",
					"this account has been suspended",
				)
				return
			}

			if !user.EmailVerified {
				writeAuthError(
					w,
					http.StatusForbidden,
					"EMAIL_VERIFICATION_REQUIRED",
					"verify your email address before performing this action",
				)
				return
			}

			next.ServeHTTP(
				w,
				r,
			)
		},
	)
}

// UserLookup is the minimal user-repository surface the admin
// authorization middleware needs. *repository.UserRepository
// satisfies it, so the wiring in cmd/server stays unchanged while
// the middleware remains unit-testable without a database.
type UserLookup interface {
	GetByID(
		ctx context.Context,
		id int,
	) (models.User, error)
}

// RequireAdmin restricts a route to ADMIN and SUPER_ADMIN users.
//
// Like RequireVerifiedUser, it re-reads the user row on every
// request. The platform role lives only in the database — never in
// the JWT — so role changes take effect immediately, and suspended
// admins are rejected even with a still-valid token.
//
// On success the caller's platform role is stored in the request
// context so admin services can apply privilege rules (for example,
// ADMIN may not suspend SUPER_ADMIN) without a second lookup.
//
// This middleware must run after JWTAuth.
func RequireAdmin(
	userRepo UserLookup,
	next http.Handler,
) http.Handler {
	return requirePlatformRole(
		userRepo,
		next,
		false,
	)
}

// RequireSuperAdmin restricts a route to SUPER_ADMIN users only.
// It must run after JWTAuth.
func RequireSuperAdmin(
	userRepo UserLookup,
	next http.Handler,
) http.Handler {
	return requirePlatformRole(
		userRepo,
		next,
		true,
	)
}

func requirePlatformRole(
	userRepo UserLookup,
	next http.Handler,
	superAdminOnly bool,
) http.Handler {
	return http.HandlerFunc(
		func(
			w http.ResponseWriter,
			r *http.Request,
		) {
			userID, ok :=
				UserIDFromContext(
					r.Context(),
				)

			if !ok {
				writeAuthError(
					w,
					http.StatusUnauthorized,
					"USER_AUTHENTICATION_REQUIRED",
					"a user authentication token is required for this action",
				)
				return
			}

			user, err :=
				userRepo.GetByID(
					r.Context(),
					userID,
				)

			if err != nil {
				if errors.Is(
					err,
					pgx.ErrNoRows,
				) {
					writeAuthError(
						w,
						http.StatusUnauthorized,
						"USER_NOT_FOUND",
						"authenticated user could not be found",
					)
					return
				}

				writeAuthError(
					w,
					http.StatusInternalServerError,
					"INTERNAL_ERROR",
					"failed to verify user account",
				)
				return
			}

			if user.IsSuspended {
				writeAuthError(
					w,
					http.StatusForbidden,
					"ACCOUNT_SUSPENDED",
					"this account has been suspended",
				)
				return
			}

			if user.PlatformRole != models.PlatformRoleAdmin &&
				user.PlatformRole != models.PlatformRoleSuperAdmin {
				writeAuthError(
					w,
					http.StatusForbidden,
					"ADMIN_REQUIRED",
					"administrator privileges are required for this action",
				)
				return
			}

			if superAdminOnly &&
				user.PlatformRole != models.PlatformRoleSuperAdmin {
				writeAuthError(
					w,
					http.StatusForbidden,
					"SUPER_ADMIN_REQUIRED",
					"super administrator privileges are required for this action",
				)
				return
			}

			ctx := context.WithValue(
				r.Context(),
				platformRoleKey,
				user.PlatformRole,
			)

			next.ServeHTTP(
				w,
				r.WithContext(ctx),
			)
		},
	)
}

// RequireArtist converts the authenticated user identity into an artist
// identity for artist-only routes.
//
// Legacy artist tokens already contain artist_id and pass through.
func RequireArtist(
	artistRepo *repository.ArtistRepository,
	next http.Handler,
) http.Handler {
	return http.HandlerFunc(
		func(
			w http.ResponseWriter,
			r *http.Request,
		) {
			// Temporary legacy compatibility.
			if _, ok :=
				ArtistIDFromContext(
					r.Context(),
				); ok {

				next.ServeHTTP(
					w,
					r,
				)
				return
			}

			userID, ok :=
				UserIDFromContext(
					r.Context(),
				)

			if !ok {
				writeAuthError(
					w,
					http.StatusUnauthorized,
					"AUTHENTICATION_REQUIRED",
					"user authentication is required",
				)
				return
			}

			artist, err :=
				artistRepo.GetByUserID(
					r.Context(),
					userID,
				)

			if err != nil {
				if errors.Is(
					err,
					pgx.ErrNoRows,
				) {
					writeAuthError(
						w,
						http.StatusForbidden,
						"ARTIST_PROFILE_REQUIRED",
						"an artist profile is required for this action",
					)
					return
				}

				writeAuthError(
					w,
					http.StatusInternalServerError,
					"INTERNAL_ERROR",
					"failed to verify artist profile",
				)
				return
			}

			ctx := context.WithValue(
				r.Context(),
				artistIDKey,
				artist.ID,
			)

			next.ServeHTTP(
				w,
				r.WithContext(ctx),
			)
		},
	)
}

// WithUserID returns a context carrying an authenticated user identity.
//
// Authentication middleware uses the same private context key. Keeping both
// the writer and reader in this package prevents handlers and tests from
// depending on the underlying context-key representation.
func WithUserID(
	ctx context.Context,
	userID int,
) context.Context {
	if userID <= 0 {
		return ctx
	}

	return context.WithValue(
		ctx,
		userIDKey,
		userID,
	)
}

// WithPlatformRole returns a context carrying a platform role.
func WithPlatformRole(
	ctx context.Context,
	role string,
) context.Context {
	return context.WithValue(
		ctx,
		platformRoleKey,
		role,
	)
}

func UserIDFromContext(
	ctx context.Context,
) (int, bool) {
	userID, ok :=
		ctx.Value(
			userIDKey,
		).(int)

	if !ok || userID <= 0 {
		return 0, false
	}

	return userID, true
}

func ArtistIDFromContext(
	ctx context.Context,
) (int, bool) {
	artistID, ok :=
		ctx.Value(
			artistIDKey,
		).(int)

	if !ok || artistID <= 0 {
		return 0, false
	}

	return artistID, true
}

// PlatformRoleFromContext returns the platform role stored by
// RequireAdmin / RequireSuperAdmin. The bool is false on routes that
// do not run through those middlewares.
func PlatformRoleFromContext(
	ctx context.Context,
) (string, bool) {
	role, ok :=
		ctx.Value(
			platformRoleKey,
		).(string)

	if !ok || role == "" {
		return "", false
	}

	return role, true
}

func writeAuthError(
	w http.ResponseWriter,
	status int,
	code string,
	message string,
) {
	w.Header().Set(
		"Content-Type",
		"application/json",
	)

	w.WriteHeader(status)

	_ = json.NewEncoder(
		w,
	).Encode(
		authErrorResponse{
			Error: authAPIError{
				Code:    code,
				Message: message,
			},
		},
	)
}

// OptionalJWTAuth preserves public access while attaching a user identity
// when a valid Bearer token is supplied.
//
// No Authorization header:
//
//	request continues anonymously.
//
// Authorization header supplied:
//
//	it must be a valid Bearer token; malformed or expired credentials
//	receive the same authentication errors as protected routes.
func OptionalJWTAuth(
	jwtService *services.JWTService,
	next http.Handler,
) http.Handler {
	return http.HandlerFunc(
		func(
			w http.ResponseWriter,
			r *http.Request,
		) {
			authHeader := strings.TrimSpace(
				r.Header.Get("Authorization"),
			)

			if authHeader == "" {
				next.ServeHTTP(w, r)
				return
			}

			parts := strings.Fields(authHeader)

			if len(parts) != 2 ||
				!strings.EqualFold(parts[0], "Bearer") ||
				parts[1] == "" {
				writeAuthError(
					w,
					http.StatusUnauthorized,
					"INVALID_AUTHORIZATION_HEADER",
					"authorization header must use Bearer token",
				)
				return
			}

			identity, err :=
				jwtService.ValidateIdentity(
					parts[1],
				)
			if err != nil {
				writeAuthError(
					w,
					http.StatusUnauthorized,
					"INVALID_TOKEN",
					"invalid or expired authentication token",
				)
				return
			}

			ctx := r.Context()

			/*
			 * Reel personalization is user-specific.
			 *
			 * Temporary legacy artist-only tokens intentionally remain
			 * anonymous here because artist_id and user_id are different
			 * identities and must never be treated as interchangeable.
			 */
			if identity.UserID > 0 {
				SetUserID(
					ctx,
					strconv.Itoa(identity.UserID),
				)

				ctx = WithUserID(
					ctx,
					identity.UserID,
				)
			}

			next.ServeHTTP(
				w,
				r.WithContext(ctx),
			)
		},
	)
}

// OptionalJWTAuth preserves public access while attaching a user identity
// when a valid Bearer token is supplied.
//
// No Authorization header:
//
//	request continues anonymously.
//
// Authorization header supplied:
//
//	it must be a valid Bearer token; malformed or expired credentials
//	receive the same authentication errors as protected routes.
