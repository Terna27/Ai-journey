package handler

import (
	"context"
	"errors"
	"log"
	"music-api/internal/services"
	"net/http"
	"strconv"
	"strings"
	"time"
)

type RadioService interface {
	ForTrack(context.Context, int, []int) (services.RadioResult, error)
}
type RadioHandler struct{ Service RadioService }

func NewRadioHandler(service RadioService) *RadioHandler { return &RadioHandler{Service: service} }
func (h *RadioHandler) ForTrack(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.Atoi(r.PathValue("id"))
	if err != nil || id <= 0 || id > 2147483647 {
		WriteError(w, 400, "VALIDATION_ERROR", "invalid music ID")
		return
	}
	excluded := make([]int, 0)
	raw := r.URL.Query().Get("exclude")
	if len(raw) > 2400 {
		WriteError(w, 400, "VALIDATION_ERROR", "too many excluded tracks")
		return
	}
	if raw != "" {
		parts := strings.Split(raw, ",")
		if len(parts) > services.MaxRadioExclusions {
			WriteError(w, 400, "VALIDATION_ERROR", "too many excluded tracks")
			return
		}
		for _, part := range parts {
			value, err := strconv.Atoi(part)
			if err != nil || value <= 0 || value > 2147483647 {
				WriteError(w, 400, "VALIDATION_ERROR", "invalid excluded track ID")
				return
			}
			excluded = append(excluded, value)
		}
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	result, err := h.Service.ForTrack(ctx, id, excluded)
	if err != nil {
		switch {
		case errors.Is(err, services.ErrMusicNotFound):
			WriteError(w, 404, "MUSIC_NOT_FOUND", "music not found")
		case errors.Is(err, services.ErrInvalidRadioRequest):
			WriteError(w, 400, "VALIDATION_ERROR", "invalid radio request")
		default:
			log.Printf("song radio failed: %v", err)
			WriteError(w, 500, "RADIO_FAILED", "unable to load song radio")
		}
		return
	}
	WriteJSON(w, 200, result)
}
