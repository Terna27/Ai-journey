package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"music-api/internal/models"
	"music-api/internal/services"

	"github.com/jackc/pgx/v5"
)

// fakeUserLookup is an in-memory UserLookup used to verify the
// authorization middleware without connecting to PostgreSQL.
type fakeUserLookup struct {
	users map[int]models.User
}

func (f *fakeUserLookup) GetByID(
	ctx context.Context,
	id int,
) (models.User, error) {
	user, ok := f.users[id]

	if !ok {
		return models.User{}, pgx.ErrNoRows
	}

	return user, nil
}

func newAdminTestUser(
	role string,
	suspended bool,
) models.User {
	return models.User{
		ID:            7,
		Name:          "Admin Test User",
		Email:         "admin-test@example.com",
		EmailVerified: true,
		PlatformRole:  role,
		IsSuspended:   suspended,
	}
}

// newAdminTestChain builds the same middleware chain used by admin
// routes: JWTAuth -> RequireAdmin/RequireSuperAdmin -> handler.
func newAdminTestChain(
	t *testing.T,
	repo *fakeUserLookup,
	superAdminOnly bool,
) (*http.ServeMux, *services.JWTService) {
	t.Helper()

	jwtService := services.NewJWTService("admin-middleware-test-secret")

	inner := http.HandlerFunc(
		func(
			w http.ResponseWriter,
			r *http.Request,
		) {
			role, ok :=
				PlatformRoleFromContext(
					r.Context(),
				)

			if !ok {
				t.Fatal("expected platform role in request context")
			}

			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(role))
		},
	)

	var guarded http.Handler

	if superAdminOnly {
		guarded = RequireSuperAdmin(repo, inner)
	} else {
		guarded = RequireAdmin(repo, inner)
	}

	mux := http.NewServeMux()

	mux.Handle(
		"GET /api/v1/admin/overview",
		JWTAuth(jwtService, guarded),
	)

	return mux, jwtService
}

func performAdminTestRequest(
	t *testing.T,
	mux *http.ServeMux,
	jwtService *services.JWTService,
	userID int,
) *httptest.ResponseRecorder {
	t.Helper()

	var token string

	if userID > 0 {
		generated, err := jwtService.GenerateUserToken(
			userID,
			"admin-test@example.com",
		)
		if err != nil {
			t.Fatalf("failed to generate test token: %v", err)
		}

		token = generated
	}

	req := httptest.NewRequest(
		http.MethodGet,
		"/api/v1/admin/overview",
		nil,
	)

	if token != "" {
		req.Header.Set(
			"Authorization",
			"Bearer "+token,
		)
	}

	rec := httptest.NewRecorder()

	mux.ServeHTTP(rec, req)

	return rec
}

// TestRequireAdminRejectsMissingToken verifies that unauthenticated
// requests never reach the admin handler.
func TestRequireAdminRejectsMissingToken(t *testing.T) {
	repo := &fakeUserLookup{
		users: map[int]models.User{},
	}

	mux, jwtService :=
		newAdminTestChain(t, repo, false)

	rec := performAdminTestRequest(
		t,
		mux,
		jwtService,
		0,
	)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf(
			"expected status %d, got %d; body=%s",
			http.StatusUnauthorized,
			rec.Code,
			rec.Body.String(),
		)
	}
}

// TestRequireAdminRejectsNormalUser verifies the core security rule:
// a verified, unsuspended USER calling an admin endpoint receives
// 403 Forbidden, not just a hidden UI.
func TestRequireAdminRejectsNormalUser(t *testing.T) {
	repo := &fakeUserLookup{
		users: map[int]models.User{
			7: newAdminTestUser(
				models.PlatformRoleUser,
				false,
			),
		},
	}

	mux, jwtService :=
		newAdminTestChain(t, repo, false)

	rec := performAdminTestRequest(
		t,
		mux,
		jwtService,
		7,
	)

	if rec.Code != http.StatusForbidden {
		t.Fatalf(
			"expected status %d, got %d; body=%s",
			http.StatusForbidden,
			rec.Code,
			rec.Body.String(),
		)
	}

	if !strings.Contains(
		rec.Body.String(),
		`"code":"ADMIN_REQUIRED"`,
	) {
		t.Fatalf(
			"expected ADMIN_REQUIRED response, got %s",
			rec.Body.String(),
		)
	}
}

// TestRequireAdminAcceptsAdminAndSuperAdmin verifies both admin
// tiers pass RequireAdmin and that the acting role reaches the
// handler through the request context.
func TestRequireAdminAcceptsAdminAndSuperAdmin(t *testing.T) {
	for _, role := range []string{
		models.PlatformRoleAdmin,
		models.PlatformRoleSuperAdmin,
	} {
		repo := &fakeUserLookup{
			users: map[int]models.User{
				7: newAdminTestUser(role, false),
			},
		}

		mux, jwtService :=
			newAdminTestChain(t, repo, false)

		rec := performAdminTestRequest(
			t,
			mux,
			jwtService,
			7,
		)

		if rec.Code != http.StatusOK {
			t.Fatalf(
				"role %s: expected status %d, got %d; body=%s",
				role,
				http.StatusOK,
				rec.Code,
				rec.Body.String(),
			)
		}

		if rec.Body.String() != role {
			t.Fatalf(
				"role %s: expected context role %s, got %s",
				role,
				role,
				rec.Body.String(),
			)
		}
	}
}

