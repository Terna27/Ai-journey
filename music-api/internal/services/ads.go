package services

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/mail"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"music-api/internal/models"
	"music-api/internal/repository"
)

var (
	ErrInvalidInput       = repository.ErrInvalidInput
	ErrUnauthorizedAccess = repository.ErrAdvertiserUnauthorized
	ErrPlanNotActive      = errors.New("selected advertising plan is not active")
	ErrInvalidDateRange   = repository.ErrInvalidDateRange
	ErrInvalidDestination = errors.New("invalid destination URL")
	ErrInvalidStorageKey  = errors.New("invalid storage object key")
)

type RegisterAdvertiserInput struct {
	AccountType     string `json:"account_type"`
	DisplayName     string `json:"display_name"`
	CompanyName     string `json:"company_name"`
	ContactEmail    string `json:"contact_email"`
	ContactPhone    string `json:"contact_phone"`
	WebsiteURL      string `json:"website_url"`
	TaxID           string `json:"tax_id"`
	BusinessAddress string `json:"business_address"`
}

type CreateCampaignInput struct {
	Name         string     `json:"name"`
	Objective    string     `json:"objective"`
	PlanID       *int64     `json:"plan_id,omitempty"`
	BudgetAmount int64      `json:"budget_amount"`
	Currency     string     `json:"currency"`
	StartDate    *time.Time `json:"start_date,omitempty"`
	EndDate      *time.Time `json:"end_date,omitempty"`
	PlacementIDs []int64    `json:"placement_ids"`
}

type AddCreativeInput struct {
	Name            string   `json:"name"`
	MediaType       string   `json:"media_type"`
	MIMEType        string   `json:"mime_type"`
	R2Key           string   `json:"r2_key"`
	R2Bucket        string   `json:"r2_bucket"`
	PublicURL       string   `json:"public_url"`
	FileSizeBytes   int64    `json:"file_size_bytes"`
	Width           *int     `json:"width,omitempty"`
	Height          *int     `json:"height,omitempty"`
	DurationSeconds *float64 `json:"duration_seconds,omitempty"`
	DestinationURL  string   `json:"destination_url"`
}

// AdsService defines all advertising management operations.
type AdsService interface {
	RegisterAdvertiser(ctx context.Context, userID int, input RegisterAdvertiserInput) (*models.Advertiser, error)
	GetAdvertiserForUser(ctx context.Context, userID int) (*models.Advertiser, error)

	ListPlans(ctx context.Context, includeInactive bool) ([]models.AdvertisingPlan, error)
	ListActivePlans(ctx context.Context) ([]models.AdvertisingPlan, error)
	ListPlacements(ctx context.Context, includeInactive bool) ([]models.AdPlacement, error)
	ListActivePlacements(ctx context.Context) ([]models.AdPlacement, error)

	CreateCampaign(ctx context.Context, userID int, input CreateCampaignInput) (*models.AdCampaignWithDetails, error)
	ListCampaigns(ctx context.Context, userID int) ([]models.AdCampaign, error)
	GetCampaign(ctx context.Context, userID int, campaignID int64) (*models.AdCampaignWithDetails, error)
	UpdateCampaign(ctx context.Context, userID int, campaignID int64, input models.UpdateCampaignInput) (*models.AdCampaign, error)
	DeleteCampaign(ctx context.Context, userID int, campaignID int64) (deleted bool, softDeleted bool, err error)

	AddCreative(ctx context.Context, userID int, campaignID int64, input AddCreativeInput) (*models.AdCreative, error)
	UploadCreative(ctx context.Context, userID int, campaignID int64, file io.Reader, filename string, contentType string, name string, destinationURL string) (*models.AdCreative, error)
	ListCreatives(ctx context.Context, userID int, campaignID int64) ([]models.AdCreative, error)
	DeleteCreative(ctx context.Context, userID int, campaignID int64, creativeID int64) error

	ListCampaignPayments(ctx context.Context, userID int, campaignID int64) ([]models.AdPayment, error)
	ListMyPayments(ctx context.Context, userID int) ([]models.AdPayment, error)

	SubmitCampaign(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error)
	ActivateCampaign(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error)
	GetCampaignCompatibility(ctx context.Context, userID int, campaignID int64) (*models.CampaignWorkflowStatus, error)
}

type adsService struct {
	advertiserRepo *repository.AdvertiserRepository
	planRepo       *repository.AdvertisingPlanRepository
	placementRepo  *repository.AdPlacementRepository
	campaignRepo   *repository.AdCampaignRepository
	creativeRepo   *repository.AdCreativeRepository
	paymentRepo    *repository.AdPaymentRepository
	mediaStorage   MediaStorage
}

func NewAdsService(
	advertiserRepo *repository.AdvertiserRepository,
	planRepo *repository.AdvertisingPlanRepository,
	placementRepo *repository.AdPlacementRepository,
	campaignRepo *repository.AdCampaignRepository,
	creativeRepo *repository.AdCreativeRepository,
	paymentRepo *repository.AdPaymentRepository,
) AdsService {
	return &adsService{
		advertiserRepo: advertiserRepo,
		planRepo:       planRepo,
		placementRepo:  placementRepo,
		campaignRepo:   campaignRepo,
		creativeRepo:   creativeRepo,
		paymentRepo:    paymentRepo,
	}
}

