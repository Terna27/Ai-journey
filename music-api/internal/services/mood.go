package services

import (
	"context"
	"errors"
	"strings"

	"music-api/internal/models"
	"music-api/internal/repository"

	"github.com/jackc/pgx/v5"
)

var (
	ErrMoodNotFound = errors.New(
		"mood not found",
	)

	ErrInvalidMoodSelection = errors.New(
		"invalid mood selection",
	)
)

type MoodService struct {
	repo *repository.MoodRepository
}

func NewMoodService(
	repo *repository.MoodRepository,
) *MoodService {
	return &MoodService{
		repo: repo,
	}
}

func (s *MoodService) List(
	ctx context.Context,
) ([]models.Mood, error) {
	return s.repo.ListPublic(ctx)
}

func (s *MoodService) Tracks(
	ctx context.Context,
	slug string,
	limit int,
	offset int,
) (models.MoodTracksResult, error) {
	slug = strings.ToLower(
		strings.TrimSpace(slug),
	)

	if slug == "" {
		return models.MoodTracksResult{},
			ErrMoodNotFound
	}

	if limit < 1 {
		limit = 24
	}

	if limit > 100 {
		limit = 100
	}

	if offset < 0 {
		offset = 0
	}

	mood, err :=
		s.repo.GetPublicBySlug(
			ctx,
			slug,
		)
	if err != nil {
		if errors.Is(
			err,
			pgx.ErrNoRows,
		) {
			return models.MoodTracksResult{},
				ErrMoodNotFound
		}

		return models.MoodTracksResult{},
			err
	}

	tracks, err :=
		s.repo.TracksBySlug(
			ctx,
			slug,
			limit,
			offset,
		)
	if err != nil {
		return models.MoodTracksResult{},
			err
	}

	return models.MoodTracksResult{
		Mood:   mood,
		Tracks: tracks,
	}, nil
}

func (s *MoodService) ReplaceTrackMoods(
	ctx context.Context,
	musicID int,
	artistID int,
	moodIDs []int64,
) ([]models.Mood, error) {
	if musicID < 1 ||
		artistID < 1 ||
		len(moodIDs) == 0 ||
		len(moodIDs) > 5 {
		return nil,
			ErrInvalidMoodSelection
	}

	seen := make(
		map[int64]struct{},
		len(moodIDs),
	)

	for _, moodID := range moodIDs {
		if moodID < 1 {
			return nil,
				ErrInvalidMoodSelection
		}

		if _, exists := seen[moodID]; exists {
			return nil,
				ErrInvalidMoodSelection
		}

		seen[moodID] = struct{}{}
	}

	if err := s.repo.ReplaceTrackMoods(
		ctx,
		musicID,
		artistID,
		moodIDs,
	); err != nil {
		if errors.Is(
			err,
			pgx.ErrNoRows,
		) {
			return nil,
				ErrInvalidMoodSelection
		}

		return nil, err
	}

	return s.repo.TrackMoods(
		ctx,
		musicID,
	)
}
