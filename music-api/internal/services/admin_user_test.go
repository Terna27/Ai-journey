package services

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"testing"

	"music-api/internal/models"
	"music-api/internal/repository"

	"github.com/jackc/pgx/v5"
)

// fakeAdminAudit records one audit-worthy admin action observed by a
// fake repo, mirroring the audit entry the real repository writes in
// the same transaction.
type fakeAdminAudit struct {
	ActorUserID int
	Action      string
	TargetType  string
	TargetID    string
}

// fakeAdminUserRepo is an in-memory AdminRepo used to verify the
// admin privilege rules without connecting to PostgreSQL.
type fakeAdminUserRepo struct {
	users map[int]models.User

	overview models.AdminOverview

	suspended map[int]string
	roles     map[int]string

	audit []fakeAdminAudit
}

func newFakeAdminUserRepo(
	users map[int]models.User,
) *fakeAdminUserRepo {
	return &fakeAdminUserRepo{
		users:     users,
		suspended: map[int]string{},
		roles:     map[int]string{},
	}
}

func (r *fakeAdminUserRepo) GetOverview(
	ctx context.Context,
) (models.AdminOverview, error) {
	return r.overview, nil
}

func (r *fakeAdminUserRepo) ListUsers(
	ctx context.Context,
	filters models.AdminUserListFilters,
) ([]models.AdminUserSummary, error) {
	summaries := []models.AdminUserSummary{}

	for _, user := range r.users {
		summary := models.AdminUserSummary{
			User:             user,
			HasArtistProfile: false,
		}

		summaries = append(
			summaries,
			summary,
		)
	}

	return summaries, nil
}

func (r *fakeAdminUserRepo) CountUsers(
	ctx context.Context,
	filters models.AdminUserListFilters,
) (int64, error) {
	return int64(len(r.users)), nil
}

func (r *fakeAdminUserRepo) GetUserContentCounts(
	ctx context.Context,
	userID int,
) (models.AdminUserContentCounts, error) {
	return models.AdminUserContentCounts{}, nil
}

func (r *fakeAdminUserRepo) SetUserSuspended(
	ctx context.Context,
	userID int,
	suspend bool,
	reason string,
	actorID int,
) (models.User, error) {
	user, ok := r.users[userID]

	if !ok {
		return models.User{},
			repository.ErrAdminUserNotFound
	}

	if suspend && user.IsSuspended {
		return models.User{},
			repository.ErrAdminUserAlreadySuspended
	}

	if !suspend && !user.IsSuspended {
		return models.User{},
			repository.ErrAdminUserNotSuspended
	}

	if suspend {
		user.IsSuspended = true
		r.suspended[userID] = reason
	} else {
		user.IsSuspended = false
		delete(
			r.suspended,
			userID,
		)
	}

	r.users[userID] = user

	auditAction := repository.AuditActionUserSuspend

	if !suspend {
		auditAction = repository.AuditActionUserRestore
	}

	r.audit = append(
		r.audit,
		fakeAdminAudit{
			ActorUserID: actorID,
			Action:      auditAction,
			TargetType:  repository.AuditTargetUser,
			TargetID: strconv.Itoa(
				userID,
			),
		},
	)

	return user, nil
}

func (r *fakeAdminUserRepo) SetUserPlatformRole(
	ctx context.Context,
	userID int,
	role string,
	actorID int,
) (models.User, error) {
	user, ok := r.users[userID]

	if !ok {
		return models.User{},
			repository.ErrAdminUserNotFound
	}

	user.PlatformRole = role
	r.users[userID] = user
	r.roles[userID] = role

	r.audit = append(
		r.audit,
		fakeAdminAudit{
			ActorUserID: actorID,
			Action:      repository.AuditActionUserRoleChange,
			TargetType:  repository.AuditTargetUser,
			TargetID: strconv.Itoa(
				userID,
			),
		},
	)

	return user, nil
}

func (r *fakeAdminUserRepo) DeleteUser(
	ctx context.Context,
	userID int,
	reason string,
	actorID int,
) error {
	_, ok := r.users[userID]
	if !ok {
		return repository.ErrAdminUserNotFound
	}

	for _, a := range r.audit {
		if a.ActorUserID == userID {
			return repository.ErrAdminUserHasAuditHistory
		}
	}

	delete(r.users, userID)
	delete(r.suspended, userID)
	delete(r.roles, userID)

	r.audit = append(
		r.audit,
		fakeAdminAudit{
			ActorUserID: actorID,
			Action:      repository.AuditActionUserDelete,
			TargetType:  repository.AuditTargetUser,
			TargetID: strconv.Itoa(
				userID,
			),
		},
	)

	return nil
}