func NewAdsServiceWithStorage(
	advertiserRepo *repository.AdvertiserRepository,
	planRepo *repository.AdvertisingPlanRepository,
	placementRepo *repository.AdPlacementRepository,
	campaignRepo *repository.AdCampaignRepository,
	creativeRepo *repository.AdCreativeRepository,
	paymentRepo *repository.AdPaymentRepository,
	mediaStorage MediaStorage,
) AdsService {
	return &adsService{
		advertiserRepo: advertiserRepo,
		planRepo:       planRepo,
		placementRepo:  placementRepo,
		campaignRepo:   campaignRepo,
		creativeRepo:   creativeRepo,
		paymentRepo:    paymentRepo,
		mediaStorage:   mediaStorage,
	}
}

// ValidateDestinationURL ensures a destination URL is safe, valid, and free of SSRF risks.
func ValidateDestinationURL(rawURL string) error {
	trimmed := strings.TrimSpace(rawURL)
	if trimmed == "" {
		return fmt.Errorf("%w: destination URL cannot be empty", ErrInvalidDestination)
	}
	if len(trimmed) > 2048 {
		return fmt.Errorf("%w: destination URL exceeds maximum length of 2048 characters", ErrInvalidDestination)
	}
	parsed, err := url.ParseRequestURI(trimmed)
	if err != nil {
		return fmt.Errorf("%w: invalid URL format: %v", ErrInvalidDestination, err)
	}
	if parsed.Scheme != "http" && parsed.Scheme != "https" {
		return fmt.Errorf("%w: destination URL must use http or https scheme", ErrInvalidDestination)
	}
	if parsed.Host == "" {
		return fmt.Errorf("%w: destination URL must contain a valid domain or host", ErrInvalidDestination)
	}
	if parsed.User != nil {
		return fmt.Errorf("%w: destination URL must not contain embedded user credentials", ErrInvalidDestination)
	}

	hostname := strings.ToLower(parsed.Hostname())
	if hostname == "localhost" || strings.HasSuffix(hostname, ".localhost") || strings.HasSuffix(hostname, ".local") || strings.HasSuffix(hostname, ".internal") {
		return fmt.Errorf("%w: loopback or internal hostnames are prohibited", ErrInvalidDestination)
	}

	// Reject private, loopback, and link-local IP addresses
	if ip := net.ParseIP(hostname); ip != nil {
		if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsUnspecified() {
			return fmt.Errorf("%w: private, local, or loopback IP addresses are prohibited", ErrInvalidDestination)
		}
	}

	return nil
}

// isTrustedMediaHost checks if the media hostname belongs to an authorized Salemx storage or CDN domain.
func isTrustedMediaHost(hostname string, extraHosts ...string) bool {
	hostname = strings.ToLower(strings.TrimSpace(hostname))
	if hostname == "" {
		return false
	}

	// 1. Extra hosts passed explicitly from service configuration
	for _, eh := range extraHosts {
		eh = strings.ToLower(strings.TrimSpace(eh))
		if eh != "" && hostname == eh {
			return true
		}
	}

	// 2. Explicitly authorized Salemx media delivery hostnames
	authorizedHosts := []string{
		"media.salemx.com.ng",
		"media.salemx.com",
		"cdn.salemx.com",
	}
	for _, h := range authorizedHosts {
		if hostname == h {
			return true
		}
	}

	// 3. Canonical configured R2 public URL hostname from environment
	if configuredURL := strings.TrimSpace(os.Getenv("R2_PUBLIC_URL")); configuredURL != "" {
		if parsedCfg, err := url.Parse(configuredURL); err == nil && parsedCfg.Hostname() != "" {
			if strings.EqualFold(hostname, parsedCfg.Hostname()) {
				return true
			}
		}
	}

	// 4. Authorized Cloudflare R2 direct storage domains (requires valid subdomain)
	authorizedR2Suffixes := []string{
		".r2.cloudflarestorage.com",
		".r2.dev",
	}
	for _, suffix := range authorizedR2Suffixes {
		if strings.HasSuffix(hostname, suffix) {
			prefix := strings.TrimSuffix(hostname, suffix)
			if prefix != "" && !strings.Contains(prefix, " ") && !strings.Contains(prefix, "/") {
				return true
			}
		}
	}

	return false
}

func validateCreativeMediaOriginWithExtra(mediaURL string, extraHosts ...string) error {
	trimmed := strings.TrimSpace(mediaURL)
	if trimmed == "" {
		return fmt.Errorf("%w: creative media URL cannot be empty", ErrInvalidInput)
	}

	parsed, err := url.ParseRequestURI(trimmed)
	if err != nil {
		return fmt.Errorf("%w: invalid media URL format: %v", ErrInvalidInput, err)
	}

	// 1. Enforce HTTPS scheme
	if parsed.Scheme != "https" {
		return fmt.Errorf("%w: creative media URL must use https scheme", ErrInvalidInput)
	}

	// 2. Prohibit userinfo (prevents userinfo bypass tricks like https://media.salemx.com.ng@evil.example)
	if parsed.User != nil {
		return fmt.Errorf("%w: userinfo in creative media URL is prohibited", ErrInvalidInput)
	}

	// 3. Port validation (only standard HTTPS port 443 or default/empty is allowed)
	if port := parsed.Port(); port != "" && port != "443" {
		return fmt.Errorf("%w: non-standard port %q is prohibited for media delivery", ErrInvalidInput, port)
	}

	// 4. Hostname validation
	hostname := strings.ToLower(parsed.Hostname())
	if hostname == "" {
		return fmt.Errorf("%w: creative media URL must specify a valid hostname", ErrInvalidInput)
	}

	if !isTrustedMediaHost(hostname, extraHosts...) {
		return fmt.Errorf("%w: media host %q is not an authorized CDN or storage origin", repository.ErrUntrustedMediaOrigin, hostname)
	}

	return nil
}

