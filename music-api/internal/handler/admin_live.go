package handler

import (
	"errors"
	"log"
	"net/http"

	"music-api/internal/repository"
	"music-api/internal/services"
)

// AdminLiveHandler serves the admin live moderation endpoints.
// Route-level authorization (JWTAuth + RequireAdmin) happens in
// cmd/server.
type AdminLiveHandler struct {
	Service *services.AdminLiveService
}

func NewAdminLiveHandler(
	service *services.AdminLiveService,
) *AdminLiveHandler {
	return &AdminLiveHandler{
		Service: service,
	}
}

// ListAdminLiveSessions returns a paginated listing of scheduled,
// live, and recently-ended broadcasts with host context.
//
// GET /api/v1/admin/live?search=&status=&page=&limit=
func (h *AdminLiveHandler) ListAdminLiveSessions(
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

	sessions, err :=
		h.Service.ListLiveSessions(
			r.Context(),
			query.Get("search"),
			query.Get("status"),
			page,
			limit,
		)

	if err != nil {
		writeAdminLiveError(
			w,
			"ListAdminLiveSessions",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		sessions,
	)
}

// ForceEndAdminLiveSession ends a running broadcast.
//
// POST /api/v1/admin/live/{id}/force-end
func (h *AdminLiveHandler) ForceEndAdminLiveSession(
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

	sessionID := r.PathValue(
		"id",
	)

	session, err :=
		h.Service.ForceEndLiveSession(
			r.Context(),
			actor,
			sessionID,
		)

	if err != nil {
		writeAdminLiveError(
			w,
			"ForceEndAdminLiveSession",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		session,
	)
}

// writeAdminLiveError maps admin live service errors to HTTP
// responses.
func writeAdminLiveError(
	w http.ResponseWriter,
	operation string,
	err error,
) {
	switch {
	case errors.Is(
		err,
		repository.ErrPodcastLiveSessionNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"LIVE_SESSION_NOT_FOUND",
			"live session not found",
		)

	case errors.Is(
		err,
		repository.ErrPodcastLiveSessionNotLive,
	):
		WriteError(
			w,
			http.StatusConflict,
			"LIVE_SESSION_NOT_LIVE",
			"live session is not currently live",
		)

	case errors.Is(
		err,
		repository.ErrPodcastLiveEpisodeInconsistent,
	):
		log.Printf(
			"admin live handler: %s: episode state inconsistent: %v",
			operation,
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"live session state is inconsistent",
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
			"admin live handler: %s: %v",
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
