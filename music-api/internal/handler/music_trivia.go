package handler

import (
	"encoding/hex"
	"errors"
	"music-api/internal/repository"
	"net/http"
	"strings"
)

type TriviaHandler struct{ Repo *repository.TriviaRepository }

func triviaError(w http.ResponseWriter, err error) {
	if errors.Is(err, repository.ErrTriviaLimit) {
		WriteError(w, 429, "TRIVIA_LIMIT", err.Error())
		return
	}
	if errors.Is(err, repository.ErrPartyTrackUnavailable) {
		WriteError(w, 410, "TRIVIA_TRACK_UNAVAILABLE", "A quiz track is no longer available. Create another challenge.")
		return
	}
	if errors.Is(err, repository.ErrTriviaInvalid) {
		WriteError(w, 400, "INVALID_TRIVIA_REQUEST", err.Error())
		return
	}
	if errors.Is(err, repository.ErrTriviaUnavailable) {
		WriteError(w, 409, "TRIVIA_UNAVAILABLE", err.Error())
		return
	}
	partyFailure(w, err)
}
func triviaID(w http.ResponseWriter, r *http.Request) (string, bool) {
	id := r.PathValue("id")
	_, err := hex.DecodeString(id)
	if err != nil || len(id) != 32 {
		WriteError(w, 400, "INVALID_TRIVIA_ID", "invalid challenge")
		return "", false
	}
	return id, true
}
func (h *TriviaHandler) Create(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	var body struct {
		Mode string `json:"mode"`
	}
	if !collaborationBody(w, r, &body) {
		return
	}
	id, code, err := h.Repo.Create(r.Context(), user, body.Mode)
	if err != nil {
		triviaError(w, err)
		return
	}
	WriteJSON(w, 201, map[string]string{"id": id, "code": code})
}
func (h *TriviaHandler) Join(w http.ResponseWriter, r *http.Request) {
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
	code := strings.ToLower(strings.TrimSpace(body.Code))
	_, err := hex.DecodeString(code)
	if err != nil || len(code) != 32 {
		WriteError(w, 400, "INVALID_TRIVIA_CODE", "paste the challenge code")
		return
	}
	id, err := h.Repo.Join(r.Context(), user, code)
	if err != nil {
		triviaError(w, err)
		return
	}
	WriteJSON(w, 200, map[string]string{"id": id})
}
func (h *TriviaHandler) State(w http.ResponseWriter, r *http.Request) { h.state(w, r, false) }
func (h *TriviaHandler) Start(w http.ResponseWriter, r *http.Request) { h.state(w, r, true) }
func (h *TriviaHandler) state(w http.ResponseWriter, r *http.Request, start bool) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	id, ok := triviaID(w, r)
	if !ok {
		return
	}
	state, err := h.Repo.State(r.Context(), id, user, start)
	if err != nil {
		triviaError(w, err)
		return
	}
	WriteJSON(w, 200, state)
}
func (h *TriviaHandler) Answer(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	id, ok := triviaID(w, r)
	if !ok {
		return
	}
	var body struct {
		Round  int `json:"round"`
		Choice int `json:"choice_id"`
	}
	if !collaborationBody(w, r, &body) {
		return
	}
	if body.Round < 1 || body.Round > 5 || body.Choice < 0 {
		WriteError(w, 400, "INVALID_TRIVIA_ANSWER", "invalid answer")
		return
	}
	result, err := h.Repo.Answer(r.Context(), id, user, body.Round, body.Choice)
	if err != nil {
		triviaError(w, err)
		return
	}
	WriteJSON(w, 200, result)
}
