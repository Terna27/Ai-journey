package services

import (
	"context"
	"fmt"
	"math"
	"regexp"
	"strings"

	"music-api/internal/models"
	"music-api/internal/repository"
)

var (
	nonSlugCharsRegex = regexp.MustCompile(`[^a-z0-9]+`)
)

func generateSlug(name string) string {
	slug := strings.ToLower(strings.TrimSpace(name))
	slug = nonSlugCharsRegex.ReplaceAllString(slug, "-")
	slug = strings.Trim(slug, "-")
	return slug
}

type AdminAdsService interface {
	GetOverview(ctx context.Context) (*models.AdminAdOverview, error)

	// Plans
	ListPlans(ctx context.Context) ([]models.AdvertisingPlan, error)
	GetPlan(ctx context.Context, id int64) (*models.AdvertisingPlan, error)
	CreatePlan(ctx context.Context, actor AdminActor, input models.CreateAdvertisingPlanInput) (*models.AdvertisingPlan, error)
	UpdatePlan(ctx context.Context, actor AdminActor, id int64, input models.UpdateAdvertisingPlanInput) (*models.AdvertisingPlan, error)
	SetPlanActive(ctx context.Context, actorUserID int, id int64, isActive bool) (*models.AdvertisingPlan, error)
	DeletePlan(ctx context.Context, actorUserID int, id int64) error

	// Campaigns
	ListCampaigns(ctx context.Context, status string, search string, limit, offset int) ([]models.AdminCampaignSummary, int, error)
	ApproveCampaign(ctx context.Context, actorUserID int, id int64) (*models.AdCampaign, error)
	RejectCampaign(ctx context.Context, actorUserID int, id int64, reason string) (*models.AdCampaign, error)
	PauseCampaign(ctx context.Context, actorUserID int, id int64) (*models.AdCampaign, error)

	// Creatives
	ListCreatives(ctx context.Context, moderationStatus string, limit, offset int) ([]models.AdminCreativeSummary, int, error)
	ApproveCreative(ctx context.Context, actorUserID int, id int64) (*models.AdCreative, error)
	RejectCreative(ctx context.Context, actorUserID int, id int64, reason string) (*models.AdCreative, error)

	// Placements
	ListPlacements(ctx context.Context) ([]models.AdPlacement, error)
	SetPlacementActive(ctx context.Context, actorUserID int, id int64, isActive bool) (*models.AdPlacement, error)

	// Payments
	ListPayments(ctx context.Context, status string, limit, offset int) ([]models.AdminPaymentSummary, int, error)
}

func resolveAndValidatePrice(priceAmount *int64, priceNaira *float64) (*int64, error) {
	if priceNaira != nil {
		if *priceNaira <= 0 {
			return nil, fmt.Errorf("%w: price amount must be greater than zero", ErrInvalidInput)
		}
		koboFloat := *priceNaira * 100
		roundedKobo := math.Round(koboFloat)
		if math.Abs(koboFloat-roundedKobo) > 1e-4 {
			return nil, fmt.Errorf("%w: price cannot have more than two decimal places", ErrInvalidInput)
		}
		kobo := int64(roundedKobo)
		if kobo <= 0 {
			return nil, fmt.Errorf("%w: price amount must be greater than zero", ErrInvalidInput)
		}
		return &kobo, nil
	}

	if priceAmount != nil {
		if *priceAmount <= 0 {
			return nil, fmt.Errorf("%w: price amount must be greater than zero", ErrInvalidInput)
		}
		return priceAmount, nil
	}

	return nil, nil
}

type adminAdsService struct {
	adminAdsRepo  *repository.AdminAdsRepository
	planRepo      *repository.AdvertisingPlanRepository
	placementRepo *repository.AdPlacementRepository
}

func NewAdminAdsService(
	adminAdsRepo *repository.AdminAdsRepository,
	planRepo *repository.AdvertisingPlanRepository,
	placementRepo *repository.AdPlacementRepository,
) AdminAdsService {
	return &adminAdsService{
		adminAdsRepo:  adminAdsRepo,
		planRepo:      planRepo,
		placementRepo: placementRepo,
	}
}

func (s *adminAdsService) GetOverview(ctx context.Context) (*models.AdminAdOverview, error) {
	return s.adminAdsRepo.GetOverview(ctx)
}

func (s *adminAdsService) ListPlans(ctx context.Context) ([]models.AdvertisingPlan, error) {
	return s.planRepo.ListAll(ctx)
}

func (s *adminAdsService) GetPlan(ctx context.Context, id int64) (*models.AdvertisingPlan, error) {
	return s.planRepo.GetByID(ctx, id)
}

func (s *adminAdsService) CreatePlan(ctx context.Context, actor AdminActor, input models.CreateAdvertisingPlanInput) (*models.AdvertisingPlan, error) {
	name := strings.TrimSpace(input.Name)
	if name == "" {
		return nil, fmt.Errorf("%w: plan name is required", ErrInvalidInput)
	}

	var priceInput *int64
	if input.PriceAmount != 0 {
		priceInput = &input.PriceAmount
	}
	resolvedPrice, err := resolveAndValidatePrice(priceInput, input.PriceNaira)
	if err != nil {
		return nil, err
	}
	if resolvedPrice == nil || *resolvedPrice <= 0 {
		return nil, fmt.Errorf("%w: price amount must be greater than zero", ErrInvalidInput)
	}

	if actor.PlatformRole != models.PlatformRoleSuperAdmin {
		return nil, ErrAdminInsufficientPrivilege
	}

	if input.DurationDays <= 0 {
		return nil, fmt.Errorf("%w: duration days must be greater than zero", ErrInvalidInput)
	}

	slug := strings.TrimSpace(input.Slug)
	if slug == "" {
		slug = generateSlug(name)
	}
	if slug == "" {
		return nil, fmt.Errorf("%w: valid plan slug is required", ErrInvalidInput)
	}

	currency := strings.ToUpper(strings.TrimSpace(input.Currency))
	if currency == "" {
		currency = "NGN"
	}
	if len(currency) != 3 {
		return nil, fmt.Errorf("%w: currency must be a 3-letter ISO code", ErrInvalidInput)
	}

	features := input.Features
	if features == nil {
		features = []string{}
	}

	plan := &models.AdvertisingPlan{
		Name:         name,
		Slug:         slug,
		Description:  strings.TrimSpace(input.Description),
		PriceAmount:  *resolvedPrice,
		Currency:     currency,
		DurationDays: input.DurationDays,
		Features:     features,
		IsActive:     input.IsActive,
		IsFeatured:   input.IsFeatured,
		SortOrder:    input.SortOrder,
	}

	return s.planRepo.Create(ctx, plan, actor.UserID)
}