// fakeAdminAccountReader backs the privilege checks with the same
// account rows the fake admin repo holds.
type fakeAdminAccountReader struct {
	users map[int]models.User
}

func (r *fakeAdminAccountReader) GetByID(
	ctx context.Context,
	id int,
) (models.User, error) {
	user, ok := r.users[id]

	if !ok {
		return models.User{}, pgx.ErrNoRows
	}

	return user, nil
}

// fakeAdminArtistLookup models a user without an artist profile.
type fakeAdminArtistLookup struct {
	artists map[int]models.Artist
}

func (r *fakeAdminArtistLookup) GetByUserID(
	ctx context.Context,
	userID int,
) (models.Artist, error) {
	artist, ok := r.artists[userID]

	if !ok {
		return models.Artist{}, pgx.ErrNoRows
	}

	return artist, nil
}

func newAdminUserServiceTestKit(
	users map[int]models.User,
) (*AdminUserService, *fakeAdminUserRepo) {
	repo := newFakeAdminUserRepo(users)

	service := NewAdminUserService(
		repo,
		&fakeAdminAccountReader{
			users: users,
		},
		&fakeAdminArtistLookup{
			artists: map[int]models.Artist{},
		},
	)

	return service, repo
}

func adminTestUser(
	id int,
	role string,
) models.User {
	return models.User{
		ID:            id,
		Name:          "Admin Test User",
		Email:         "user@example.com",
		EmailVerified: true,
		PlatformRole:  role,
	}
}

// TestAdminSuspendUserRejectsSelfTarget verifies an admin cannot
// suspend their own account.

func (f *fakeAdminUserRepo) ListArtists(
	ctx context.Context,
	search string,
	page int,
	limit int,
) ([]models.AdminManagedArtist, error) {
	return []models.AdminManagedArtist{}, nil
}

func (f *fakeAdminUserRepo) CountArtists(
	ctx context.Context,
	search string,
) (int64, error) {
	return 0, nil
}

func TestAdminSuspendUserRejectsSelfTarget(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleAdmin),
	}

	service, repo :=
		newAdminUserServiceTestKit(users)

	_, err := service.SuspendUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleAdmin,
		},
		1,
		"testing self",
	)

	if !errors.Is(
		err,
		ErrAdminSelfTarget,
	) {
		t.Fatalf(
			"expected ErrAdminSelfTarget, got %v",
			err,
		)
	}

	if repo.users[1].IsSuspended {
		t.Fatal("self-suspension must not be applied")
	}
}

// TestAdminCannotSuspendSuperAdmin verifies a plain ADMIN cannot
// suspend a SUPER_ADMIN.
func TestAdminCannotSuspendSuperAdmin(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleAdmin),
		2: adminTestUser(2, models.PlatformRoleSuperAdmin),
	}

	service, repo :=
		newAdminUserServiceTestKit(users)

	_, err := service.SuspendUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleAdmin,
		},
		2,
		"testing privilege",
	)

	if !errors.Is(
		err,
		ErrAdminInsufficientPrivilege,
	) {
		t.Fatalf(
			"expected ErrAdminInsufficientPrivilege, got %v",
			err,
		)
	}

	if repo.users[2].IsSuspended {
		t.Fatal(
			"ADMIN must not be able to suspend a SUPER_ADMIN",
		)
	}
}

// TestAdminCanSuspendNormalUser verifies the mainline suspension
// path for a plain ADMIN acting on a USER.
func TestAdminCanSuspendNormalUser(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleAdmin),
		2: adminTestUser(2, models.PlatformRoleUser),
	}

	service, repo :=
		newAdminUserServiceTestKit(users)

	user, err := service.SuspendUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleAdmin,
		},
		2,
		"spam",
	)

	if err != nil {
		t.Fatalf("expected suspension to succeed, got %v", err)
	}

	if !user.IsSuspended {
		t.Fatal("expected returned user to be suspended")
	}

	if repo.suspended[2] != "spam" {
		t.Fatalf(
			"expected suspension reason to be stored, got %q",
			repo.suspended[2],
		)
	}
}

