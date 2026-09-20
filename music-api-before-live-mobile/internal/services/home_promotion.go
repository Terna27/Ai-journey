package services

import (
	"context"
	"errors"
	"strings"

	"music-api/internal/models"
	"music-api/internal/repository"
)

type HomePromotionService struct {
	repo *repository.HomePromotionRepository
}

func NewHomePromotionService(
	repo *repository.HomePromotionRepository,
) *HomePromotionService {
	return &HomePromotionService{
		repo: repo,
	}
}

func (s *HomePromotionService) PublicHome(
	ctx context.Context,
) (models.PublicHomePromotions, error) {
	items, err :=
		s.repo.ListActive(ctx)
	if err != nil {
		return models.PublicHomePromotions{}, err
	}

	result :=
		models.PublicHomePromotions{
			AfterNewMusic:    make([]models.HomePromotion, 0),
			AfterNewReleases: make([]models.HomePromotion, 0),
		}

	for _, item := range items {
		switch item.Placement {
		case models.HomePlacementAfterNewMusic:
			result.AfterNewMusic =
				append(
					result.AfterNewMusic,
					item,
				)

		case models.HomePlacementAfterNewReleases:
			result.AfterNewReleases =
				append(
					result.AfterNewReleases,
					item,
				)
		}
	}

	return result, nil
}

func (s *HomePromotionService) ListAdmin(
	ctx context.Context,
) ([]models.HomePromotion, error) {
	return s.repo.ListAll(ctx)
}

func validatePromotion(
	input models.CreateHomePromotionInput,
) error {
	input.Title =
		strings.TrimSpace(input.Title)

	if input.Title == "" {
		return errors.New(
			"title is required",
		)
	}

	switch input.Placement {
	case models.HomePlacementAfterNewMusic,
		models.HomePlacementAfterNewReleases:
	default:
		return errors.New(
			"invalid placement",
		)
	}

	switch input.ContentType {
	case "MUSIC_AD",
		"PLATFORM_AD",
		"PODCAST_AD",
		"UPCOMING_PODCAST",
		"PODCAST",
		"LIVE_PODCAST":
	default:
		return errors.New(
			"invalid content_type",
		)
	}

	isPodcastPromotion :=
		input.ContentType == "PODCAST" ||
			input.ContentType == "UPCOMING_PODCAST" ||
			input.ContentType == "LIVE_PODCAST"

	if isPodcastPromotion &&
		input.TargetID == nil {
		return errors.New(
			"podcast promotions require target_id",
		)
	}

	if input.StartsAt != nil &&
		input.EndsAt != nil &&
		!input.EndsAt.After(
			*input.StartsAt,
		) {
		return errors.New(
			"ends_at must be after starts_at",
		)
	}

	return nil
}

func (s *HomePromotionService) CreateAdmin(
	ctx context.Context,
	input models.CreateHomePromotionInput,
	adminUserID *int64,
) (models.HomePromotion, error) {
	if err := validatePromotion(input); err != nil {
		return models.HomePromotion{}, err
	}

	return s.repo.Create(
		ctx,
		input,
		adminUserID,
	)
}

func (s *HomePromotionService) DeleteAdmin(
	ctx context.Context,
	id int64,
) error {
	return s.repo.Delete(ctx, id)
}

func (s *HomePromotionService) SetActiveAdmin(
	ctx context.Context,
	id int64,
	active bool,
) (models.HomePromotion, error) {
	return s.repo.SetActive(
		ctx,
		id,
		active,
	)
}
