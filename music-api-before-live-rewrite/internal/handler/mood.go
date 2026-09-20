package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

type MoodHandler struct {
	service *services.MoodService
}

func NewMoodHandler(
	service *services.MoodService,
) *MoodHandler {
	return &MoodHandler{
		service: service,
	}
}

func (h *MoodHandler) List(
	w http.ResponseWriter,
	r *http.Request,
) {
	moods, err :=
		h.service.List(
			r.Context(),
		)
	if err != nil {
		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to load moods",
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]any{
			"moods": moods,
		},
	)
}

func (h *MoodHandler) Tracks(
	w http.ResponseWriter,
	r *http.Request,
) {
	limit := 24
	offset := 0

	if raw := r.URL.Query().Get(
		"limit",
	); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil {
			WriteError(
				w,
				http.StatusBadRequest,
				"VALIDATION_ERROR",
				"limit must be an integer",
			)
			return
		}

		limit = value
	}

	if raw := r.URL.Query().Get(
		"offset",
	); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil {
			WriteError(
				w,
				http.StatusBadRequest,
				"VALIDATION_ERROR",
				"offset must be an integer",
			)
			return
		}

		offset = value
	}

	result, err :=
		h.service.Tracks(
			r.Context(),
			r.PathValue("slug"),
			limit,
			offset,
		)

	if err != nil {
		if errors.Is(
			err,
			services.ErrMoodNotFound,
		) {
			WriteError(
				w,
				http.StatusNotFound,
				"MOOD_NOT_FOUND",
				"mood not found",
			)
			return
		}

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to load mood",
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		result,
	)
}

type replaceTrackMoodsRequest struct {
	MoodIDs []int64 `json:"mood_ids"`
}

func (h *MoodHandler) ReplaceTrackMoods(
	w http.ResponseWriter,
	r *http.Request,
) {
	artistID, ok :=
		middleware.ArtistIDFromContext(
			r.Context(),
		)

	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"artist authentication is required",
		)
		return
	}

	musicID, err :=
		strconv.Atoi(
			r.PathValue("id"),
		)
	if err != nil ||
		musicID < 1 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_MUSIC_ID",
			"invalid music ID",
		)
		return
	}

	var req replaceTrackMoodsRequest

	defer r.Body.Close()

	if err := json.NewDecoder(
		r.Body,
	).Decode(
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

	moods, err :=
		h.service.ReplaceTrackMoods(
			r.Context(),
			musicID,
			artistID,
			req.MoodIDs,
		)

	if err != nil {
		if errors.Is(
			err,
			services.ErrInvalidMoodSelection,
		) {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_MOOD_SELECTION",
				"choose between 1 and 5 valid moods for a track you own",
			)
			return
		}

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to update track moods",
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]any{
			"music_id": musicID,
			"moods":    moods,
		},
	)
}