// TestSuperAdminCanSuspendAdmin verifies SUPER_ADMIN may suspend a
// plain ADMIN.
func TestSuperAdminCanSuspendAdmin(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleSuperAdmin),
		2: adminTestUser(2, models.PlatformRoleAdmin),
	}

	service, _ :=
		newAdminUserServiceTestKit(users)

	_, err := service.SuspendUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleSuperAdmin,
		},
		2,
		"misconduct",
	)

	if err != nil {
		t.Fatalf(
			"expected SUPER_ADMIN suspension of ADMIN to succeed, got %v",
			err,
		)
	}
}

// TestAdminSuspendUserRejectsLongReason verifies the reason length
// limit.
func TestAdminSuspendUserRejectsLongReason(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleAdmin),
		2: adminTestUser(2, models.PlatformRoleUser),
	}

	service, _ :=
		newAdminUserServiceTestKit(users)

	_, err := service.SuspendUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleAdmin,
		},
		2,
		strings.Repeat("x", 501),
	)

	if !IsAdminValidationError(err) {
		t.Fatalf(
			"expected a validation error, got %v",
			err,
		)
	}
}

// TestAdminRestoreUserRoundTrip verifies suspend then restore
// returns the account to an active state.
func TestAdminRestoreUserRoundTrip(t *testing.T) {
	suspendedUser := adminTestUser(
		2,
		models.PlatformRoleUser,
	)

	suspendedUser.IsSuspended = true

	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleAdmin),
		2: suspendedUser,
	}

	service, repo :=
		newAdminUserServiceTestKit(users)

	user, err := service.RestoreUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleAdmin,
		},
		2,
	)

	if err != nil {
		t.Fatalf("expected restore to succeed, got %v", err)
	}

	if user.IsSuspended {
		t.Fatal("expected returned user to be active")
	}

	if repo.users[2].IsSuspended {
		t.Fatal("expected stored user to be active")
	}
}

// TestAdminSetRoleRequiresSuperAdmin verifies a plain ADMIN cannot
// change platform roles even when the route guard was miswired.
func TestAdminSetRoleRequiresSuperAdmin(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleAdmin),
		2: adminTestUser(2, models.PlatformRoleUser),
	}

	service, repo :=
		newAdminUserServiceTestKit(users)

	_, err := service.SetUserPlatformRole(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleAdmin,
		},
		2,
		models.PlatformRoleAdmin,
	)

	if !errors.Is(
		err,
		ErrAdminInsufficientPrivilege,
	) {
		t.Fatalf(
			"expected ErrAdminInsufficientPrivilege, got %v",
			err,
		)
	}

	if repo.users[2].PlatformRole !=
		models.PlatformRoleUser {
		t.Fatal(
			"ADMIN must not be able to promote a user to ADMIN",
		)
	}
}

// TestSuperAdminCannotChangeOwnRole verifies a SUPER_ADMIN cannot
// demote (or re-grant) their own role — self-demotion could strand
// the platform without any SUPER_ADMIN.
func TestSuperAdminCannotChangeOwnRole(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleSuperAdmin),
	}

	service, repo :=
		newAdminUserServiceTestKit(users)

	_, err := service.SetUserPlatformRole(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleSuperAdmin,
		},
		1,
		models.PlatformRoleUser,
	)

	if !errors.Is(
		err,
		ErrAdminSelfTarget,
	) {
		t.Fatalf(
			"expected ErrAdminSelfTarget, got %v",
			err,
		)
	}

	if repo.users[1].PlatformRole !=
		models.PlatformRoleSuperAdmin {
		t.Fatal("self role change must not be applied")
	}
}

// TestSuperAdminSetRoleRejectsInvalidRole verifies only the three
// real roles are accepted.
func TestSuperAdminSetRoleRejectsInvalidRole(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleSuperAdmin),
		2: adminTestUser(2, models.PlatformRoleUser),
	}

	service, _ :=
		newAdminUserServiceTestKit(users)

	_, err := service.SetUserPlatformRole(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleSuperAdmin,
		},
		2,
		"OWNER",
	)

	if !IsAdminValidationError(err) {
		t.Fatalf(
			"expected a validation error, got %v",
			err,
		)
	}
}

