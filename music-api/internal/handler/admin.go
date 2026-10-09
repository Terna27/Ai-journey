package handler

import (
	"errors"
	"log"
	"net/http"
	"strconv"

	"music-api/internal/middleware"
	"music-api/internal/repository"
	"music-api/internal/services"

	"github.com/jackc/pgx/v5"
)

// AdminHandler serves the /api/v1/admin surface. Every route is
// wrapped with JWTAuth + RequireAdmin (or RequireSuperAdmin) in
// cmd/server; the handlers themselves never re-implement
// authentication.
type AdminHandler struct {
	Service *services.AdminUserService
}

func NewAdminHandler(
	service *services.AdminUserService,
) *AdminHandler {
	return &AdminHandler{
		Service: service,
	}
}

// adminActorFromContext builds the acting-admin descriptor that the
// service layer uses for privilege rules.
func adminActorFromContext(
	r *http.Request,
) (services.AdminActor, bool) {
	userID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)

	if !ok {
		return services.AdminActor{}, false
	}

	role, _ :=
		middleware.PlatformRoleFromContext(
			r.Context(),
		)

	return services.AdminActor{
		UserID:       userID,
		PlatformRole: role,
	}, true
}

// GetOverview returns the dashboard counters.
//
// GET /api/v1/admin/overview
func (h *AdminHandler) GetOverview(
	w http.ResponseWriter,
	r *http.Request,
) {
	overview, err :=
		h.Service.GetOverview(
			r.Context(),
		)

	if err != nil {
		writeAdminError(
			w,
			"GetOverview",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		overview,
	)
}

// ListUsers returns a paginated, searchable user list.
//
// GET /api/v1/admin/users?search=&role=&status=&page=&limit=
func (h *AdminHandler) ListUsers(
	w http.ResponseWriter,
	r *http.Request,
) {
	query := r.URL.Query()

	page := parsePodcastQueryInt(
		query.Get("page"),
		1,
	)

	limit := parsePodcastQueryInt(
		query.Get("limit"),
		20,
	)

	users, err :=
		h.Service.ListUsers(
			r.Context(),
			query.Get("search"),
			query.Get("role"),
			query.Get("status"),
			page,
			limit,
		)

	if err != nil {
		writeAdminError(
			w,
			"ListUsers",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		users,
	)
}

// ListArtists returns the canonical artist directory used by the
// super-admin catalog-management UI.
//
// GET /api/v1/admin/artists?search=&page=&limit=
func (h *AdminHandler) ListArtists(
	w http.ResponseWriter,
	r *http.Request,
) {
	query := r.URL.Query()

	page := parsePodcastQueryInt(
		query.Get("page"),
		1,
	)

	limit := parsePodcastQueryInt(
		query.Get("limit"),
		20,
	)

	artists, err := h.Service.ListArtists(
		r.Context(),
		query.Get("search"),
		page,
		limit,
	)
	if err != nil {
		writeAdminError(
			w,
			"ListArtists",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		artists,
	)
}

// parseAdminUserPathID extracts the {id} path value shared by the
// user management endpoints. It writes the error response itself on
// failure.
func parseAdminUserPathID(
	w http.ResponseWriter,
	r *http.Request,
) (int, bool) {
	id, err :=
		strconv.Atoi(
			r.PathValue("id"),
		)

	if err != nil || id <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_USER_ID",
			"invalid user ID",
		)
		return 0, false
	}

	return id, true
}

// GetUserDetail returns one user's account, artist profile, and
// owned-content counts.
//
// GET /api/v1/admin/users/{id}
func (h *AdminHandler) GetUserDetail(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		parseAdminUserPathID(
			w,
			r,
		)

	if !ok {
		return
	}

	detail, err :=
		h.Service.GetUserDetail(
			r.Context(),
			userID,
		)

	if err != nil {
		writeAdminError(
			w,
			"GetUserDetail",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		detail,
	)
}

// AdminSuspendUserRequest is the request body for suspending a user.
type AdminSuspendUserRequest struct {
	Reason string `json:"reason"`
}

// SuspendUser suspends a user account.
//
// POST /api/v1/admin/users/{id}/suspend
func (h *AdminHandler) SuspendUser(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
		)

	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	userID, ok :=
		parseAdminUserPathID(
			w,
			r,
		)

	if !ok {
		return
	}

	var req AdminSuspendUserRequest

	if err := decodePodcastJSON(
		r,
		&req,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	user, err :=
		h.Service.SuspendUser(
			r.Context(),
			actor,
			userID,
			req.Reason,
		)

	if err != nil {
		writeAdminError(
			w,
			"SuspendUser",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		user,
	)
}

// RestoreUser lifts a suspension.
//
// POST /api/v1/admin/users/{id}/restore
func (h *AdminHandler) RestoreUser(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
		)

	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	userID, ok :=
		parseAdminUserPathID(
			w,
			r,
		)

	if !ok {
		return
	}

	user, err :=
		h.Service.RestoreUser(
			r.Context(),
			actor,
			userID,
		)

	if err != nil {
		writeAdminError(
			w,
			"RestoreUser",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		user,
	)
}

// AdminSetRoleRequest is the request body for changing a user's
// platform role.
type AdminSetRoleRequest struct {
	PlatformRole string `json:"platform_role"`
}

// SetUserRole changes a user's platform role. SUPER_ADMIN only.
//
// POST /api/v1/admin/users/{id}/role
func (h *AdminHandler) SetUserRole(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
		)

	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	userID, ok :=
		parseAdminUserPathID(
			w,
			r,
		)

	if !ok {
		return
	}

	var req AdminSetRoleRequest

	if err := decodePodcastJSON(
		r,
		&req,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	user, err :=
		h.Service.SetUserPlatformRole(
			r.Context(),
			actor,
			userID,
			req.PlatformRole,
		)

	if err != nil {
		writeAdminError(
			w,
			"SetUserRole",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		user,
	)
}

// AdminDeleteUserRequest is the optional request body when deleting a user.
type AdminDeleteUserRequest struct {
	Reason string `json:"reason"`
}

// DeleteUser permanently deletes a user. SUPER_ADMIN only.
//
// DELETE /api/v1/admin/users/{id}
func (h *AdminHandler) DeleteUser(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
		)

	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	userID, ok :=
		parseAdminUserPathID(
			w,
			r,
		)

	if !ok {
		return
	}

	var req AdminDeleteUserRequest

	if r.Body != nil && r.ContentLength > 0 {
		_ = decodePodcastJSON(
			r,
			&req,
		)
	}

	err := h.Service.DeleteUser(
		r.Context(),
		actor,
		userID,
		req.Reason,
	)

	if err != nil {
		writeAdminError(
			w,
			"DeleteUser",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]any{
			"message": "user deleted successfully",
			"user_id": userID,
		},
	)
}

// writeAdminError maps admin service errors to HTTP responses.
func writeAdminError(
	w http.ResponseWriter,
	operation string,
	err error,
) {
	switch {
	case errors.Is(
		err,
		repository.ErrAdminUserNotFound,
	),
		errors.Is(
			err,
			pgx.ErrNoRows,
		):
		WriteError(
			w,
			http.StatusNotFound,
			"USER_NOT_FOUND",
			"user not found",
		)

	case errors.Is(
		err,
		repository.ErrAdminUserAlreadySuspended,
	):
		WriteError(
			w,
			http.StatusConflict,
			"USER_ALREADY_SUSPENDED",
			"user is already suspended",
		)

	case errors.Is(
		err,
		repository.ErrAdminUserNotSuspended,
	):
		WriteError(
			w,
			http.StatusConflict,
			"USER_NOT_SUSPENDED",
			"user is not suspended",
		)

	case errors.Is(
		err,
		repository.ErrAdminUserHasAuditHistory,
	):
		WriteError(
			w,
			http.StatusConflict,
			"USER_HAS_AUDIT_HISTORY",
			"user has recorded admin audit history and cannot be deleted; suspend the account instead",
		)

	case errors.Is(
		err,
		services.ErrAdminSelfTarget,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"ADMIN_SELF_TARGET",
			"admins cannot perform this action on their own account",
		)

	case errors.Is(
		err,
		services.ErrAdminInsufficientPrivilege,
	):
		WriteError(
			w,
			http.StatusForbidden,
			"SUPER_ADMIN_REQUIRED",
			"this action requires super administrator privileges",
		)

	case services.IsAdminValidationError(
		err,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			err.Error(),
		)

	default:
		log.Printf(
			"admin handler: %s: %v",
			operation,
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"admin request failed",
		)
	}
}