// ValidateCreativeMediaOrigin ensures creative media URLs originate from trusted HTTPS endpoints.
func ValidateCreativeMediaOrigin(mediaURL string) error {
	return validateCreativeMediaOriginWithExtra(mediaURL)
}

// ValidateCreativeMediaURL ensures creative media URLs originate from trusted HTTPS endpoints.
func ValidateCreativeMediaURL(mediaURL string) error {
	return ValidateCreativeMediaOrigin(mediaURL)
}

func (s *adsService) validateCreativeMediaURL(mediaURL string) error {
	var extraHost string
	if s != nil && s.mediaStorage != nil {
		probeURL := s.mediaStorage.PublicURL("probe")
		if parsed, err := url.Parse(probeURL); err == nil && parsed.Hostname() != "" {
			extraHost = parsed.Hostname()
		}
	}
	if extraHost != "" {
		return validateCreativeMediaOriginWithExtra(mediaURL, extraHost)
	}
	return ValidateCreativeMediaOrigin(mediaURL)
}

// ValidateR2StorageKey ensures the key strictly belongs to the authorized advertiser folder.
func ValidateR2StorageKey(key string, advertiserID int64, campaignID int64) error {
	trimmed := strings.TrimSpace(key)
	if trimmed == "" {
		return fmt.Errorf("%w: storage object key cannot be empty", ErrInvalidStorageKey)
	}
	if strings.Contains(trimmed, "..") || strings.HasPrefix(trimmed, "/") || strings.HasPrefix(trimmed, "\\") {
		return fmt.Errorf("%w: illegal characters or path traversal in object key", ErrInvalidStorageKey)
	}

	// Key must reside under ads/{advertiser_id}/...
	expectedPrefix := fmt.Sprintf("ads/%d/", advertiserID)
	if !strings.HasPrefix(trimmed, expectedPrefix) {
		return fmt.Errorf("%w: storage key must reside under the authorized namespace 'ads/%d/'", ErrInvalidStorageKey, advertiserID)
	}
	return nil
}

// checkAdvertiserWritePermission validates that the user is an owner or admin of the advertiser account.
func (s *adsService) checkAdvertiserWritePermission(ctx context.Context, advertiserID int64, userID int) error {
	auth, role, err := s.advertiserRepo.IsAuthorized(ctx, advertiserID, userID)
	if err != nil {
		return err
	}
	if !auth {
		return ErrUnauthorizedAccess
	}
	if !models.CanRoleManageCampaigns(role) {
		return repository.ErrAdvertiserReadOnly
	}
	return nil
}

func (s *adsService) RegisterAdvertiser(ctx context.Context, userID int, input RegisterAdvertiserInput) (*models.Advertiser, error) {
	if userID <= 0 {
		return nil, ErrUnauthorizedAccess
	}

	displayName := strings.TrimSpace(input.DisplayName)
	if displayName == "" {
		return nil, fmt.Errorf("%w: display name is required", ErrInvalidInput)
	}
	if len(displayName) > 100 {
		return nil, fmt.Errorf("%w: display name cannot exceed 100 characters", ErrInvalidInput)
	}

	email := strings.TrimSpace(input.ContactEmail)
	if email == "" {
		return nil, fmt.Errorf("%w: contact email is required", ErrInvalidInput)
	}
	if _, err := mail.ParseAddress(email); err != nil {
		return nil, fmt.Errorf("%w: invalid contact email format", ErrInvalidInput)
	}

	accountType := strings.TrimSpace(input.AccountType)
	if accountType == "" {
		accountType = models.AccountTypeIndividual
	}
	if !models.IsValidAccountType(accountType) {
		return nil, fmt.Errorf("%w: invalid account type: %s", ErrInvalidInput, accountType)
	}

	websiteURL := strings.TrimSpace(input.WebsiteURL)
	if websiteURL != "" {
		if err := ValidateDestinationURL(websiteURL); err != nil {
			return nil, fmt.Errorf("%w: invalid website URL", ErrInvalidInput)
		}
	}

	adv := &models.Advertiser{
		UserID:             int64(userID),
		AccountType:        accountType,
		DisplayName:        displayName,
		CompanyName:        strings.TrimSpace(input.CompanyName),
		ContactEmail:       email,
		ContactPhone:       strings.TrimSpace(input.ContactPhone),
		WebsiteURL:         websiteURL,
		TaxID:              strings.TrimSpace(input.TaxID),
		BusinessAddress:    strings.TrimSpace(input.BusinessAddress),
		VerificationStatus: models.AdvertiserVerificationUnverified,
		Status:             models.AdvertiserStatusActive,
	}

	return s.advertiserRepo.Create(ctx, adv)
}

func (s *adsService) GetAdvertiserForUser(ctx context.Context, userID int) (*models.Advertiser, error) {
	if userID <= 0 {
		return nil, ErrUnauthorizedAccess
	}
	return s.advertiserRepo.GetByUserID(ctx, userID)
}

func (s *adsService) ListPlans(ctx context.Context, includeInactive bool) ([]models.AdvertisingPlan, error) {
	if includeInactive {
		return s.planRepo.ListAll(ctx)
	}
	return s.planRepo.ListActive(ctx)
}

func (s *adsService) ListActivePlans(ctx context.Context) ([]models.AdvertisingPlan, error) {
	return s.planRepo.ListActive(ctx)
}

