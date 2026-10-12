package handler

import (
	"context"
	"music-api/internal/repository"
	"net/http"
	"time"
)

type ArtistAlertsHandler struct {
	Repo *repository.ArtistFollowRepository
}

func (h *ArtistAlertsHandler) Get(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
	defer cancel()
	result, err := h.Repo.AlertFeed(ctx, user)
	if err != nil {
		WriteError(w, 500, "ARTIST_ALERTS_FAILED", "unable to load artist alerts")
		return
	}
	WriteJSON(w, 200, result)
}
func (h *ArtistAlertsHandler) Read(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	var body struct {
		ID string `json:"id"`
	}
	if !collaborationBody(w, r, &body) {
		return
	}
	if body.ID == "" || len(body.ID) > 100 {
		WriteError(w, 400, "INVALID_ALERT", "invalid alert")
		return
	}
	if err := h.Repo.ReadAlert(r.Context(), user, body.ID); err != nil {
		WriteError(w, 500, "ARTIST_ALERTS_FAILED", "unable to update artist alerts")
		return
	}
	w.WriteHeader(204)
}
func (h *ArtistAlertsHandler) Preferences(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	var body struct {
		Releases *bool `json:"releases"`
		Live     *bool `json:"live"`
	}
	if !collaborationBody(w, r, &body) {
		return
	}
	if body.Releases == nil || body.Live == nil {
		WriteError(w, 400, "INVALID_ALERT_PREFERENCES", "both preferences are required")
		return
	}
	if err := h.Repo.AlertPreferences(r.Context(), user, *body.Releases, *body.Live); err != nil {
		WriteError(w, 500, "ARTIST_ALERTS_FAILED", "unable to update preferences")
		return
	}
	w.WriteHeader(204)
}
