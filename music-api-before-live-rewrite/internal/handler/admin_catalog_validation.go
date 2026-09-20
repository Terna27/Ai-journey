package handler

import (
	"errors"
	"log"
	"net/http"
	"strconv"

	"music-api/internal/services"
)

func (h *AdminCatalogHandler) ValidateRelease(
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
		h.Service.ValidateRelease(
			r.Context(),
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

		default:
			log.Printf(
				"admin catalog release validation failed: %v",
				err,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"INTERNAL_ERROR",
				"failed to validate release",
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