func (s *adsService) ListPlacements(ctx context.Context, includeInactive bool) ([]models.AdPlacement, error) {
	if includeInactive {
		return s.placementRepo.ListAll(ctx)
	}
	return s.placementRepo.ListActive(ctx)
}

func (s *adsService) ListActivePlacements(ctx context.Context) ([]models.AdPlacement, error) {
	return s.placementRepo.ListActive(ctx)
}

func (s *adsService) CreateCampaign(ctx context.Context, userID int, input CreateCampaignInput) (*models.AdCampaignWithDetails, error) {
	adv, err := s.advertiserRepo.GetByUserID(ctx, userID)
	if err != nil {
		return nil, err
	}

	if err := s.checkAdvertiserWritePermission(ctx, adv.ID, userID); err != nil {
		return nil, err
	}

	name := strings.TrimSpace(input.Name)
	if name == "" {
		return nil, fmt.Errorf("%w: campaign name is required", ErrInvalidInput)
	}
	if len(name) > 200 {
		return nil, fmt.Errorf("%w: campaign name cannot exceed 200 characters", ErrInvalidInput)
	}

	objective := strings.TrimSpace(input.Objective)
	if !models.IsValidCampaignObjective(objective) {
		return nil, fmt.Errorf("%w: invalid campaign objective", ErrInvalidInput)
	}

	now := time.Now().UTC()
	if input.StartDate != nil && input.EndDate != nil {
		if !input.EndDate.After(*input.StartDate) {
			return nil, ErrInvalidDateRange
		}
	}
	if input.EndDate != nil && !input.EndDate.After(now) {
		return nil, fmt.Errorf("%w: campaign end date cannot be in the past", ErrInvalidDateRange)
	}

	var planSnapshot *models.PlanSnapshot
	budgetAmount := input.BudgetAmount
	currency := strings.ToUpper(strings.TrimSpace(input.Currency))
	if currency == "" {
		currency = "NGN"
	}

	if input.PlanID != nil && *input.PlanID > 0 {
		plan, err := s.planRepo.GetByID(ctx, *input.PlanID)
		if err != nil {
			return nil, err
		}
		if !plan.IsActive {
			return nil, ErrPlanNotActive
		}

		planSnapshot = models.SnapshotFromPlan(plan)
		budgetAmount = plan.PriceAmount
		currency = plan.Currency
	}

	if budgetAmount <= 0 {
		return nil, fmt.Errorf("%w: budget amount must be greater than zero", ErrInvalidInput)
	}

	// Validate placements
	if len(input.PlacementIDs) > 0 {
		placements, err := s.placementRepo.GetByIDs(ctx, input.PlacementIDs)
		if err != nil {
			return nil, err
		}
		if len(placements) != len(input.PlacementIDs) {
			return nil, fmt.Errorf("%w: one or more selected placements do not exist", ErrInvalidInput)
		}
		for _, p := range placements {
			if !p.IsActive {
				return nil, fmt.Errorf("%w: placement %s is not currently active", ErrInvalidInput, p.Name)
			}
		}
	}

	campaign := &models.AdCampaign{
		AdvertiserID: adv.ID,
		PlanID:       input.PlanID,
		Name:         name,
		Objective:    objective,
		BudgetAmount: budgetAmount,
		Currency:     currency,
		StartDate:    input.StartDate,
		EndDate:      input.EndDate,
		Status:       models.CampaignStatusDraft,
		PlanSnapshot: planSnapshot,
	}

	created, err := s.campaignRepo.CreateForUser(ctx, campaign, input.PlacementIDs, userID)
	if err != nil {
		return nil, err
	}

	return s.campaignRepo.GetByID(ctx, created.ID)
}

func (s *adsService) ListCampaigns(ctx context.Context, userID int) ([]models.AdCampaign, error) {
	adv, err := s.advertiserRepo.GetByUserID(ctx, userID)
	if err != nil {
		return nil, err
	}
	return s.campaignRepo.ListByAdvertiserID(ctx, adv.ID)
}

func (s *adsService) GetCampaign(ctx context.Context, userID int, campaignID int64) (*models.AdCampaignWithDetails, error) {
	details, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return nil, err
	}

	auth, _, err := s.advertiserRepo.IsAuthorized(ctx, details.AdvertiserID, userID)
	if err != nil {
		return nil, err
	}
	if !auth {
		return nil, ErrUnauthorizedAccess
	}

	return details, nil
}

