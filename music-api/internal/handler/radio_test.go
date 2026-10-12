package handler

import (
	"context"
	"music-api/internal/services"
	"net/http"
	"net/http/httptest"
	"testing"
)

type radioServiceStub struct {
	called bool
	err    error
}

func (s *radioServiceStub) ForTrack(context.Context, int, []int) (services.RadioResult, error) {
	s.called = true
	return services.RadioResult{}, s.err
}
func TestRadioHandlerRejectsInvalidQueries(t *testing.T) {
	for _, url := range []string{"/music/0/radio", "/music/1/radio?exclude=-1", "/music/1/radio?exclude=2,", "/music/1/radio?exclude=abc"} {
		stub := &radioServiceStub{}
		mux := http.NewServeMux()
		mux.HandleFunc("GET /music/{id}/radio", NewRadioHandler(stub).ForTrack)
		rr := httptest.NewRecorder()
		mux.ServeHTTP(rr, httptest.NewRequest("GET", url, nil))
		if rr.Code != 400 || stub.called {
			t.Fatalf("%s: status %d, called %v", url, rr.Code, stub.called)
		}
	}
}
func TestRadioHandlerNotFound(t *testing.T) {
	stub := &radioServiceStub{err: services.ErrMusicNotFound}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /music/{id}/radio", NewRadioHandler(stub).ForTrack)
	rr := httptest.NewRecorder()
	mux.ServeHTTP(rr, httptest.NewRequest("GET", "/music/1/radio", nil))
	if rr.Code != 404 {
		t.Fatalf("status %d", rr.Code)
	}
}
