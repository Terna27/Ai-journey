package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"music-api/internal/models"
	"music-api/internal/services"
)

type stubChartsRepository struct {
	gotAsOf  time.Time
	gotLimit int
	result   models.ChartsResult
	err      error
}

func (s *stubChartsRepository) GetCharts(
	_ context.Context,
	asOf time.Time,
	limit int,
) (models.ChartsResult, error) {
	s.gotAsOf = asOf
	s.gotLimit = limit
	if s.err != nil {
		return models.ChartsResult{}, s.err
	}
	return s.result, nil
}

func TestChartsHandlerGetCharts(t *testing.T) {
	now := time.Date(2026, 12, 3, 12, 0, 0, 0, time.UTC)
	expected := models.ChartsResult{
		AsOf:        now,
		WindowStart: now.Add(-7 * 24 * time.Hour),
		WindowEnd:   now,
		WindowDays:  7,
		ScopeLabel:  models.ChartsScopeLabel,
		TopSongs: []models.ChartSongEntry{
			{
				Rank:            1,
				Track:           models.Music{ID: 11, SongTitle: "Crown Song", ArtistName: "Ada"},
				StreamCount:     9,
				TotalListenedMS: 1_250_000,
			},
		},
		TopArtists: []models.ChartArtistEntry{
			{
				Rank:            1,
				Artist:          models.ChartArtist{ID: 3, Name: "Ada"},
				StreamCount:     14,
				TotalListenedMS: 2_000_000,
			},
		},
	}

	repo := &stubChartsRepository{result: expected}
	h := NewChartsHandler(services.NewChartsService(repo))

	req := httptest.NewRequest(http.MethodGet, "/api/v1/charts?limit=10", nil)
	rec := httptest.NewRecorder()
	h.GetCharts(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d (%s)", rec.Code, rec.Body.String())
	}
	if repo.gotLimit != 10 {
		t.Fatalf("expected limit 10 forwarded to repository, got %d", repo.gotLimit)
	}
	if !repo.gotAsOf.IsZero() {
		t.Fatalf("expected zero asOf so repository uses DB snapshot clock, got %v", repo.gotAsOf)
	}

	var decoded models.ChartsResult
	if err := json.Unmarshal(rec.Body.Bytes(), &decoded); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if decoded.WindowDays != 7 || decoded.ScopeLabel != models.ChartsScopeLabel {
		t.Fatalf("unexpected metadata: %+v", decoded)
	}
	if !decoded.AsOf.Equal(now) || !decoded.WindowStart.Equal(expected.WindowStart) || !decoded.WindowEnd.Equal(expected.WindowEnd) {
		t.Fatalf("unexpected window timestamps: %+v", decoded)
	}
	if len(decoded.TopSongs) != 1 || decoded.TopSongs[0].Rank != 1 || decoded.TopSongs[0].Track.ID != 11 {
		t.Fatalf("unexpected top songs: %+v", decoded.TopSongs)
	}
	if len(decoded.TopArtists) != 1 || decoded.TopArtists[0].Rank != 1 || decoded.TopArtists[0].Artist.ID != 3 {
		t.Fatalf("unexpected top artists: %+v", decoded.TopArtists)
	}
}

func TestChartsHandlerDefaultAndValidation(t *testing.T) {
	t.Run("default limit when omitted", func(t *testing.T) {
		repo := &stubChartsRepository{}
		h := NewChartsHandler(services.NewChartsService(repo))

		req := httptest.NewRequest(http.MethodGet, "/api/v1/charts", nil)
		rec := httptest.NewRecorder()
		h.GetCharts(rec, req)

		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", rec.Code)
		}
		if repo.gotLimit != models.DefaultChartsLimit {
			t.Fatalf("expected default limit %d, got %d", models.DefaultChartsLimit, repo.gotLimit)
		}
	})

	for _, rawLimit := range []string{"0", "-3", "51", "abc"} {
		t.Run("rejects invalid limit "+rawLimit, func(t *testing.T) {
			repo := &stubChartsRepository{}
			h := NewChartsHandler(services.NewChartsService(repo))

			req := httptest.NewRequest(http.MethodGet, "/api/v1/charts?limit="+rawLimit, nil)
			rec := httptest.NewRecorder()
			h.GetCharts(rec, req)

			if rec.Code != http.StatusBadRequest {
				t.Fatalf("limit=%s expected 400, got %d", rawLimit, rec.Code)
			}
		})
	}

	t.Run("returns 500 when service fails", func(t *testing.T) {
		repo := &stubChartsRepository{err: errors.New("db unavailable")}
		h := NewChartsHandler(services.NewChartsService(repo))

		req := httptest.NewRequest(http.MethodGet, "/api/v1/charts", nil)
		rec := httptest.NewRecorder()
		h.GetCharts(rec, req)

		if rec.Code != http.StatusInternalServerError {
			t.Fatalf("expected 500, got %d", rec.Code)
		}
	})
}