func (s *adminAdsService) UpdatePlan(ctx context.Context, actor AdminActor, id int64, input models.UpdateAdvertisingPlanInput) (*models.AdvertisingPlan, error) {
	existing, err := s.planRepo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}

	resolvedPrice, err := resolveAndValidatePrice(input.PriceAmount, input.PriceNaira)
	if err != nil {
		return nil, err
	}

	if resolvedPrice != nil && *resolvedPrice != existing.PriceAmount {
		if actor.PlatformRole != models.PlatformRoleSuperAdmin {
			return nil, ErrAdminInsufficientPrivilege
		}
		existing.PriceAmount = *resolvedPrice
	}

	if input.Name != nil {
		trimmed := strings.TrimSpace(*input.Name)
		if trimmed == "" {
			return nil, fmt.Errorf("%w: plan name cannot be blank", ErrInvalidInput)
		}
		existing.Name = trimmed
	}
	if input.Description != nil {
		existing.Description = strings.TrimSpace(*input.Description)
	}
	if input.DurationDays != nil {
		if *input.DurationDays <= 0 {
			return nil, fmt.Errorf("%w: duration days must be greater than zero", ErrInvalidInput)
		}
		existing.DurationDays = *input.DurationDays
	}
	if input.Features != nil {
		existing.Features = *input.Features
	}
	if input.IsActive != nil {
		existing.IsActive = *input.IsActive
	}
	if input.IsFeatured != nil {
		existing.IsFeatured = *input.IsFeatured
	}
	if input.SortOrder != nil {
		existing.SortOrder = *input.SortOrder
	}

	return s.planRepo.Update(ctx, existing, actor.UserID)
}

func (s *adminAdsService) SetPlanActive(ctx context.Context, actorUserID int, id int64, isActive bool) (*models.AdvertisingPlan, error) {
	return s.planRepo.SetActive(ctx, id, isActive, actorUserID)
}

func (s *adminAdsService) DeletePlan(ctx context.Context, actorUserID int, id int64) error {
	return s.planRepo.Delete(ctx, id, actorUserID)
}

func (s *adminAdsService) ListCampaigns(ctx context.Context, status string, search string, limit, offset int) ([]models.AdminCampaignSummary, int, error) {
	return s.adminAdsRepo.ListCampaigns(ctx, status, search, limit, offset)
}

func (s *adminAdsService) ApproveCampaign(ctx context.Context, actorUserID int, id int64) (*models.AdCampaign, error) {
	return s.adminAdsRepo.ApproveCampaign(ctx, id, actorUserID)
}

func (s *adminAdsService) RejectCampaign(ctx context.Context, actorUserID int, id int64, reason string) (*models.AdCampaign, error) {
	trimmed := strings.TrimSpace(reason)
	if trimmed == "" {
		return nil, fmt.Errorf("%w: rejection reason is required", ErrInvalidInput)
	}
	return s.adminAdsRepo.RejectCampaign(ctx, id, trimmed, actorUserID)
}

func (s *adminAdsService) PauseCampaign(ctx context.Context, actorUserID int, id int64) (*models.AdCampaign, error) {
	return s.adminAdsRepo.PauseCampaign(ctx, id, actorUserID)
}

func (s *adminAdsService) ListCreatives(ctx context.Context, moderationStatus string, limit, offset int) ([]models.AdminCreativeSummary, int, error) {
	return s.adminAdsRepo.ListCreatives(ctx, moderationStatus, limit, offset)
}

func (s *adminAdsService) ApproveCreative(ctx context.Context, actorUserID int, id int64) (*models.AdCreative, error) {
	return s.adminAdsRepo.ApproveCreative(ctx, id, actorUserID)
}

func (s *adminAdsService) RejectCreative(ctx context.Context, actorUserID int, id int64, reason string) (*models.AdCreative, error) {
	trimmed := strings.TrimSpace(reason)
	if trimmed == "" {
		return nil, fmt.Errorf("%w: rejection reason is required", ErrInvalidInput)
	}
	return s.adminAdsRepo.RejectCreative(ctx, id, trimmed, actorUserID)
}

func (s *adminAdsService) ListPlacements(ctx context.Context) ([]models.AdPlacement, error) {
	return s.placementRepo.ListAll(ctx)
}

func (s *adminAdsService) SetPlacementActive(ctx context.Context, actorUserID int, id int64, isActive bool) (*models.AdPlacement, error) {
	return s.adminAdsRepo.SetPlacementActive(ctx, id, isActive, actorUserID)
}

func (s *adminAdsService) ListPayments(ctx context.Context, status string, limit, offset int) ([]models.AdminPaymentSummary, int, error) {
	return s.adminAdsRepo.ListPayments(ctx, status, limit, offset)
}
