package handler

import (
	"encoding/json"
	"net/http"
	"regexp"
)

var podcastVisitorPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{20,100}$`)

func (h *PodcastHandler) MonthlyPodcasts(w http.ResponseWriter, r *http.Request) {
	items, err := h.Service.MonthlyPodcasts(r.Context())
	if err != nil {
		WriteError(w, 500, "PODCAST_DISCOVERY_FAILED", "Could not load this month's podcasts.")
		return
	}
	WriteJSON(w, 200, items)
}
func (h *PodcastHandler) RecordPodcastVisit(w http.ResponseWriter, r *http.Request) {
	id, ok := parsePositiveInt64PathID(r.PathValue("id"))
	if !ok {
		WriteError(w, 400, "INVALID_PODCAST_ID", "Invalid podcast.")
		return
	}
	var body struct {
		Visitor string `json:"visitor"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, 1024)
	if json.NewDecoder(r.Body).Decode(&body) != nil || !podcastVisitorPattern.MatchString(body.Visitor) {
		WriteError(w, 400, "INVALID_VISITOR", "Invalid visitor.")
		return
	}
	if err := h.Service.RecordPodcastVisit(r.Context(), id, body.Visitor); err != nil {
		WriteError(w, 500, "VISIT_FAILED", "Could not record visit.")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