// TestSuperAdminCanPromoteUser verifies the mainline promotion path.
func TestSuperAdminCanPromoteUser(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleSuperAdmin),
		2: adminTestUser(2, models.PlatformRoleUser),
	}

	service, repo :=
		newAdminUserServiceTestKit(users)

	user, err := service.SetUserPlatformRole(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleSuperAdmin,
		},
		2,
		models.PlatformRoleAdmin,
	)

	if err != nil {
		t.Fatalf("expected promotion to succeed, got %v", err)
	}

	if user.PlatformRole != models.PlatformRoleAdmin {
		t.Fatalf(
			"expected role ADMIN, got %s",
			user.PlatformRole,
		)
	}

	if repo.users[2].PlatformRole !=
		models.PlatformRoleAdmin {
		t.Fatal("promotion must be persisted")
	}
}

// TestAdminListUsersRejectsBadFilters verifies invalid role/status
// filters fail closed with a validation error.
func TestAdminListUsersRejectsBadFilters(t *testing.T) {
	service, _ :=
		newAdminUserServiceTestKit(
			map[int]models.User{},
		)

	_, err := service.ListUsers(
		context.Background(),
		"",
		"OWNER",
		"",
		1,
		20,
	)

	if !IsAdminValidationError(err) {
		t.Fatalf(
			"expected role validation error, got %v",
			err,
		)
	}

	_, err = service.ListUsers(
		context.Background(),
		"",
		"",
		"BANNED",
		1,
		20,
	)

	if !IsAdminValidationError(err) {
		t.Fatalf(
			"expected status validation error, got %v",
			err,
		)
	}
}

// TestAdminListUsersCapsPageSize verifies the pagination limit cap.
func TestAdminListUsersCapsPageSize(t *testing.T) {
	service, _ :=
		newAdminUserServiceTestKit(
			map[int]models.User{},
		)

	list, err := service.ListUsers(
		context.Background(),
		"",
		"",
		"",
		1,
		9999,
	)

	if err != nil {
		t.Fatalf("expected list to succeed, got %v", err)
	}

	if list.Limit != adminMaxUserPageSize {
		t.Fatalf(
			"expected limit capped at %d, got %d",
			adminMaxUserPageSize,
			list.Limit,
		)
	}
}

// TestAdminGetUserDetailWithoutArtist verifies the detail response
// for a user with no artist profile.
func TestAdminGetUserDetailWithoutArtist(t *testing.T) {
	users := map[int]models.User{
		2: adminTestUser(2, models.PlatformRoleUser),
	}

	service, _ :=
		newAdminUserServiceTestKit(users)

	detail, err := service.GetUserDetail(
		context.Background(),
		2,
	)

	if err != nil {
		t.Fatalf("expected detail to succeed, got %v", err)
	}

	if detail.Artist != nil {
		t.Fatal(
			"expected nil artist for a user without a profile",
		)
	}
}

// TestAdminGetUserDetailUnknownUser verifies unknown users surface
// a not-found error rather than an empty response.
func TestAdminGetUserDetailUnknownUser(t *testing.T) {
	service, _ :=
		newAdminUserServiceTestKit(
			map[int]models.User{},
		)

	_, err := service.GetUserDetail(
		context.Background(),
		99,
	)

	if !errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		t.Fatalf(
			"expected pgx.ErrNoRows, got %v",
			err,
		)
	}
}

// TestAdminSuspendUserRecordsAuditEntry verifies that a suspension
// records the audit entry carrying the acting admin's ID.
func TestAdminSuspendUserRecordsAuditEntry(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleAdmin),
		2: adminTestUser(2, models.PlatformRoleUser),
	}

	service, repo :=
		newAdminUserServiceTestKit(users)

	_, err := service.SuspendUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleAdmin,
		},
		2,
		"spam account",
	)

	if err != nil {
		t.Fatalf(
			"SuspendUser returned error: %v",
			err,
		)
	}

	if len(repo.audit) != 1 {
		t.Fatalf(
			"expected 1 audit entry, got %d",
			len(repo.audit),
		)
	}

	entry := repo.audit[0]

	if entry.ActorUserID != 1 {
		t.Fatalf(
			"expected actor 1, got %d",
			entry.ActorUserID,
		)
	}

	if entry.Action != repository.AuditActionUserSuspend {
		t.Fatalf(
			"expected action %q, got %q",
			repository.AuditActionUserSuspend,
			entry.Action,
		)
	}

	if entry.TargetType != repository.AuditTargetUser {
		t.Fatalf(
			"expected target type %q, got %q",
			repository.AuditTargetUser,
			entry.TargetType,
		)
	}

	if entry.TargetID != "2" {
		t.Fatalf(
			"expected target id \"2\", got %q",
			entry.TargetID,
		)
	}
}

