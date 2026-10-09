package services

import (
	"context"
	"errors"
	"strings"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
)

// AdminActor describes the authenticated administrator performing an
// admin action. The handler derives it from the request context that
// RequireAdmin populated.
type AdminActor struct {
	UserID       int
	PlatformRole string
}

// AdminRepo defines the admin repository operations required by
// AdminUserService.
type AdminRepo interface {
	GetOverview(
		ctx context.Context,
	) (models.AdminOverview, error)

	ListUsers(
		ctx context.Context,
		filters models.AdminUserListFilters,
	) ([]models.AdminUserSummary, error)

	CountUsers(
		ctx context.Context,
		filters models.AdminUserListFilters,
	) (int64, error)

	ListArtists(
		ctx context.Context,
		search string,
		page int,
		limit int,
	) ([]models.AdminManagedArtist, error)

	CountArtists(
		ctx context.Context,
		search string,
	) (int64, error)

	GetUserContentCounts(
		ctx context.Context,
		userID int,
	) (models.AdminUserContentCounts, error)

	SetUserSuspended(
		ctx context.Context,
		userID int,
		suspend bool,
		reason string,
		actorID int,
	) (models.User, error)

	SetUserPlatformRole(
		ctx context.Context,
		userID int,
		role string,
		actorID int,
	) (models.User, error)

	DeleteUser(
		ctx context.Context,
		userID int,
		reason string,
		actorID int,
	) error
}

// AdminAccountReader reads the raw account rows needed for
// privilege decisions. *repository.UserRepository satisfies it.
type AdminAccountReader interface {
	GetByID(
		ctx context.Context,
		id int,
	) (models.User, error)
}

// AdminArtistLookup reads the artist profile associated with a user
// account. *repository.ArtistRepository satisfies it.
type AdminArtistLookup interface {
	GetByUserID(
		ctx context.Context,
		userID int,
	) (models.Artist, error)
}

var (
	// ErrAdminSelfTarget protects admins from acting on their own
	// account: self-suspension would lock an admin out, and
	// self-role-changes could escalate or strand privileges.
	ErrAdminSelfTarget = errors.New(
		"admins cannot perform this action on their own account",
	)

	// ErrAdminInsufficientPrivilege marks actions reserved for
	// SUPER_ADMIN that a plain ADMIN attempted.
	ErrAdminInsufficientPrivilege = errors.New(
		"this action requires super administrator privileges",
	)
)

// AdminValidationError reports invalid admin request input.
type AdminValidationError struct {
	message string
}

func (e *AdminValidationError) Error() string {
	return e.message
}

func IsAdminValidationError(
	err error,
) bool {
	var validationErr *AdminValidationError

	return errors.As(
		err,
		&validationErr,
	)
}

func newAdminValidationError(
	message string,
) error {
	return &AdminValidationError{
		message: message,
	}
}

// AdminUserService implements the admin dashboard and user
// management rules. Authorization of the ROUTE (is the caller an
// admin at all) happens in middleware; the privilege rules BETWEEN
// admin tiers live here.
type AdminUserService struct {
	adminRepo  AdminRepo
	userRepo   AdminAccountReader
	artistRepo AdminArtistLookup
}

func NewAdminUserService(
	adminRepo AdminRepo,
	userRepo AdminAccountReader,
	artistRepo AdminArtistLookup,
) *AdminUserService {
	return &AdminUserService{
		adminRepo:  adminRepo,
		userRepo:   userRepo,
		artistRepo: artistRepo,
	}
}

const (
	adminDefaultUserPageSize = 20
	adminMaxUserPageSize     = 100
	adminMaxSuspendReasonLen = 500
)

// GetOverview returns the dashboard counters.
func (s *AdminUserService) GetOverview(
	ctx context.Context,
) (models.AdminOverview, error) {
	return s.adminRepo.GetOverview(ctx)
}

// ListUsers returns one page of users matching the filters, with
// the pagination total.
func (s *AdminUserService) ListUsers(
	ctx context.Context,
	search string,
	role string,
	status string,
	page int,
	limit int,
) (models.AdminUserList, error) {
	if role != "" &&
		!models.IsValidPlatformRole(role) {
		return models.AdminUserList{},
			newAdminValidationError(
				"role must be USER, ADMIN, or SUPER_ADMIN",
			)
	}

	switch status {
	case "", "ACTIVE", "SUSPENDED":
	default:
		return models.AdminUserList{},
			newAdminValidationError(
				"status must be ACTIVE or SUSPENDED",
			)
	}

	if page < 1 {
		page = 1
	}

	if limit < 1 {
		limit = adminDefaultUserPageSize
	}

	if limit > adminMaxUserPageSize {
		limit = adminMaxUserPageSize
	}

	filters := models.AdminUserListFilters{
		Search: strings.TrimSpace(search),
		Role:   role,
		Status: status,
		Page:   page,
		Limit:  limit,
	}

	users, err :=
		s.adminRepo.ListUsers(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminUserList{}, err
	}

	total, err :=
		s.adminRepo.CountUsers(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminUserList{}, err
	}

	return models.AdminUserList{
		Users: users,
		Total: total,
		Page:  page,
		Limit: limit,
	}, nil
}

