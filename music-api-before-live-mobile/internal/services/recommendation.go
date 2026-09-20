package services

import (
	"context"
	"errors"
	"fmt"

	"music-api/internal/models"
	"music-api/internal/repository"

	"github.com/jackc/pgx/v5"
)

const (
	DefaultRecommendationLimit = 8
)

type RecommendationService struct {
	repo *repository.RecommendationRepository
}

func NewRecommendationService(
	repo *repository.RecommendationRepository,
) *RecommendationService {
	return &RecommendationService{
		repo: repo,
	}
}

func (s *RecommendationService) ForUser(
	ctx context.Context,
	userID int,
) (models.HomeRecommendation, error) {
	if userID <= 0 {
		return s.Popular(ctx)
	}

	anchor, err :=
		s.repo.LatestPlayedTrack(
			ctx,
			userID,
		)

	if errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return s.Popular(ctx)
	}

	if err != nil {
		return models.HomeRecommendation{},
			fmt.Errorf(
				"get latest played track: %w",
				err,
			)
	}

	tracks, err :=
		s.repo.RelatedTracks(
			ctx,
			anchor.ID,
			DefaultRecommendationLimit,
		)

	if err != nil {
		return models.HomeRecommendation{},
			fmt.Errorf(
				"get personalized recommendations: %w",
				err,
			)
	}

	return models.HomeRecommendation{
		Mode: "PERSONALIZED",

		Title: "Because You Listened To",

		Subtitle: anchor.SongTitle,

		Anchor: &anchor,

		Tracks: tracks,
	}, nil
}

func (s *RecommendationService) Popular(
	ctx context.Context,
) (models.HomeRecommendation, error) {
	anchor, err :=
		s.repo.MostPlayedTrack(ctx)

	if errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return models.HomeRecommendation{
			Mode: "POPULAR",

			Title: "Popular Right Now",

			Subtitle: "Based on listener activity",

			Tracks: []models.Music{},
		}, nil
	}

	if err != nil {
		return models.HomeRecommendation{},
			fmt.Errorf(
				"get most played track: %w",
				err,
			)
	}

	tracks, err :=
		s.repo.RelatedTracks(
			ctx,
			anchor.ID,
			DefaultRecommendationLimit,
		)

	if err != nil {
		return models.HomeRecommendation{},
			fmt.Errorf(
				"get popular recommendations: %w",
				err,
			)
	}

	return models.HomeRecommendation{
		Mode: "POPULAR",

		Title: "Popular Right Now",

		Subtitle: fmt.Sprintf(
			"More music like %s",
			anchor.SongTitle,
		),

		Anchor: &anchor,

		Tracks: tracks,
	}, nil
}
