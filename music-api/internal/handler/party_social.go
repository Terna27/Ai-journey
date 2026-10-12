package handler

import (
	"encoding/hex"
	"music-api/internal/repository"
	"net/http"
	"unicode/utf8"
)

type PartySocialHandler struct {
	Repo *repository.ListeningPartyRepository
}

func (h *PartySocialHandler) Action(w http.ResponseWriter, r *http.Request) {
	user, ok := partyUser(w, r)
	if !ok {
		return
	}
	var body repository.PartySocialAction
	if !collaborationBody(w, r, &body) {
		return
	}
	id := r.PathValue("id")
	_, decodeErr := hex.DecodeString(id)
	valid := len(id) == 32 && decodeErr == nil && utf8.ValidString(body.Text) && utf8.RuneCountInString(body.Text) <= 500
	switch body.Kind {
	case "burst":
		valid = valid && len(body.Bursts) > 0 && len(body.Bursts) <= 3
	case "request":
		valid = valid && body.TrackID > 0
	case "approve", "reject":
		valid = valid && body.Revision > 0 && len(body.RequestID) > 0 && len(body.RequestID) <= 80
	case "handover", "remove":
		valid = valid && body.Revision > 0 && body.UserID > 0
	case "vote", "pin":
		valid = valid && body.Revision > 0
	case "typing":
		valid = valid && (body.Text == "start" || body.Text == "stop")
	default:
		valid = false
	}
	if !valid {
		WriteError(w, 400, "INVALID_PARTY_ACTION", "check the party action")
		return
	}
	if err := h.Repo.Social(r.Context(), r.PathValue("id"), user, body); err != nil {
		partyFailure(w, err)
		return
	}
	w.WriteHeader(204)
}
