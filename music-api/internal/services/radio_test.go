package services

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5"
	"music-api/internal/models"
	"testing"
)

type radioFake struct {
	anchor     models.Music
	err        error
	tracks     []models.Music
	exclusions []int
	called     bool
}

func (f *radioFake) RadioAnchor(context.Context, int) (models.Music, error) { return f.anchor, f.err }
func (f *radioFake) RadioTracks(_ context.Context, _ int, exclude []int, _ int) ([]models.Music, error) {
	f.called = true
	f.exclusions = exclude
	return f.tracks, nil
}
func TestRadioExcludesAnchorAndDuplicates(t *testing.T) {
	f := &radioFake{anchor: models.Music{ID: 1, AudioURL: "audio"}, tracks: []models.Music{{ID: 1, AudioURL: "a"}, {ID: 2, AudioURL: "b"}, {ID: 3, AudioURL: "c"}, {ID: 3, AudioURL: "c"}, {ID: 4, AudioURL: " "}}}
	result, err := NewRadioService(f).ForTrack(context.Background(), 1, []int{2, 2})
	if err != nil || len(result.Tracks) != 1 || result.Tracks[0].ID != 3 {
		t.Fatalf("unexpected radio: %+v, %v", result, err)
	}
	if len(f.exclusions) != 2 {
		t.Fatalf("exclusions not deduplicated: %v", f.exclusions)
	}
}
func TestRadioUnavailableAnchorStopsBeforeCandidates(t *testing.T) {
	for _, f := range []*radioFake{{err: pgx.ErrNoRows}, {anchor: models.Music{ID: 1, AudioURL: " "}}} {
		_, err := NewRadioService(f).ForTrack(context.Background(), 1, nil)
		if !errors.Is(err, ErrMusicNotFound) || f.called {
			t.Fatalf("unexpected result %v, queried=%v", err, f.called)
		}
	}
}
func TestRadioInvalidInput(t *testing.T) {
	for _, input := range []struct {
		id      int
		exclude []int
	}{{0, nil}, {1, []int{-1}}, {1, make([]int, 201)}, {2147483648, nil}} {
		f := &radioFake{}
		_, err := NewRadioService(f).ForTrack(context.Background(), input.id, input.exclude)
		if !errors.Is(err, ErrInvalidRadioRequest) {
			t.Fatalf("expected invalid request: %v", err)
		}
	}
}
func TestRadioEmptyArray(t *testing.T) {
	f := &radioFake{anchor: models.Music{ID: 1, AudioURL: "a"}}
	result, err := NewRadioService(f).ForTrack(context.Background(), 1, nil)
	if err != nil || result.Tracks == nil || len(result.Tracks) != 0 {
		t.Fatalf("expected empty slice: %+v %v", result, err)
	}
}
