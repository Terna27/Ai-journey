package handler

import (
	"context"
	"music-api/internal/middleware"
	"music-api/internal/repository"
	"net/http/httptest"
	"testing"
	"time"
)

type recapFake struct {
	user       int
	start, end time.Time
}

func (f *recapFake) ListeningRecap(_ context.Context, user int, start, end time.Time) (repository.ListeningRecap, error) {
	f.user = user
	f.start = start
	f.end = end
	return repository.ListeningRecap{TopSongs: []repository.RecapItem{}, TopArtists: []repository.RecapItem{}, TopGenres: []repository.RecapItem{}}, nil
}
func TestListeningRecapAuthAndPeriod(t *testing.T) {
	for _, test := range []struct {
		url  string
		auth bool
		want int
	}{{"/?month=2026-01&timezone=Africa%2FLagos", false, 401}, {"/?month=2026-01&timezone=Africa%2FLagos&user_id=99", true, 200}, {"/?month=2026-13", true, 400}, {"/?month=2099-01", true, 400}, {"/?timezone=invalid-zone", true, 400}} {
		repo := &recapFake{}
		request := httptest.NewRequest("GET", test.url, nil)
		if test.auth {
			request = request.WithContext(middleware.WithUserID(request.Context(), 7))
		}
		response := httptest.NewRecorder()
		(&ListeningRecapHandler{Repo: repo}).Get(response, request)
		if response.Code != test.want {
			t.Fatalf("%s got %d", test.url, response.Code)
		}
		if test.want == 200 {
			if repo.user != 7 {
				t.Fatal("identity was not taken from auth")
			}
			if repo.start.UTC().Format(time.RFC3339) != "2025-12-31T23:00:00Z" {
				t.Fatal(repo.start)
			}
			if response.Header().Get("Cache-Control") != "no-store" {
				t.Fatal("missing private cache header")
			}
		}
	}
}
func TestRecapMonthDSTAndLeapYear(t *testing.T) {
	start, end, _, err := recapPeriod("2024-03", "America/New_York", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if end.Sub(start) != 31*24*time.Hour-time.Hour {
		t.Fatal("DST month length wrong", end.Sub(start))
	}
	start, end, _, err = recapPeriod("2024-02", "UTC", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC))
	if err != nil || end.Sub(start) != 29*24*time.Hour {
		t.Fatal("leap month wrong", err)
	}
}