func (s *adsService) UpdateCampaign(ctx context.Context, userID int, campaignID int64, input models.UpdateCampaignInput) (*models.AdCampaign, error) {
	details, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return nil, err
	}

	if err := s.checkAdvertiserWritePermission(ctx, details.AdvertiserID, userID); err != nil {
		return nil, err
	}

	// Reject privileged status transitions (self-approval or direct rejection by advertiser)
	if input.Status != nil && (*input.Status == models.CampaignStatusApproved || *input.Status == models.CampaignStatusRejected) {
		return nil, repository.ErrPrivilegedTransition
	}

	if input.BudgetAmount != nil && *input.BudgetAmount <= 0 {
		return nil, fmt.Errorf("%w: budget amount must be greater than zero", ErrInvalidInput)
	}

	// Validate date range updates
	if input.StartDate != nil && input.EndDate != nil {
		if !input.EndDate.After(*input.StartDate) {
			return nil, ErrInvalidDateRange
		}
	} else if input.StartDate != nil && details.EndDate != nil {
		if !details.EndDate.After(*input.StartDate) {
			return nil, ErrInvalidDateRange
		}
	} else if input.EndDate != nil && details.StartDate != nil {
		if !input.EndDate.After(*details.StartDate) {
			return nil, ErrInvalidDateRange
		}
	}

	if input.Objective != nil && !models.IsValidCampaignObjective(*input.Objective) {
		return nil, fmt.Errorf("%w: invalid campaign objective", ErrInvalidInput)
	}

	// Enforce deliverability prerequisites before campaign activation
	if input.Status != nil && *input.Status == models.CampaignStatusActive {
		totalPaid, err := s.paymentRepo.GetTotalVerifiedPaidForCampaign(ctx, campaignID, currentAdPaymentDomain())
		if err != nil {
			return nil, err
		}
		approvedCreatives, err := s.creativeRepo.CountApprovedForCampaign(ctx, campaignID)
		if err != nil {
			return nil, err
		}
		activePlacements, err := s.placementRepo.CountActiveForCampaign(ctx, campaignID)
		if err != nil {
			return nil, err
		}

		deliverability := details.CheckDeliverability(totalPaid, approvedCreatives, activePlacements, time.Now().UTC())
		if !deliverability.IsDeliverable {
			return nil, fmt.Errorf("%w: %s", repository.ErrCampaignNotDeliverable, strings.Join(deliverability.Reasons, "; "))
		}
	}

	if len(input.PlacementIDs) > 0 {
		placements, err := s.placementRepo.GetByIDs(ctx, input.PlacementIDs)
		if err != nil {
			return nil, err
		}
		if len(placements) != len(input.PlacementIDs) {
			return nil, fmt.Errorf("%w: one or more selected placements do not exist", ErrInvalidInput)
		}
		for _, p := range placements {
			if !p.IsActive {
				return nil, fmt.Errorf("%w: placement %s is inactive", ErrInvalidInput, p.Name)
			}
		}
	}

	return s.campaignRepo.UpdatePermitted(ctx, campaignID, details.AdvertiserID, input)
}

func (s *adsService) DeleteCampaign(ctx context.Context, userID int, campaignID int64) (deleted bool, softDeleted bool, err error) {
	details, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return false, false, err
	}

	if err := s.checkAdvertiserWritePermission(ctx, details.AdvertiserID, userID); err != nil {
		return false, false, err
	}

	return s.campaignRepo.DeleteDraftOrSoftDelete(ctx, campaignID, details.AdvertiserID)
}

func (s *adsService) AddCreative(ctx context.Context, userID int, campaignID int64, input AddCreativeInput) (*models.AdCreative, error) {
	details, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return nil, err
	}

	if err := s.checkAdvertiserWritePermission(ctx, details.AdvertiserID, userID); err != nil {
		return nil, err
	}

	name := strings.TrimSpace(input.Name)
	if name == "" {
		return nil, fmt.Errorf("%w: creative name is required", ErrInvalidInput)
	}

	mediaType := strings.TrimSpace(input.MediaType)
	if !models.IsValidCreativeMediaType(mediaType) {
		return nil, fmt.Errorf("%w: invalid media type: %s", ErrInvalidInput, mediaType)
	}

	if err := ValidateDestinationURL(input.DestinationURL); err != nil {
		return nil, err
	}

	if err := s.validateCreativeMediaURL(input.PublicURL); err != nil {
		return nil, err
	}

	if err := ValidateR2StorageKey(input.R2Key, details.AdvertiserID, campaignID); err != nil {
		return nil, err
	}

	bucket := strings.TrimSpace(input.R2Bucket)
	if bucket == "" {
		return nil, fmt.Errorf("%w: storage bucket is required", ErrInvalidInput)
	}

	creative := &models.AdCreative{
		CampaignID:       campaignID,
		Name:             name,
		MediaType:        mediaType,
		MIMEType:         strings.TrimSpace(input.MIMEType),
		R2Key:            strings.TrimSpace(input.R2Key),
		R2Bucket:         bucket,
		PublicURL:        strings.TrimSpace(input.PublicURL),
		FileSizeBytes:    input.FileSizeBytes,
		Width:            input.Width,
		Height:           input.Height,
		DurationSeconds:  input.DurationSeconds,
		DestinationURL:   strings.TrimSpace(input.DestinationURL),
		ModerationStatus: models.ModerationPending,
	}

	return s.creativeRepo.Create(ctx, creative)
}

func (s *adsService) ListCreatives(ctx context.Context, userID int, campaignID int64) ([]models.AdCreative, error) {
	details, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return nil, err
	}

	auth, _, err := s.advertiserRepo.IsAuthorized(ctx, details.AdvertiserID, userID)
	if err != nil {
		return nil, err
	}
	if !auth {
		return nil, ErrUnauthorizedAccess
	}

	return s.creativeRepo.ListByCampaignID(ctx, campaignID)
}

func (s *adsService) DeleteCreative(ctx context.Context, userID int, campaignID int64, creativeID int64) error {
	details, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return err
	}

	if err := s.checkAdvertiserWritePermission(ctx, details.AdvertiserID, userID); err != nil {
		return err
	}

	// Clean up asset in R2 if storage is available
	creative, err := s.creativeRepo.GetByID(ctx, creativeID)
	if err == nil && s.mediaStorage != nil && creative.R2Key != "" {
		_ = s.mediaStorage.DeleteAsset(ctx, creative.R2Key, creative.MediaType)
	}

	return s.creativeRepo.Delete(ctx, creativeID, campaignID)
}

