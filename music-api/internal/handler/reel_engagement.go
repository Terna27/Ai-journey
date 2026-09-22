package handler

import (
	"errors"
	"log"
	"net/http"
	"strconv"

	"music-api/internal/middleware"
	"music-api/internal/repository"
	"music-api/internal/services"
)

type ReelEngagementHandler struct {
	service *services.ReelEngagementService
}

func NewReelEngagementHandler(
	service *services.ReelEngagementService,
) *ReelEngagementHandler {
	return &ReelEngagementHandler{
		service: service,
	}
}

func (h *ReelEngagementHandler) Like(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, reelID, ok :=
		parseReelEngagementRequest(w, r)
	if !ok {
		return
	}

	state, err :=
		h.service.Like(
			r.Context(),
			userID,
			reelID,
		)

	writeReelEngagementResult(
		w,
		state,
		err,
	)
}

func (h *ReelEngagementHandler) Unlike(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, reelID, ok :=
		parseReelEngagementRequest(w, r)
	if !ok {
		return
	}

	state, err :=
		h.service.Unlike(
			r.Context(),
			userID,
			reelID,
		)

	writeReelEngagementResult(
		w,
		state,
		err,
	)
}

func (h *ReelEngagementHandler) Save(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, reelID, ok :=
		parseReelEngagementRequest(w, r)
	if !ok {
		return
	}

	state, err :=
		h.service.Save(
			r.Context(),
			userID,
			reelID,
		)

	writeReelEngagementResult(
		w,
		state,
		err,
	)
}

func (h *ReelEngagementHandler) Unsave(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, reelID, ok :=
		parseReelEngagementRequest(w, r)
	if !ok {
		return
	}

	state, err :=
		h.service.Unsave(
			r.Context(),
			userID,
			reelID,
		)

	writeReelEngagementResult(
		w,
		state,
		err,
	)
}

func (h *ReelEngagementHandler) GetState(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, reelID, ok :=
		parseReelEngagementRequest(w, r)
	if !ok {
		return
	}

	state, err :=
		h.service.GetState(
			r.Context(),
			userID,
			reelID,
		)

	writeReelEngagementResult(
		w,
		state,
		err,
	)
}

func parseReelEngagementRequest(
	w http.ResponseWriter,
	r *http.Request,
) (int, int64, bool) {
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

		return 0, 0, false
	}

	reelID, err :=
		strconv.ParseInt(
			r.PathValue("id"),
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

		return 0, 0, false
	}

	return userID, reelID, true
}

func writeReelEngagementResult(
	w http.ResponseWriter,
	state repository.ReelEngagementState,
	err error,
) {
	switch {
	case errors.Is(
		err,
		services.ErrInvalidReelEngagement,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL_ENGAGEMENT",
			"invalid reel engagement request",
		)

	case errors.Is(
		err,
		services.ErrReelEngagementNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"REEL_NOT_FOUND",
			"reel not found",
		)

	case err != nil:
		log.Printf(
			"reel engagement failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"reel engagement operation failed",
		)

	default:
		WriteJSON(
			w,
			http.StatusOK,
			state,
		)
	}
}
