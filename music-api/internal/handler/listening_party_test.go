package handler

import (
	"context"
	"music-api/internal/middleware"
	"music-api/internal/repository"
	"net/http/httptest"
	"strings"
	"testing"
)

type partyHandlerFake struct {
	ListeningPartyService
	calls int
}

func (f *partyHandlerFake) Create(context.Context, int, string, []int, ...int) (string, string, error) {
	f.calls++
	return "room", "secret", nil
}
func TestPartyCreateRequiresAuthAndStrictBody(t *testing.T) {
	for _, tc := range []struct {
		body          string
		authenticated bool
		status        int
	}{{`{"title":"Friends","queue_ids":[1]}`, false, 401}, {`{"title":"Friends","queue_ids":[1],"extra":1}`, true, 400}, {`{"title":"Friends","queue_ids":[1]} {}`, true, 400}, {`{"title":"Friends","queue_ids":[1]}`, true, 201}} {
		f := &partyHandlerFake{}
		h := NewListeningPartyHandler(f)
		r := httptest.NewRequest("POST", "/", strings.NewReader(tc.body))
		if tc.authenticated {
			r = r.WithContext(middleware.WithUserID(r.Context(), 1))
		}
		w := httptest.NewRecorder()
		h.Create(w, r)
		if w.Code != tc.status {
			t.Fatal(w.Code, tc.status)
		}
		if w.Code != 201 && f.calls != 0 {
			t.Fatal("invalid request reached service")
		}
		if w.Code == 201 && w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("invite response must not be cached")
		}
	}
}
func TestPartyHTTPErrorMapping(t *testing.T) {
	for _, tc := range []struct {
		err    error
		status int
	}{{repository.ErrPartyNotFound, 404}, {repository.ErrPartyForbidden, 403}, {repository.ErrPartyConflict, 409}, {repository.ErrPartyFull, 409}, {repository.ErrPartyTrackUnavailable, 410}, {repository.ErrPartyRateLimit, 429}} {
		w := httptest.NewRecorder()
		partyFailure(w, tc.err)
		if w.Code != tc.status {
			t.Fatal(w.Code, tc.status)
		}
	}
}

func TestPartyDurationValidation(t *testing.T) {
	for _, test := range []struct {
		mode     string
		duration string
		want     int
	}{{"host", "", 201}, {"timed", ",\"duration_minutes\":30", 201}, {"timed", "", 400}, {"timed", ",\"duration_minutes\":0", 400}, {"timed", ",\"duration_minutes\":1441", 400}, {"host", ",\"duration_minutes\":30", 400}, {"invalid", "", 400}} {
		f := &partyHandlerFake{}
		h := NewListeningPartyHandler(f)
		body := `{"title":"Friends","queue_ids":[1],"mode":"` + test.mode + `"` + test.duration + `}`
		r := httptest.NewRequest("POST", "/", strings.NewReader(body))
		r = r.WithContext(middleware.WithUserID(r.Context(), 1))
		w := httptest.NewRecorder()
		h.Create(w, r)
		if w.Code != test.want {
			t.Fatalf("%s: %d", body, w.Code)
		}
		if test.want == 400 && f.calls != 0 {
			t.Fatal("invalid timer reached service")
		}
	}
}
