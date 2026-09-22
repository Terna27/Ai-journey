package handler

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"

	"music-api/internal/services"
)

type AdminReelHandler struct {
	Service *services.AdminReelService
}

func NewAdminReelHandler(
	service *services.AdminReelService,
) *AdminReelHandler {
	return &AdminReelHandler{
		Service: service,
	}
}

type AdminReelModerationRequest struct {
	Reason string `json:"reason"`
}

func (h *AdminReelHandler) GetReel(
	w http.ResponseWriter,
	r *http.Request,
) {
	reelID, ok :=
		parseAdminReelID(
			w,
			r,
		)

	if !ok {
		return
	}

	reel, err := h.Service.GetByID(
		r.Context(),
		reelID,
	)

	if err != nil {
		writeAdminReelError(
			w,
			"GetAdminReel",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		reel,
	)
}

func (h *AdminReelHandler) Approve(
	w http.ResponseWriter,
	r *http.Request,
) {
	reelID, ok :=
		parseAdminReelID(
			w,
			r,
		)

	if !ok {
		return
	}

	reel, err := h.Service.Approve(
		r.Context(),
		reelID,
	)

	if err != nil {
		writeAdminReelError(
			w,
			"ApproveAdminReel",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		reel,
	)
}

func (h *AdminReelHandler) Reject(
	w http.ResponseWriter,
	r *http.Request,
) {
	reelID, ok :=
		parseAdminReelID(
			w,
			r,
		)

	if !ok {
		return
	}

	req, ok :=
		decodeAdminReelModerationRequest(
			w,
			r,
		)

	if !ok {
		return
	}

	reel, err := h.Service.Reject(
		r.Context(),
		reelID,
		req.Reason,
	)

	if err != nil {
		writeAdminReelError(
			w,
			"RejectAdminReel",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		reel,
	)
}

func (h *AdminReelHandler) Block(
	w http.ResponseWriter,
	r *http.Request,
) {
	reelID, ok :=
		parseAdminReelID(
			w,
			r,
		)

	if !ok {
		return
	}

	req, ok :=
		decodeAdminReelModerationRequest(
			w,
			r,
		)

	if !ok {
		return
	}

	reel, err := h.Service.Block(
		r.Context(),
		reelID,
		req.Reason,
	)

	if err != nil {
		writeAdminReelError(
			w,
			"BlockAdminReel",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		reel,
	)
}

func parseAdminReelID(
	w http.ResponseWriter,
	r *http.Request,
) (int64, bool) {
	raw :=
		strings.TrimSpace(
			r.PathValue("id"),
		)

	id, err :=
		strconv.ParseInt(
			raw,
			10,
			64,
		)

	if err != nil || id <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL_ID",
			"invalid reel ID",
		)

		return 0, false
	}

	return id, true
}

func decodeAdminReelModerationRequest(
	w http.ResponseWriter,
	r *http.Request,
) (AdminReelModerationRequest, bool) {
	var req AdminReelModerationRequest

	/*
	 * Empty JSON bodies are allowed because a moderation
	 * reason is optional for this first Reels phase.
	 */
	if r.Body == nil ||
		r.ContentLength == 0 {
		return req, true
	}

	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(&req); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)

		return AdminReelModerationRequest{},
			false
	}

	return req, true
}

func writeAdminReelError(
	w http.ResponseWriter,
	operation string,
	err error,
) {
	switch {
	case errors.Is(
		err,
		services.ErrAdminReelNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"REEL_NOT_FOUND",
			"reel not found",
		)

	case errors.Is(
		err,
		services.ErrReelInvalidInput,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL",
			err.Error(),
		)

	default:
		log.Printf(
			"%s: %v",
			operation,
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"REEL_MODERATION_FAILED",
			"failed to moderate reel",
		)
	}
}
