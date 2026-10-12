package handler

import (
	"music-api/internal/middleware"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestPartySocialRejectsUnauthorizedAndInvalidBodies(t *testing.T) {
	for _, test := range []struct {
		body   string
		auth   bool
		status int
	}{{`{"kind":"typing","text":"start"}`, false, 401}, {`{"kind":"unknown"}`, true, 400}, {`{"kind":"request","track_id":0}`, true, 400}, {`{"kind":"pin","revision":1,"text":"hello","unexpected":true}`, true, 400}, {`{"kind":"vote","revision":0}`, true, 400}, {`{"kind":"typing","text":"invalid"}`, true, 400}} {
		request := httptest.NewRequest("POST", "/", strings.NewReader(test.body))
		request.SetPathValue("id", strings.Repeat("a", 32))
		if test.auth {
			request = request.WithContext(middleware.WithUserID(request.Context(), 1))
		}
		response := httptest.NewRecorder()
		(&PartySocialHandler{}).Action(response, request)
		if response.Code != test.status {
			t.Fatalf("%s: got %d want %d", test.body, response.Code, test.status)
		}
	}
}
