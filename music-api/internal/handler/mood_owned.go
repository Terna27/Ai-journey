package handler

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

type updateTrackMoodsRequest struct {
	MoodIDs []int64 `json:"mood_ids"`
}

type trackMoodsResponse struct {
	Moods any `json:"moods"`
}

func (h *MoodHandler) GetOwnedTrackMoods(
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
			http.StatusForbidden,
			"ARTIST_PROFILE_REQUIRED",
			"an artist profile is required",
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
			"music id must be a positive integer",
		)
		return
	}

	moods, err :=
		h.service.GetTrackMoodsOwned(
			r.Context(),
			musicID,
			artistID,
		)

	if err != nil {
		if errors.Is(
			err,
			services.ErrTrackMoodNotFound,
		) {
			WriteError(
				w,
				http.StatusNotFound,
				"TRACK_NOT_FOUND",
				"track was not found",
			)
			return
		}

		log.Printf(
			"GetOwnedTrackMoods failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"MOOD_LOAD_FAILED",
			"failed to load track moods",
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

func (h *MoodHandler) UpdateOwnedTrackMoods(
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
			http.StatusForbidden,
			"ARTIST_PROFILE_REQUIRED",
			"an artist profile is required",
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
			"music id must be a positive integer",
		)
		return
	}

	var req updateTrackMoodsRequest

	decoder :=
		json.NewDecoder(
			r.Body,
		)

	decoder.DisallowUnknownFields()

	if err :=
		decoder.Decode(
			&req,
		); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid mood update request",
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
				"choose between 1 and 5 active moods",
			)
			return
		}

		log.Printf(
			"UpdateOwnedTrackMoods failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"MOOD_UPDATE_FAILED",
			"failed to update track moods",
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
