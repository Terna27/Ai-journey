package handler

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

type ReelShareHandler struct {
	service *services.ReelShareService
}

func NewReelShareHandler(
	service *services.ReelShareService,
) *ReelShareHandler {
	return &ReelShareHandler{
		service: service,
	}
}

type reelShareRequest struct {
	ShareTarget string `json:"share_target"`
}

func (h *ReelShareHandler) Record(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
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

	reelID, ok :=
		parsePositiveReelID(
			w,
			r.PathValue("id"),
		)
	if !ok {
		return
	}

	var input reelShareRequest

	if r.Body != nil {
		decoder :=
			json.NewDecoder(
				r.Body,
			)

		/*
		 * An empty body is allowed and means a generic/native share.
		 */
		if err := decoder.Decode(
			&input,
		); err != nil {
			if err.Error() != "EOF" {
				WriteError(
					w,
					http.StatusBadRequest,
					"INVALID_REQUEST_BODY",
					"invalid request body",
				)
				return
			}
		}
	}

	result, err :=
		h.service.Record(
			r.Context(),
			reelID,
			userID,
			input.ShareTarget,
		)

	switch {
	case errors.Is(
		err,
		services.ErrInvalidReelShare,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_SHARE",
			"invalid share target",
		)

	case errors.Is(
		err,
		services.ErrReelShareNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"REEL_NOT_FOUND",
			"reel not found",
		)

	case err != nil:
		log.Printf(
			"record reel share failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to record share",
		)

	default:
		WriteJSON(
			w,
			http.StatusOK,
			result,
		)
	}
}
