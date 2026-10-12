package handler

import (
	"music-api/internal/middleware"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestArtistAlertsRequireAuthAndStrictBodies(t *testing.T) {
	h := &ArtistAlertsHandler{}
	for _, test := range []struct {
		action string
		body   string
		auth   bool
		want   int
	}{{"get", "", false, 401}, {"read", `{"id":"all"}`, false, 401}, {"read", `{"id":""}`, true, 400}, {"read", `{"id":"all","unexpected":1}`, true, 400}, {"preferences", `{"releases":true}`, true, 400}, {"preferences", `{"releases":true,"live":true} {}`, true, 400}} {
		r := httptest.NewRequest("POST", "/", strings.NewReader(test.body))
		if test.auth {
			r = r.WithContext(middleware.WithUserID(r.Context(), 1))
		}
		w := httptest.NewRecorder()
		switch test.action {
		case "get":
			h.Get(w, r)
		case "read":
			h.Read(w, r)
		case "preferences":
			h.Preferences(w, r)
		}
		if w.Code != test.want {
			t.Fatalf("%s got %d", test.action, w.Code)
		}
	}
}