// TestRequireAdminRejectsSuspendedAdmin verifies that suspension is
// enforced on every request: a still-valid token does not keep a
// suspended admin inside the admin surface.
func TestRequireAdminRejectsSuspendedAdmin(t *testing.T) {
	repo := &fakeUserLookup{
		users: map[int]models.User{
			7: newAdminTestUser(
				models.PlatformRoleAdmin,
				true,
			),
		},
	}

	mux, jwtService :=
		newAdminTestChain(t, repo, false)

	rec := performAdminTestRequest(
		t,
		mux,
		jwtService,
		7,
	)

	if rec.Code != http.StatusForbidden {
		t.Fatalf(
			"expected status %d, got %d; body=%s",
			http.StatusForbidden,
			rec.Code,
			rec.Body.String(),
		)
	}

	if !strings.Contains(
		rec.Body.String(),
		`"code":"ACCOUNT_SUSPENDED"`,
	) {
		t.Fatalf(
			"expected ACCOUNT_SUSPENDED response, got %s",
			rec.Body.String(),
		)
	}
}

// TestRequireSuperAdminRejectsPlainAdmin verifies that a plain ADMIN
// cannot reach SUPER_ADMIN-only endpoints.
func TestRequireSuperAdminRejectsPlainAdmin(t *testing.T) {
	repo := &fakeUserLookup{
		users: map[int]models.User{
			7: newAdminTestUser(
				models.PlatformRoleAdmin,
				false,
			),
		},
	}

	mux, jwtService :=
		newAdminTestChain(t, repo, true)

	rec := performAdminTestRequest(
		t,
		mux,
		jwtService,
		7,
	)

	if rec.Code != http.StatusForbidden {
		t.Fatalf(
			"expected status %d, got %d; body=%s",
			http.StatusForbidden,
			rec.Code,
			rec.Body.String(),
		)
	}

	if !strings.Contains(
		rec.Body.String(),
		`"code":"SUPER_ADMIN_REQUIRED"`,
	) {
		t.Fatalf(
			"expected SUPER_ADMIN_REQUIRED response, got %s",
			rec.Body.String(),
		)
	}
}

// TestRequireSuperAdminAcceptsSuperAdmin verifies the SUPER_ADMIN
// tier passes RequireSuperAdmin.
func TestRequireSuperAdminAcceptsSuperAdmin(t *testing.T) {
	repo := &fakeUserLookup{
		users: map[int]models.User{
			7: newAdminTestUser(
				models.PlatformRoleSuperAdmin,
				false,
			),
		},
	}

	mux, jwtService :=
		newAdminTestChain(t, repo, true)

	rec := performAdminTestRequest(
		t,
		mux,
		jwtService,
		7,
	)

	if rec.Code != http.StatusOK {
		t.Fatalf(
			"expected status %d, got %d; body=%s",
			http.StatusOK,
			rec.Code,
			rec.Body.String(),
		)
	}
}

// TestRequireAdminRejectsUnknownUser verifies that a token for a
// deleted account is rejected.
func TestRequireAdminRejectsUnknownUser(t *testing.T) {
	repo := &fakeUserLookup{
		users: map[int]models.User{},
	}

	mux, jwtService :=
		newAdminTestChain(t, repo, false)

	rec := performAdminTestRequest(
		t,
		mux,
		jwtService,
		99,
	)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf(
			"expected status %d, got %d; body=%s",
			http.StatusUnauthorized,
			rec.Code,
			rec.Body.String(),
		)
	}
}

// TestRequireVerifiedUserRejectsSuspendedUser verifies that account
// suspension blocks every authenticated route, immediately, even for
// tokens issued before the suspension.
func TestRequireVerifiedUserRejectsSuspendedUser(t *testing.T) {
	repo := &fakeUserLookup{
		users: map[int]models.User{
			7: newAdminTestUser(
				models.PlatformRoleUser,
				true,
			),
		},
	}

	jwtService := services.NewJWTService("suspension-test-secret")

	reached := false

	mux := http.NewServeMux()

	mux.Handle(
		"GET /api/v1/me/playlists",
		JWTAuth(
			jwtService,
			RequireVerifiedUser(
				repo,
				http.HandlerFunc(
					func(
						w http.ResponseWriter,
						r *http.Request,
					) {
						reached = true
						w.WriteHeader(http.StatusOK)
					},
				),
			),
		),
	)

	token, err := jwtService.GenerateUserToken(
		7,
		"admin-test@example.com",
	)
	if err != nil {
		t.Fatalf("failed to generate test token: %v", err)
	}

	req := httptest.NewRequest(
		http.MethodGet,
		"/api/v1/me/playlists",
		nil,
	)

	req.Header.Set(
		"Authorization",
		"Bearer "+token,
	)

	rec := httptest.NewRecorder()

	mux.ServeHTTP(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf(
			"expected status %d, got %d; body=%s",
			http.StatusForbidden,
			rec.Code,
			rec.Body.String(),
		)
	}

	if !strings.Contains(
		rec.Body.String(),
		`"code":"ACCOUNT_SUSPENDED"`,
	) {
		t.Fatalf(
			"expected ACCOUNT_SUSPENDED response, got %s",
			rec.Body.String(),
		)
	}

	if reached {
		t.Fatal(
			"suspended user must not reach an authenticated handler",
		)
	}
}
