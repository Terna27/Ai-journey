package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/services"
	"net/http"
	"strconv"
)

type PlaylistCollaborationService interface {
	State(context.Context, int64, int) (models.PlaylistCollaboration, error)
	SetEnabled(context.Context, int64, int, bool) error
	Invite(context.Context, int64, int) (models.PlaylistInvite, error)
	Join(context.Context, int, string) (int64, error)
	Remove(context.Context, int64, int, int) error
	Leave(context.Context, int64, int) error
}
type PlaylistCollaborationHandler struct{ Service PlaylistCollaborationService }

func NewPlaylistCollaborationHandler(service PlaylistCollaborationService) *PlaylistCollaborationHandler {
	return &PlaylistCollaborationHandler{Service: service}
}
func collaborationUser(w http.ResponseWriter, r *http.Request) (int, bool) {
	id, ok := middleware.UserIDFromContext(r.Context())
	if !ok {
		WriteError(w, 401, "AUTHENTICATION_REQUIRED", "sign in to manage playlists")
	}
	return id, ok
}
func collaborationID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		WriteError(w, 400, "VALIDATION_ERROR", "invalid playlist ID")
		return 0, false
	}
	return id, true
}
func collaborationFailure(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, services.ErrPlaylistNotFound):
		WriteError(w, 404, "PLAYLIST_NOT_FOUND", "playlist or membership not found")
	case errors.Is(err, services.ErrInvalidPlaylistInvite):
		WriteError(w, 400, "INVALID_INVITE", "invite code is invalid or expired")
	case errors.Is(err, services.ErrCollaborationLimit):
		WriteError(w, 409, "MEMBER_LIMIT", err.Error())
	case errors.Is(err, services.ErrUserAuthenticationRequired):
		WriteError(w, 401, "AUTHENTICATION_REQUIRED", "sign in to manage playlists")
	default:
		WriteError(w, 500, "COLLABORATION_FAILED", "unable to update playlist collaboration")
	}
}
func collaborationBody(w http.ResponseWriter, r *http.Request, dest any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 4096)
	defer r.Body.Close()
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dest); err != nil {
		WriteError(w, 400, "INVALID_REQUEST", "invalid request body")
		return false
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		WriteError(w, 400, "INVALID_REQUEST", "invalid request body")
		return false
	}
	return true
}
func (h *PlaylistCollaborationHandler) State(w http.ResponseWriter, r *http.Request) {
	user, ok := collaborationUser(w, r)
	if !ok {
		return
	}
	id, ok := collaborationID(w, r)
	if !ok {
		return
	}
	state, err := h.Service.State(r.Context(), id, user)
	if err != nil {
		collaborationFailure(w, err)
		return
	}
	WriteJSON(w, 200, state)
}
func (h *PlaylistCollaborationHandler) SetEnabled(w http.ResponseWriter, r *http.Request) {
	user, ok := collaborationUser(w, r)
	if !ok {
		return
	}
	id, ok := collaborationID(w, r)
	if !ok {
		return
	}
	var body struct {
		Enabled *bool `json:"enabled"`
	}
	if !collaborationBody(w, r, &body) {
		return
	}
	if body.Enabled == nil {
		WriteError(w, 400, "INVALID_REQUEST", "enabled is required")
		return
	}
	if err := h.Service.SetEnabled(r.Context(), id, user, *body.Enabled); err != nil {
		collaborationFailure(w, err)
		return
	}
	WriteJSON(w, 200, map[string]bool{"enabled": *body.Enabled})
}
func (h *PlaylistCollaborationHandler) Invite(w http.ResponseWriter, r *http.Request) {
	user, ok := collaborationUser(w, r)
	if !ok {
		return
	}
	id, ok := collaborationID(w, r)
	if !ok {
		return
	}
	invite, err := h.Service.Invite(r.Context(), id, user)
	if err != nil {
		collaborationFailure(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	WriteJSON(w, 201, invite)
}
func (h *PlaylistCollaborationHandler) Join(w http.ResponseWriter, r *http.Request) {
	user, ok := collaborationUser(w, r)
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
		collaborationFailure(w, err)
		return
	}
	WriteJSON(w, 200, map[string]int64{"playlist_id": id})
}
func (h *PlaylistCollaborationHandler) Remove(w http.ResponseWriter, r *http.Request) {
	user, ok := collaborationUser(w, r)
	if !ok {
		return
	}
	id, ok := collaborationID(w, r)
	if !ok {
		return
	}
	member, err := strconv.Atoi(r.PathValue("userID"))
	if err != nil || member <= 0 {
		WriteError(w, 400, "VALIDATION_ERROR", "invalid member ID")
		return
	}
	if err = h.Service.Remove(r.Context(), id, user, member); err != nil {
		collaborationFailure(w, err)
		return
	}
	w.WriteHeader(204)
}
func (h *PlaylistCollaborationHandler) Leave(w http.ResponseWriter, r *http.Request) {
	user, ok := collaborationUser(w, r)
	if !ok {
		return
	}
	id, ok := collaborationID(w, r)
	if !ok {
		return
	}
	if err := h.Service.Leave(r.Context(), id, user); err != nil {
		collaborationFailure(w, err)
		return
	}
	w.WriteHeader(204)
}
