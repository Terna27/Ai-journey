package handler

import (
	"errors"
	"net/http"
	"strconv"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

func (h *MusicHandler) DeleteMusic(w http.ResponseWriter, r *http.Request) {
	artistID, ok := middleware.ArtistIDFromContext(r.Context())
	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"artist authentication is required",
		)
		return
	}

	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil || id < 1 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_MUSIC_ID",
			"invalid music post ID",
		)
		return
	}

	err = h.Service.DeleteMusic(
		r.Context(),
		id,
		artistID,
	)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrUnauthorized):
			WriteError(
				w,
				http.StatusUnauthorized,
				"AUTHENTICATION_REQUIRED",
				"artist authentication is required",
			)

		case errors.Is(err, services.ErrMusicNotFound):
			WriteError(
				w,
				http.StatusNotFound,
				"MUSIC_NOT_FOUND",
				"music post not found",
			)

		default:
			WriteError(
				w,
				http.StatusInternalServerError,
				"INTERNAL_ERROR",
				"failed to delete music post",
			)
		}

		return
	}

	w.WriteHeader(http.StatusNoContent)
}

// DeleteAdminMusic is guarded by RequireSuperAdmin and also checked in the service.
func (h *MusicHandler) DeleteAdminMusic(w http.ResponseWriter, r *http.Request) {
	actor, ok := adminActorFromContext(r)
	if !ok {
		WriteError(w, http.StatusUnauthorized, "AUTHENTICATION_REQUIRED", "authentication is required")
		return
	}
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil || id < 1 {
		WriteError(w, http.StatusBadRequest, "INVALID_MUSIC_ID", "invalid song ID")
		return
	}
	err = h.Service.DeleteMusicAsSuperAdmin(r.Context(), id, actor)
	switch {
	case errors.Is(err, services.ErrAdminInsufficientPrivilege):
		WriteError(w, http.StatusForbidden, "SUPER_ADMIN_REQUIRED", "super admin access is required")
	case errors.Is(err, services.ErrMusicNotFound):
		WriteError(w, http.StatusNotFound, "MUSIC_NOT_FOUND", "song not found")
	case err != nil:
		WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to delete song")
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *MusicHandler) GetMyMusic(w http.ResponseWriter, r *http.Request) {
	artistID, ok := middleware.ArtistIDFromContext(r.Context())
	if !ok || artistID <= 0 {
		WriteError(w, http.StatusUnauthorized, "AUTHENTICATION_REQUIRED", "artist authentication is required")
		return
	}
	tracks, err := h.Service.GetOwnedMusic(r.Context(), artistID)
	if err != nil {
		WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "failed to load your music")
		return
	}
	WriteJSON(w, http.StatusOK, tracks)
}
