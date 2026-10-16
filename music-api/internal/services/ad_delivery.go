package services

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"

	"music-api/internal/models"
	"music-api/internal/repository"
)

var (
	ErrInvalidPlacement             = errors.New("invalid or inactive ad placement requested")
	ErrVisibilityThresholdNotMet    = errors.New("ad impression did not meet visibility threshold (minimum 50% visibility for at least 1000ms)")
	ErrInvalidDestinationURL        = errors.New("invalid or unvalidated ad destination url")
	ErrMissingIdempotencyKey        = errors.New("idempotency key is required to prevent duplicate delivery events")
	ErrInvalidAdEventType           = errors.New("invalid ad event type; must be 'impression' or 'click'")
)

// Documented Salemx Visibility Threshold standards:
const (
	MinImpressionVisibilityPercent = 50.0
	MinImpressionDurationMS        = 1000
)

type AdDeliveryService interface {
	GetEligibleAds(ctx context.Context, placement string, excludeCampaignIDs []int64, limit int) (*models.AdDeliveryResponse, error)
	RecordEvent(ctx context.Context, input models.AdDeliveryEventInput, userID *int64) error
}

type adDeliveryService struct {
	deliveryRepo *repository.AdDeliveryRepository
}

func NewAdDeliveryService(deliveryRepo *repository.AdDeliveryRepository) AdDeliveryService {
	return &adDeliveryService{
		deliveryRepo: deliveryRepo,
	}
}

func currentPaymentDomain() string {
	secret := os.Getenv("PAYSTACK_SECRET_KEY")
	if strings.HasPrefix(secret, "sk_live_") {
		return "live"
	}
	return "test"
}

func (s *adDeliveryService) GetEligibleAds(
	ctx context.Context,
	placement string,
	excludeCampaignIDs []int64,
	limit int,
) (*models.AdDeliveryResponse, error) {
	cleanPlacement := strings.TrimSpace(placement)
	if cleanPlacement == "" {
		return nil, fmt.Errorf("%w: placement identifier is required", ErrInvalidPlacement)
	}

	p, err := s.deliveryRepo.GetPlacementByIdentifier(ctx, cleanPlacement)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrInvalidPlacement, err)
	}
	if !p.IsActive {
		return nil, fmt.Errorf("%w: placement %s is inactive", ErrInvalidPlacement, cleanPlacement)
	}

	ads, err := s.deliveryRepo.GetEligibleAds(ctx, cleanPlacement, currentPaymentDomain(), excludeCampaignIDs, limit)
	if err != nil {
		return nil, err
	}

	// Enrich with user-friendly CTA label
	for i := range ads {
		if ads[i].CTALabel == "" {
			switch cleanPlacement {
			case "reels_feed_video":
				ads[i].CTALabel = "Learn More"
			case "music_feed_banner":
				ads[i].CTALabel = "Listen Now"
			default:
				ads[i].CTALabel = "Visit Site"
			}
		}
	}

	return &models.AdDeliveryResponse{
		Placement: cleanPlacement,
		Ads:       ads,
	}, nil
}

func (s *adDeliveryService) RecordEvent(
	ctx context.Context,
	input models.AdDeliveryEventInput,
	userID *int64,
) error {
	eventType := strings.ToLower(strings.TrimSpace(input.EventType))
	if eventType != "impression" && eventType != "click" {
		return ErrInvalidAdEventType
	}
	input.EventType = eventType

	idempotencyKey := strings.TrimSpace(input.IdempotencyKey)
	if idempotencyKey == "" {
		return ErrMissingIdempotencyKey
	}
	input.IdempotencyKey = idempotencyKey

	if input.CampaignID <= 0 || input.CreativeID <= 0 {
		return fmt.Errorf("%w: campaign_id and creative_id are required", ErrInvalidInput)
	}

	// Visibility threshold enforcement for impressions:
	// "Record impressions only when an ad meets a documented visibility threshold; fetching or preloading must not count."
	if eventType == "impression" {
		if input.VisibilityPercentage != nil && *input.VisibilityPercentage < MinImpressionVisibilityPercent {
			return fmt.Errorf("%w: visibility %.1f%% is below minimum %.1f%%", ErrVisibilityThresholdNotMet, *input.VisibilityPercentage, MinImpressionVisibilityPercent)
		}
		if input.DurationMS != nil && *input.DurationMS < MinImpressionDurationMS {
			return fmt.Errorf("%w: view duration %dms is below minimum %dms", ErrVisibilityThresholdNotMet, *input.DurationMS, MinImpressionDurationMS)
		}
	}

	// Destination URL validation for clicks
	if eventType == "click" && input.Metadata != nil {
		if destRaw, ok := input.Metadata["destination_url"].(string); ok && destRaw != "" {
			u, err := url.ParseRequestURI(destRaw)
			if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
				return ErrInvalidDestinationURL
			}
		}
	}

	err := s.deliveryRepo.RecordEvent(ctx, input, userID)
	if err != nil {
		if errors.Is(err, repository.ErrDuplicateAdEvent) {
			// Idempotent: client retransmitted same event key
			return nil
		}
		return err
	}

	return nil
}