func (s *adsService) ListCampaignPayments(ctx context.Context, userID int, campaignID int64) ([]models.AdPayment, error) {
	details, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return nil, err
	}

	auth, _, err := s.advertiserRepo.IsAuthorized(ctx, details.AdvertiserID, userID)
	if err != nil {
		return nil, err
	}
	if !auth {
		return nil, ErrUnauthorizedAccess
	}

	return s.paymentRepo.ListByCampaignID(ctx, campaignID)
}

type countingReader struct {
	r io.Reader
	n int64
}

func (c *countingReader) Read(p []byte) (int, error) {
	n, err := c.r.Read(p)
	c.n += int64(n)
	return n, err
}

func isMP3ContentType(ct string) bool {
	switch ct {
	case "audio/mpeg", "audio/mp3", "audio/x-mpeg", "audio/x-mp3", "audio/mpeg3", "audio/x-mpeg-3":
		return true
	default:
		return false
	}
}

func prepareCreativeMediaUpload(
	file io.Reader,
	filename string,
	contentType string,
) (mediaType string, normalizedMIME string, normalizedFilename string, reader io.Reader, err error) {
	ext := strings.ToLower(strings.TrimSpace(filepath.Ext(filename)))
	cleanCT := strings.ToLower(strings.TrimSpace(strings.Split(contentType, ";")[0]))

	switch {
	case ext == ".mp3" || isMP3ContentType(cleanCT):
		if ext != "" && ext != ".mp3" {
			return "", "", "", nil, fmt.Errorf("%w: audio creatives must use the .mp3 extension", ErrInvalidInput)
		}
		if cleanCT != "" && cleanCT != "application/octet-stream" && !isMP3ContentType(cleanCT) {
			return "", "", "", nil, fmt.Errorf("%w: audio creative content type %q is not a supported MP3 type", ErrInvalidInput, cleanCT)
		}

		header := make([]byte, 512)
		n, readErr := io.ReadFull(file, header)
		if readErr != nil && readErr != io.EOF && readErr != io.ErrUnexpectedEOF {
			return "", "", "", nil, fmt.Errorf("failed to read audio file header: %w", readErr)
		}
		header = header[:n]
		if len(header) == 0 {
			return "", "", "", nil, fmt.Errorf("%w: audio file is empty", ErrInvalidInput)
		}

		detected := http.DetectContentType(header)
		if detected != "audio/mpeg" && !hasID3Signature(header) && !hasMPEGFrameSync(header) {
			return "", "", "", nil, fmt.Errorf("%w: audio content does not match a valid MP3 file", ErrInvalidInput)
		}

		outName := strings.TrimSpace(filename)
		if outName == "" {
			outName = "voice-ad.mp3"
		} else if ext == "" {
			outName += ".mp3"
		}

		return models.MediaTypeAudio, "audio/mpeg", outName, io.MultiReader(bytes.NewReader(header), file), nil

	case strings.HasPrefix(cleanCT, "audio/") || ext == ".wav" || ext == ".ogg" || ext == ".m4a" || ext == ".aac" || ext == ".flac":
		return "", "", "", nil, fmt.Errorf("%w: audio creatives must be MP3 (.mp3) files", ErrInvalidInput)

	case strings.HasPrefix(cleanCT, "image/"):
		return models.MediaTypeImage, cleanCT, filename, file, nil

	case strings.HasPrefix(cleanCT, "video/"):
		return models.MediaTypeVideo, cleanCT, filename, file, nil

	default:
		if ext == ".jpg" || ext == ".jpeg" || ext == ".png" || ext == ".webp" {
			return models.MediaTypeImage, "image/" + strings.TrimPrefix(ext, "."), filename, file, nil
		}
		if ext == ".mp4" || ext == ".webm" || ext == ".mov" {
			return models.MediaTypeVideo, "video/mp4", filename, file, nil
		}
		return "", "", "", nil, fmt.Errorf("%w: creative must be an image (jpg, png, webp), video (mp4, webm), or MP3 audio (.mp3)", ErrInvalidInput)
	}
}

