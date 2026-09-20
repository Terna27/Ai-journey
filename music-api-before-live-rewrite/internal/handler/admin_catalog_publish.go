package handler

import (
	"errors"
	"log"
	"net/http"
	"strconv"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

func (h *AdminCatalogHandler) PublishRelease(
	w http.ResponseWriter,
	r *http.Request,
) {
	if h.Service == nil {
		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"catalog service is unavailable",
		)
		return
	}

	actorUserID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)

	if !ok || actorUserID <= 0 {
		WriteError(
			w,
			http.StatusUnauthorized,
			"UNAUTHORIZED",
			"authentication required",
		)
		return
	}

	releaseID, err := strconv.Atoi(
		r.PathValue("releaseID"),
	)
	if err != nil ||
		releaseID <= 0 {

		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"release id must be a positive integer",
		)
		return
	}

	result, err :=
		h.Service.PublishRelease(
			r.Context(),
			actorUserID,
			releaseID,
		)

	if err != nil {
		switch {
		case errors.Is(
			err,
			services.ErrAdminCatalogReleaseNotFound,
		):
			WriteError(
				w,
				http.StatusNotFound,
				"RELEASE_NOT_FOUND",
				"release not found",
			)

		case errors.Is(
			err,
			services.ErrAdminCatalogReleaseAlreadyPublished,
		):
			WriteError(
				w,
				http.StatusConflict,
				"RELEASE_ALREADY_PUBLISHED",
				"release is already published",
			)

		case errors.Is(
			err,
			services.ErrAdminCatalogReleaseNotReady,
		):
			WriteJSON(
				w,
				http.StatusConflict,
				map[string]any{
					"error": map[string]any{
						"code": "RELEASE_NOT_READY",

						"message": "release is not ready for publication",
					},

					"validation": result.Validation,
				},
			)

		default:
			log.Printf(
				"admin catalog release publish failed: %v",
				err,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"INTERNAL_ERROR",
				"failed to publish release",
			)
		}

		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		result,
	)
}
