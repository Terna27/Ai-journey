package handler

import (
	"music-api/internal/middleware"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestTriviaAuthAndValidation(t *testing.T) {
	h := &TriviaHandler{}
	for _, test := range []struct {
		action, body, id string
		auth             bool
		want             int
	}{{"create", `{"mode":"solo"}`, "", false, 401}, {"create", `{"mode":"invalid"}`, "", true, 400}, {"create", `{"mode":"solo","unexpected":true}`, "", true, 400}, {"join", `{"code":"bad"}`, "", true, 400}, {"start", "", "bad", true, 400}, {"answer", `{"round":0,"choice_id":1}`, strings.Repeat("a", 32), true, 400}, {"answer", `{"round":1,"choice_id":-1}`, strings.Repeat("a", 32), true, 400}} {
		r := httptest.NewRequest("POST", "/", strings.NewReader(test.body))
		r.SetPathValue("id", test.id)
		if test.auth {
			r = r.WithContext(middleware.WithUserID(r.Context(), 1))
		}
		w := httptest.NewRecorder()
		switch test.action {
		case "create":
			h.Create(w, r)
		case "join":
			h.Join(w, r)
		case "start":
			h.Start(w, r)
		case "answer":
			h.Answer(w, r)
		}
		if w.Code != test.want {
			t.Fatalf("%s %s got %d", test.action, test.body, w.Code)
		}
	}
}