func (s *adsService) UploadCreative(ctx context.Context, userID int, campaignID int64, file io.Reader, filename string, contentType string, name string, destinationURL string) (*models.AdCreative, error) {
	if file == nil {
		return nil, errors.New("file is required")
	}
	name = strings.TrimSpace(name)
	if name == "" {
		return nil, fmt.Errorf("%w: creative name is required", ErrInvalidInput)
	}
	if err := ValidateDestinationURL(destinationURL); err != nil {
		return nil, err
	}

	campaign, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return nil, err
	}
	if err := s.checkAdvertiserWritePermission(ctx, campaign.AdvertiserID, userID); err != nil {
		return nil, err
	}

	mediaType, cleanCT, uploadFilename, preparedReader, err := prepareCreativeMediaUpload(file, filename, contentType)
	if err != nil {
		return nil, err
	}
	counted := &countingReader{r: preparedReader}

	folder := fmt.Sprintf("ads/%d/%d", campaign.AdvertiserID, campaignID)
	var publicURL, r2Key, r2Bucket string
	var sizeBytes int64

	if s.mediaStorage != nil {
		var uploadRes MediaUploadResult
		switch mediaType {
		case models.MediaTypeVideo:
			uploadRes, err = s.mediaStorage.UploadVideo(ctx, counted, uploadFilename, folder)
		case models.MediaTypeAudio:
			uploadRes, err = s.mediaStorage.UploadAudio(ctx, counted, uploadFilename, folder)
		default:
			uploadRes, err = s.mediaStorage.UploadImage(ctx, counted, uploadFilename, folder)
		}
		if err != nil {
			return nil, fmt.Errorf("storage upload failed: %w", err)
		}
		publicURL = uploadRes.URL
		r2Key = uploadRes.Key
		if r2Key == "" {
			r2Key = uploadRes.PublicID
		}
		r2Bucket = "salemx-r2"
		if s.mediaStorage.BucketName() != "" {
			r2Bucket = s.mediaStorage.BucketName()
		}
		sizeBytes = uploadRes.SizeBytes
		if sizeBytes <= 0 {
			sizeBytes = counted.n
		}
	} else {
		tokenBytes := make([]byte, 8)
		_, _ = rand.Read(tokenBytes)
		randToken := hex.EncodeToString(tokenBytes)
		cleanBase := sanitizeFilenamePart(strings.TrimSuffix(filepath.Base(uploadFilename), filepath.Ext(uploadFilename)))
		ext := filepath.Ext(uploadFilename)
		r2Key = fmt.Sprintf("%s/%s-%s%s", folder, randToken, cleanBase, ext)
		r2Bucket = "salemx-r2"
		publicURL = fmt.Sprintf("https://pub-salemx.r2.dev/%s", r2Key)
		if _, err := io.Copy(io.Discard, counted); err == nil && counted.n > 0 {
			sizeBytes = counted.n
		} else {
			sizeBytes = 1024
		}
	}

	if err := ValidateR2StorageKey(r2Key, campaign.AdvertiserID, campaignID); err != nil {
		return nil, err
	}
	if err := s.validateCreativeMediaURL(publicURL); err != nil {
		return nil, err
	}

	creative := &models.AdCreative{
		CampaignID:       campaignID,
		Name:             name,
		MediaType:        mediaType,
		MIMEType:         cleanCT,
		R2Key:            r2Key,
		R2Bucket:         r2Bucket,
		PublicURL:        publicURL,
		FileSizeBytes:    sizeBytes,
		DestinationURL:   destinationURL,
		ModerationStatus: models.ModerationPending,
	}

	return s.creativeRepo.Create(ctx, creative)
}

func (s *adsService) ListMyPayments(ctx context.Context, userID int) ([]models.AdPayment, error) {
	adv, err := s.advertiserRepo.GetByUserID(ctx, userID)
	if err != nil {
		return nil, err
	}
	return s.paymentRepo.ListByAdvertiserID(ctx, adv.ID)
}

func (s *adsService) SubmitCampaign(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
	details, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return nil, err
	}
	if err := s.checkAdvertiserWritePermission(ctx, details.AdvertiserID, userID); err != nil {
		return nil, err
	}
	if details.Status != models.CampaignStatusDraft {
		return nil, fmt.Errorf("%w: only draft campaigns can be submitted for review", repository.ErrInvalidStatusTransition)
	}
	if len(details.Placements) == 0 {
		return nil, fmt.Errorf("%w: campaign requires at least one placement configured before submission", ErrInvalidInput)
	}
	if len(details.Creatives) == 0 {
		return nil, fmt.Errorf("%w: campaign requires at least one creative uploaded before submission", ErrInvalidInput)
	}

	target := models.CampaignStatusPendingReview
	return s.campaignRepo.UpdatePermitted(ctx, campaignID, details.AdvertiserID, models.UpdateCampaignInput{
		Status: &target,
	})
}