func TestAdminUser_DeleteUser_SuperAdminSuccess(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleSuperAdmin),
		2: adminTestUser(2, models.PlatformRoleUser),
	}
	service, repo := newAdminUserServiceTestKit(users)

	err := service.DeleteUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleSuperAdmin,
		},
		2,
		"account cleanup request",
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if _, exists := repo.users[2]; exists {
		t.Fatalf("expected user 2 to be deleted from repo")
	}

	if len(repo.audit) != 1 {
		t.Fatalf("expected 1 audit entry, got %d", len(repo.audit))
	}

	entry := repo.audit[0]
	if entry.Action != repository.AuditActionUserDelete {
		t.Fatalf("expected audit action %q, got %q", repository.AuditActionUserDelete, entry.Action)
	}
	if entry.TargetID != "2" {
		t.Fatalf("expected audit target ID '2', got %q", entry.TargetID)
	}
}

func TestAdminUser_DeleteUser_PlainAdminRejected(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleAdmin),
		2: adminTestUser(2, models.PlatformRoleUser),
	}
	service, _ := newAdminUserServiceTestKit(users)

	err := service.DeleteUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleAdmin,
		},
		2,
		"attempted deletion",
	)
	if !errors.Is(err, ErrAdminInsufficientPrivilege) {
		t.Fatalf("expected ErrAdminInsufficientPrivilege, got %v", err)
	}
}

func TestAdminUser_DeleteUser_SelfTargetRejected(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleSuperAdmin),
	}
	service, _ := newAdminUserServiceTestKit(users)

	err := service.DeleteUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleSuperAdmin,
		},
		1,
		"self deletion",
	)
	if !errors.Is(err, ErrAdminSelfTarget) {
		t.Fatalf("expected ErrAdminSelfTarget, got %v", err)
	}
}

func TestAdminUser_DeleteUser_NotFound(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleSuperAdmin),
	}
	service, _ := newAdminUserServiceTestKit(users)

	err := service.DeleteUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleSuperAdmin,
		},
		999,
		"does not exist",
	)
	if !errors.Is(err, repository.ErrAdminUserNotFound) {
		t.Fatalf("expected ErrAdminUserNotFound, got %v", err)
	}
}

func TestAdminUser_DeleteUser_ReasonTooLong(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleSuperAdmin),
		2: adminTestUser(2, models.PlatformRoleUser),
	}
	service, _ := newAdminUserServiceTestKit(users)

	err := service.DeleteUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleSuperAdmin,
		},
		2,
		strings.Repeat("a", 501),
	)
	if !IsAdminValidationError(err) {
		t.Fatalf("expected validation error for long reason, got %v", err)
	}
}

func TestAdminUser_DeleteUser_WithAuditHistoryRejected(t *testing.T) {
	users := map[int]models.User{
		1: adminTestUser(1, models.PlatformRoleSuperAdmin),
		2: adminTestUser(2, models.PlatformRoleAdmin),
	}
	service, repo := newAdminUserServiceTestKit(users)

	// Simulate target user 2 having acted in the past
	repo.audit = append(repo.audit, fakeAdminAudit{
		ActorUserID: 2,
		Action:      repository.AuditActionUserSuspend,
		TargetType:  repository.AuditTargetUser,
		TargetID:    "3",
	})

	err := service.DeleteUser(
		context.Background(),
		AdminActor{
			UserID:       1,
			PlatformRole: models.PlatformRoleSuperAdmin,
		},
		2,
		"deleting admin with audit history",
	)
	if !errors.Is(err, repository.ErrAdminUserHasAuditHistory) {
		t.Fatalf("expected ErrAdminUserHasAuditHistory, got %v", err)
	}
}
