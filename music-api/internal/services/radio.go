package services

import (
	"context"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5"
	"music-api/internal/models"
	"strings"
)

const RadioLimit = 20
const MaxRadioExclusions = 200

var ErrInvalidRadioRequest = errors.New("invalid radio request")

type RadioRepository interface {
	RadioAnchor(context.Context, int) (models.Music, error)
	RadioTracks(context.Context, int, []int, int) ([]models.Music, error)
}
type RadioService struct{ repo RadioRepository }

func NewRadioService(repo RadioRepository) *RadioService { return &RadioService{repo: repo} }

type RadioResult struct {
	Anchor models.Music   `json:"anchor"`
	Tracks []models.Music `json:"tracks"`
}

func (s *RadioService) ForTrack(ctx context.Context, id int, exclude []int) (RadioResult, error) {
	if id <= 0 || id > 2147483647 || len(exclude) > MaxRadioExclusions {
		return RadioResult{}, ErrInvalidRadioRequest
	}
	ids := make([]int, 0, len(exclude)+1)
	seen := map[int]bool{id: true}
	ids = append(ids, id)
	for _, value := range exclude {
		if value <= 0 || value > 2147483647 {
			return RadioResult{}, ErrInvalidRadioRequest
		}
		if !seen[value] {
			ids = append(ids, value)
			seen[value] = true
		}
	}
	anchor, err := s.repo.RadioAnchor(ctx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return RadioResult{}, ErrMusicNotFound
	}
	if err != nil {
		return RadioResult{}, fmt.Errorf("load radio anchor: %w", err)
	}
	if strings.TrimSpace(anchor.AudioURL) == "" {
		return RadioResult{}, ErrMusicNotFound
	}
	tracks, err := s.repo.RadioTracks(ctx, id, ids, RadioLimit)
	if err != nil {
		return RadioResult{}, fmt.Errorf("load radio tracks: %w", err)
	}
	// Defensive de-duplication also guarantees [] rather than null on an empty catalogue.
	clean := make([]models.Music, 0, len(tracks))
	for _, track := range tracks {
		if track.ID <= 0 || seen[track.ID] || strings.TrimSpace(track.AudioURL) == "" {
			continue
		}
		seen[track.ID] = true
		clean = append(clean, track)
		if len(clean) == RadioLimit {
			break
		}
	}
	return RadioResult{Anchor: anchor, Tracks: clean}, nil
}
