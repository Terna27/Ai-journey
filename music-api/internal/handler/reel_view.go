package handler

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

type ReelViewHandler struct {
	Service *services.ReelViewService
}

func NewReelViewHandler(
	service *services.ReelViewService,
) *ReelViewHandler {
	return &ReelViewHandler{
		Service: service,
	}
}

type reelViewProgressRequest struct {
	SessionID string `json:"session_id"`

	DurationMS int64 `json:"duration_ms"`
	WatchedMS  int64 `json:"watched_ms"`
	PositionMS int64 `json:"position_ms"`
}

func (h *ReelViewHandler) RecordProgress(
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

	reelID, err :=
		strconv.ParseInt(
			strings.TrimSpace(
				r.PathValue("id"),
			),
			10,
			64,
		)

	if err != nil || reelID <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL_ID",
			"invalid reel ID",
		)
		return
	}

	var req reelViewProgressRequest

	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(&req); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL_VIEW",
			"invalid reel view request",
		)
		return
	}

	session, err :=
		h.Service.RecordProgress(
			r.Context(),
			services.ReelViewProgressInput{
				ReelID: reelID,

				UserID: userID,

				SessionID: strings.TrimSpace(
					req.SessionID,
				),

				DurationMS: req.DurationMS,
				WatchedMS:  req.WatchedMS,
				PositionMS: req.PositionMS,
			},
		)

	switch {
	case errors.Is(
		err,
		services.ErrInvalidReelView,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL_VIEW",
			"invalid reel view progress",
		)
		return

	case errors.Is(
		err,
		services.ErrReelViewNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"REEL_NOT_FOUND",
			"reel not found",
		)
		return

	case errors.Is(
		err,
		services.ErrReelViewForbidden,
	):
		WriteError(
			w,
			http.StatusForbidden,
			"REEL_VIEW_FORBIDDEN",
			"reel view session is not available to this user",
		)
		return

	case err != nil:
		log.Printf(
			"RecordReelViewProgress: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"REEL_VIEW_FAILED",
			"failed to record reel view progress",
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		session,
	)
}
