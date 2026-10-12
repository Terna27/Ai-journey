package handler

import (
	"context"
	"errors"
	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/repository"
	"music-api/internal/services"
	"net/http"
)

type ListeningPartyService interface {
	Create(context.Context, int, string, []int, ...int) (string, string, error)
	Join(context.Context, int, string) (string, error)
	Snapshot(context.Context, string, int) (models.ListeningParty, error)
	Control(context.Context, string, int, models.PartyControl) error
	Invite(context.Context, string, int) (string, error)
	Event(context.Context, string, int, string, string) error
	Leave(context.Context, string, int) error
}
type ListeningPartyHandler struct{ Service ListeningPartyService }

func NewListeningPartyHandler(service ListeningPartyService) *ListeningPartyHandler {
	return &ListeningPartyHandler{Service: service}
}
func partyUser(w http.ResponseWriter, r *http.Request) (int, bool) {
	user, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		WriteError(w, 401, "AUTHENTICATION_REQUIRED", "sign in to join a listening party")
	}
	w.Header().Set("Cache-Control", "no-store")
	return user, ok
}
func partyFailure(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, services.ErrInvalidPartyRequest):
		WriteError(w, 400, "INVALID_PARTY_REQUEST", "check the party code, queue or message")
	case errors.Is(err, services.ErrUserAuthenticationRequired):
		WriteError(w, 401, "AUTHENTICATION_REQUIRED", "sign in to join a party")
	case errors.Is(err, repository.ErrPartyNotFound):
		WriteError(w, 404, "PARTY_NOT_FOUND", err.Error())
	case errors.Is(err, repository.ErrPartyForbidden):
		WriteError(w, 403, "HOST_REQUIRED", err.Error())
	case errors.Is(err, repository.ErrPartyConflict):
		WriteError(w, 409, "PARTY_CHANGED", err.Error())
	case errors.Is(err, repository.ErrPartyFull):
		WriteError(w, 409, "PARTY_FULL", err.Error())
	case errors.Is(err, repository.ErrPartyTrackUnavailable):
		WriteError(w, 410, "PARTY_TRACK_UNAVAILABLE", err.Error())
	case errors.Is(err, repository.ErrPartyRateLimit):
		w.Header().Set("Retry-After", "1")
		WriteError(w, 429, "PARTY_RATE_LIMIT", err.Error())
	default:
		WriteError(w, 500, "PARTY_FAILED", "unable to update listening party")
	}
}
func (h *ListeningPartyHandler) Create(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	var body struct {
		Title    string `json:"title"`
		Mode     string `json:"mode"`
		Duration *int   `json:"duration_minutes"`
		Queue    []int  `json:"queue_ids"`
	}
	if !collaborationBody(w, r, &body) {
		return
	}
	minutes := 360
	switch body.Mode {
	case "":
		if body.Duration != nil {
			WriteError(w, 400, "INVALID_PARTY_DURATION", "choose a party mode")
			return
		}
	case "host":
		if body.Duration != nil {
			WriteError(w, 400, "INVALID_PARTY_DURATION", "host-ended parties have no timer")
			return
		}
		minutes = -1
	case "timed":
		if body.Duration == nil || *body.Duration < 1 || *body.Duration > 1440 {
			WriteError(w, 400, "INVALID_PARTY_DURATION", "choose 1 to 1440 minutes")
			return
		}
		minutes = *body.Duration
	default:
		WriteError(w, 400, "INVALID_PARTY_DURATION", "choose timed or host")
		return
	}
	id, code, err := h.Service.Create(r.Context(), user, body.Title, body.Queue, minutes)
	if err != nil {
		partyFailure(w, err)
		return
	}
	WriteJSON(w, 201, map[string]string{"id": id, "code": code})
}
func (h *ListeningPartyHandler) Join(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	var body struct {
		Code string `json:"code"`
	}
	if !collaborationBody(w, r, &body) {
		return
	}
	id, err := h.Service.Join(r.Context(), user, body.Code)
	if err != nil {
		partyFailure(w, err)
		return
	}
	WriteJSON(w, 200, map[string]string{"id": id})
}
func (h *ListeningPartyHandler) Snapshot(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	state, err := h.Service.Snapshot(r.Context(), r.PathValue("id"), user)
	if err != nil {
		partyFailure(w, err)
		return
	}
	WriteJSON(w, 200, state)
}
func (h *ListeningPartyHandler) Control(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	var body models.PartyControl
	if !collaborationBody(w, r, &body) {
		return
	}
	if err := h.Service.Control(r.Context(), r.PathValue("id"), user, body); err != nil {
		partyFailure(w, err)
		return
	}
	w.WriteHeader(204)
}
func (h *ListeningPartyHandler) Invite(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	code, err := h.Service.Invite(r.Context(), r.PathValue("id"), user)
	if err != nil {
		partyFailure(w, err)
		return
	}
	WriteJSON(w, 201, map[string]string{"code": code})
}
func (h *ListeningPartyHandler) Event(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	var body struct {
		Kind string `json:"kind"`
		Body string `json:"body"`
	}
	if !collaborationBody(w, r, &body) {
		return
	}
	if err := h.Service.Event(r.Context(), r.PathValue("id"), user, body.Kind, body.Body); err != nil {
		partyFailure(w, err)
		return
	}
	w.WriteHeader(204)
}
func (h *ListeningPartyHandler) Leave(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	if err := h.Service.Leave(r.Context(), r.PathValue("id"), user); err != nil {
		partyFailure(w, err)
		return
	}
	w.WriteHeader(204)
}