func (s *adsService) ActivateCampaign(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
	details, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return nil, err
	}
	if err := s.checkAdvertiserWritePermission(ctx, details.AdvertiserID, userID); err != nil {
		return nil, err
	}

	// Stale / repeated click handling: if already active, return cleanly
	if details.Status == models.CampaignStatusActive {
		return &details.AdCampaign, nil
	}

	// Disallow draft or rejected campaigns to activate directly
	switch details.Status {
	case models.CampaignStatusDraft:
		return nil, fmt.Errorf("%w: campaign is in draft status and must be submitted for review and approved before activation", repository.ErrInvalidStatusTransition)
	case models.CampaignStatusPendingReview:
		return nil, fmt.Errorf("%w: campaign is pending review and must be approved by an administrator before activation", repository.ErrInvalidStatusTransition)
	case models.CampaignStatusRejected:
		return nil, fmt.Errorf("%w: campaign was rejected and cannot be activated directly; please revise and resubmit for review", repository.ErrInvalidStatusTransition)
	case models.CampaignStatusApproved, models.CampaignStatusPaused:
		// Eligible for activation
	default:
		return nil, fmt.Errorf("%w: cannot activate campaign with status '%s'", repository.ErrInvalidStatusTransition, details.Status)
	}

	// Account eligibility: advertiser must not be suspended and must be active
	adv, err := s.advertiserRepo.GetByID(ctx, details.AdvertiserID)
	if err != nil {
		return nil, err
	}
	if adv.Status == models.AdvertiserStatusSuspended {
		return nil, fmt.Errorf("%w: advertiser account is suspended", repository.ErrAdvertiserUnauthorized)
	}
	if adv.Status != models.AdvertiserStatusActive {
		return nil, fmt.Errorf("%w: advertiser account is not active (status: %s)", repository.ErrAdvertiserUnauthorized, adv.Status)
	}

	// Schedule check
	now := time.Now().UTC()
	if details.EndDate != nil && !details.EndDate.After(now) {
		return nil, repository.ErrCampaignExpired
	}

	// Funding check (super-admin payment exemption preserves 0 funding requirement)
	totalPaid, err := s.paymentRepo.GetTotalVerifiedPaidForCampaign(ctx, campaignID, currentAdPaymentDomain())
	if err != nil {
		return nil, err
	}
	if !details.PaymentExempt && totalPaid < details.RequiredFunding() {
		return nil, fmt.Errorf("%w: verified payments total %d %s, required budget is %d %s",
			repository.ErrCampaignUnfunded, totalPaid, details.Currency, details.RequiredFunding(), details.Currency)
	}

	// Creative approval check
	approvedCreatives, err := s.creativeRepo.CountApprovedForCampaign(ctx, campaignID)
	if err != nil {
		return nil, err
	}
	if approvedCreatives <= 0 {
		return nil, repository.ErrCampaignNoApprovedCreatives
	}

	// Placement configuration check
	activePlacements, err := s.placementRepo.CountActiveForCampaign(ctx, campaignID)
	if err != nil {
		return nil, err
	}
	if activePlacements <= 0 {
		return nil, repository.ErrCampaignNoActivePlacements
	}

	// Placement / creative format compatibility check
	// Verify that at least one active placement matches the format of an approved creative
	hasCompatiblePlacement := false
	for _, p := range details.Placements {
		if !p.IsActive {
			continue
		}
		for _, cr := range details.Creatives {
			if cr.ModerationStatus != models.ModerationApproved {
				continue
			}
			for _, sf := range p.SupportedFormats {
				if strings.EqualFold(sf, cr.MediaType) {
					hasCompatiblePlacement = true
					break
				}
			}
			if hasCompatiblePlacement {
				break
			}
		}
		if hasCompatiblePlacement {
			break
		}
	}
	if !hasCompatiblePlacement {
		return nil, fmt.Errorf("%w: no active placement matches the format of approved creatives", repository.ErrCampaignNoApprovedCreatives)
	}

	return s.campaignRepo.Activate(ctx, campaignID, details.AdvertiserID, userID)
}

func (s *adsService) GetCampaignCompatibility(ctx context.Context, userID int, campaignID int64) (*models.CampaignWorkflowStatus, error) {
	details, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return nil, err
	}
	auth, _, err := s.advertiserRepo.IsAuthorized(ctx, details.AdvertiserID, userID)
	if err != nil {
		return nil, err
	}
	if !auth {
		return nil, ErrUnauthorizedAccess
	}

	totalPaid, _ := s.paymentRepo.GetTotalVerifiedPaidForCampaign(ctx, campaignID, currentAdPaymentDomain())
	approvedCreativesCount, _ := s.creativeRepo.CountApprovedForCampaign(ctx, campaignID)
	activePlacementsCount, _ := s.placementRepo.CountActiveForCampaign(ctx, campaignID)
	deliverability := details.CheckDeliverability(totalPaid, approvedCreativesCount, activePlacementsCount, time.Now().UTC())

	var reports []models.PlacementCompatibilityReport
	for _, p := range details.Placements {
		report := models.PlacementCompatibilityReport{
			PlacementID:      p.ID,
			PlacementName:    p.Name,
			Identifier:       p.Identifier,
			SupportedFormats: p.SupportedFormats,
			IsActive:         p.IsActive,
		}

		var matchingIDs []int64
		availableFormatsMap := make(map[string]bool)
		for _, cr := range details.Creatives {
			availableFormatsMap[cr.MediaType] = true
			isFormatSupported := false
			for _, sf := range p.SupportedFormats {
				if strings.EqualFold(sf, cr.MediaType) {
					isFormatSupported = true
					break
				}
			}
			if isFormatSupported && cr.ModerationStatus == models.ModerationApproved {
				matchingIDs = append(matchingIDs, cr.ID)
			}
		}

		var availableFormats []string
		for f := range availableFormatsMap {
			availableFormats = append(availableFormats, f)
		}
		report.AvailableFormats = availableFormats
		report.MatchingCreativeIDs = matchingIDs
		report.HasCreative = len(matchingIDs) > 0
		report.HasApprovedCreative = len(matchingIDs) > 0
		report.IsCompatible = len(matchingIDs) > 0

		if !report.HasCreative {
			if len(details.Creatives) == 0 {
				report.MissingReason = "No creative assets uploaded"
			} else {
				report.MissingReason = fmt.Sprintf("Requires format in [%s], but current creatives are [%s] or pending moderation approval", strings.Join(p.SupportedFormats, ", "), strings.Join(availableFormats, ", "))
			}
		}

		reports = append(reports, report)
	}

	canSubmit := details.Status == models.CampaignStatusDraft && len(details.Placements) > 0 && len(details.Creatives) > 0
	canActivate := (details.Status == models.CampaignStatusApproved || details.Status == models.CampaignStatusPaused) && deliverability.IsDeliverable
	canPause := details.Status == models.CampaignStatusActive

	return &models.CampaignWorkflowStatus{
		CampaignID:       campaignID,
		Status:           details.Status,
		CanSubmitReview:  canSubmit,
		CanActivate:      canActivate,
		CanPause:         canPause,
		IsDeliverable:    deliverability.IsDeliverable,
		DeliverableNotes: deliverability.Reasons,
		Placements:       reports,
	}, nil
}

func currentAdPaymentDomain() string {
	if strings.HasPrefix(os.Getenv("PAYSTACK_SECRET_KEY"), "sk_live_") {
		return "live"
	}
	return "test"
}