// ListArtists returns the canonical artist directory used by
// super-admin catalog ingestion. This is intentionally separate from
// the public artist surface because administrative metadata such as
// account suspension and moderation state is required here.
func (s *AdminUserService) ListArtists(
	ctx context.Context,
	search string,
	page int,
	limit int,
) (models.AdminArtistList, error) {
	if page < 1 {
		page = 1
	}

	if limit < 1 {
		limit = adminDefaultUserPageSize
	}

	if limit > adminMaxUserPageSize {
		limit = adminMaxUserPageSize
	}

	search = strings.TrimSpace(search)

	artists, err := s.adminRepo.ListArtists(
		ctx,
		search,
		page,
		limit,
	)
	if err != nil {
		return models.AdminArtistList{}, err
	}

	total, err := s.adminRepo.CountArtists(
		ctx,
		search,
	)
	if err != nil {
		return models.AdminArtistList{}, err
	}

	return models.AdminArtistList{
		Artists: artists,
		Total:   total,
		Page:    page,
		Limit:   limit,
	}, nil
}

// GetUserDetail returns a user's account, their optional artist
// profile, and their owned-content counts.
func (s *AdminUserService) GetUserDetail(
	ctx context.Context,
	userID int,
) (models.AdminUserDetail, error) {
	user, err :=
		s.userRepo.GetByID(
			ctx,
			userID,
		)

	if err != nil {
		return models.AdminUserDetail{}, err
	}

	detail := models.AdminUserDetail{
		User: user,
	}

	artist, err :=
		s.artistRepo.GetByUserID(
			ctx,
			userID,
		)

	if err == nil {
		detail.Artist = &artist
	} else if !errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return models.AdminUserDetail{}, err
	}

	counts, err :=
		s.adminRepo.GetUserContentCounts(
			ctx,
			userID,
		)

	if err != nil {
		return models.AdminUserDetail{}, err
	}

	detail.ContentCounts = counts

	return detail, nil
}

// SuspendUser suspends a user account. The suspension takes effect
// immediately for every authenticated route because the middleware
// re-reads the account row on each request.
func (s *AdminUserService) SuspendUser(
	ctx context.Context,
	actor AdminActor,
	userID int,
	reason string,
) (models.User, error) {
	if err := s.authorizeSuspendRestore(
		ctx,
		actor,
		userID,
	); err != nil {
		return models.User{}, err
	}

	reason = strings.TrimSpace(reason)

	if len(reason) > adminMaxSuspendReasonLen {
		return models.User{},
			newAdminValidationError(
				"suspension reason must be at most 500 characters",
			)
	}

	return s.adminRepo.SetUserSuspended(
		ctx,
		userID,
		true,
		reason,
		actor.UserID,
	)
}

// RestoreUser lifts a suspension.
func (s *AdminUserService) RestoreUser(
	ctx context.Context,
	actor AdminActor,
	userID int,
) (models.User, error) {
	if err := s.authorizeSuspendRestore(
		ctx,
		actor,
		userID,
	); err != nil {
		return models.User{}, err
	}

	return s.adminRepo.SetUserSuspended(
		ctx,
		userID,
		false,
		"",
		actor.UserID,
	)
}

// authorizeSuspendRestore enforces the shared privilege rules:
// an admin never acts on their own account, and a plain ADMIN can
// never suspend or restore a SUPER_ADMIN.
func (s *AdminUserService) authorizeSuspendRestore(
	ctx context.Context,
	actor AdminActor,
	userID int,
) error {
	if actor.UserID == userID {
		return ErrAdminSelfTarget
	}

	if actor.PlatformRole != models.PlatformRoleSuperAdmin {
		target, err :=
			s.userRepo.GetByID(
				ctx,
				userID,
			)

		if err != nil {
			return err
		}

		if target.PlatformRole ==
			models.PlatformRoleSuperAdmin {
			return ErrAdminInsufficientPrivilege
		}
	}

	return nil
}

// SetUserPlatformRole changes a user's platform role. Only
// SUPER_ADMIN may change roles — never their own, which prevents
// both self-escalation and self-demotion lockout.
func (s *AdminUserService) SetUserPlatformRole(
	ctx context.Context,
	actor AdminActor,
	userID int,
	role string,
) (models.User, error) {
	if actor.PlatformRole !=
		models.PlatformRoleSuperAdmin {
		return models.User{},
			ErrAdminInsufficientPrivilege
	}

	if !models.IsValidPlatformRole(role) {
		return models.User{},
			newAdminValidationError(
				"platform_role must be USER, ADMIN, or SUPER_ADMIN",
			)
	}

	if actor.UserID == userID {
		return models.User{}, ErrAdminSelfTarget
	}

	return s.adminRepo.SetUserPlatformRole(
		ctx,
		userID,
		role,
		actor.UserID,
	)
}

// DeleteUser permanently deletes a user account. Only SUPER_ADMIN may
// delete users, and an admin can never delete their own account.
// If the user has recorded audit entries as an actor, deletion is rejected
// to preserve the immutable audit trail.
func (s *AdminUserService) DeleteUser(
	ctx context.Context,
	actor AdminActor,
	userID int,
	reason string,
) error {
	if actor.PlatformRole !=
		models.PlatformRoleSuperAdmin {
		return ErrAdminInsufficientPrivilege
	}

	if actor.UserID == userID {
		return ErrAdminSelfTarget
	}

	reason = strings.TrimSpace(reason)

	if len(reason) > adminMaxSuspendReasonLen {
		return newAdminValidationError(
			"reason must be at most 500 characters",
		)
	}

	return s.adminRepo.DeleteUser(
		ctx,
		userID,
		reason,
		actor.UserID,
	)
}
