package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/repository"
	"music-api/internal/services"
)

type fakeAdsService struct {
	registerAdvFn    func(ctx context.Context, userID int, input services.RegisterAdvertiserInput) (*models.Advertiser, error)
	getAdvFn         func(ctx context.Context, userID int) (*models.Advertiser, error)
	listPlansFn      func(ctx context.Context, includeInactive bool) ([]models.AdvertisingPlan, error)
	listPlacementsFn func(ctx context.Context, includeInactive bool) ([]models.AdPlacement, error)
	createCampaignFn func(ctx context.Context, userID int, input services.CreateCampaignInput) (*models.AdCampaignWithDetails, error)
	listCampaignsFn  func(ctx context.Context, userID int) ([]models.AdCampaign, error)
	getCampaignFn    func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaignWithDetails, error)
	updateCampaignFn func(ctx context.Context, userID int, campaignID int64, input models.UpdateCampaignInput) (*models.AdCampaign, error)
	deleteCampaignFn func(ctx context.Context, userID int, campaignID int64) (bool, bool, error)
	addCreativeFn    func(ctx context.Context, userID int, campaignID int64, input services.AddCreativeInput) (*models.AdCreative, error)
	uploadCreativeFn func(ctx context.Context, userID int, campaignID int64, file io.Reader, filename string, contentType string, name string, destinationURL string) (*models.AdCreative, error)
	listCreativesFn  func(ctx context.Context, userID int, campaignID int64) ([]models.AdCreative, error)
	deleteCreativeFn   func(ctx context.Context, userID int, campaignID int64, creativeID int64) error
	listPaymentsFn     func(ctx context.Context, userID int, campaignID int64) ([]models.AdPayment, error)
	submitCampaignFn   func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error)
	activateCampaignFn func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error)
}

func (f *fakeAdsService) RegisterAdvertiser(ctx context.Context, userID int, input services.RegisterAdvertiserInput) (*models.Advertiser, error) {
	if f.registerAdvFn != nil {
		return f.registerAdvFn(ctx, userID, input)
	}
	return &models.Advertiser{ID: 1, UserID: int64(userID), DisplayName: input.DisplayName}, nil
}

func (f *fakeAdsService) GetAdvertiserForUser(ctx context.Context, userID int) (*models.Advertiser, error) {
	if f.getAdvFn != nil {
		return f.getAdvFn(ctx, userID)
	}
	return &models.Advertiser{ID: 1, UserID: int64(userID), DisplayName: "Salemx Music Labs"}, nil
}

func (f *fakeAdsService) ListPlans(ctx context.Context, includeInactive bool) ([]models.AdvertisingPlan, error) {
	if f.listPlansFn != nil {
		return f.listPlansFn(ctx, includeInactive)
	}
	plans := []models.AdvertisingPlan{
		{ID: 1, Name: "Starter Spotlight", Slug: "starter-spotlight", PriceAmount: 2500000, Currency: "NGN", DurationDays: 7, IsActive: false},
		{ID: 2, Name: "Growth Amplifier", Slug: "growth-amplifier", PriceAmount: 7500000, Currency: "NGN", DurationDays: 14, IsActive: true},
	}
	if !includeInactive {
		var active []models.AdvertisingPlan
		for _, p := range plans {
			if p.IsActive {
				active = append(active, p)
			}
		}
		return active, nil
	}
	return plans, nil
}

func (f *fakeAdsService) ListActivePlans(ctx context.Context) ([]models.AdvertisingPlan, error) {
	return f.ListPlans(ctx, false)
}

func (f *fakeAdsService) ListPlacements(ctx context.Context, includeInactive bool) ([]models.AdPlacement, error) {
	if f.listPlacementsFn != nil {
		return f.listPlacementsFn(ctx, includeInactive)
	}
	placements := []models.AdPlacement{
		{ID: 1, Name: "Music Audio Interstitial", Identifier: "music_audio_interstitial", Location: "music", IsActive: false},
		{ID: 2, Name: "Music Feed Banner", Identifier: "music_feed_banner", Location: "music", IsActive: true},
	}
	if !includeInactive {
		var active []models.AdPlacement
		for _, p := range placements {
			if p.IsActive {
				active = append(active, p)
			}
		}
		return active, nil
	}
	return placements, nil
}

func (f *fakeAdsService) ListActivePlacements(ctx context.Context) ([]models.AdPlacement, error) {
	return f.ListPlacements(ctx, false)
}

func (f *fakeAdsService) CreateCampaign(ctx context.Context, userID int, input services.CreateCampaignInput) (*models.AdCampaignWithDetails, error) {
	if f.createCampaignFn != nil {
		return f.createCampaignFn(ctx, userID, input)
	}
	return &models.AdCampaignWithDetails{
		AdCampaign: models.AdCampaign{ID: 10, AdvertiserID: 1, Name: input.Name, Objective: input.Objective, Status: models.CampaignStatusDraft},
	}, nil
}

func (f *fakeAdsService) ListCampaigns(ctx context.Context, userID int) ([]models.AdCampaign, error) {
	if f.listCampaignsFn != nil {
		return f.listCampaignsFn(ctx, userID)
	}
	return []models.AdCampaign{
		{ID: 10, AdvertiserID: 1, Name: "New Single Boost", Status: models.CampaignStatusDraft},
	}, nil
}

func (f *fakeAdsService) GetCampaign(ctx context.Context, userID int, campaignID int64) (*models.AdCampaignWithDetails, error) {
	if f.getCampaignFn != nil {
		return f.getCampaignFn(ctx, userID, campaignID)
	}
	return &models.AdCampaignWithDetails{
		AdCampaign: models.AdCampaign{ID: campaignID, AdvertiserID: 1, Name: "New Single Boost", Status: models.CampaignStatusDraft},
	}, nil
}

func (f *fakeAdsService) UpdateCampaign(ctx context.Context, userID int, campaignID int64, input models.UpdateCampaignInput) (*models.AdCampaign, error) {
	if f.updateCampaignFn != nil {
		return f.updateCampaignFn(ctx, userID, campaignID, input)
	}
	name := "Updated Name"
	if input.Name != nil {
		name = *input.Name
	}
	return &models.AdCampaign{ID: campaignID, AdvertiserID: 1, Name: name, Status: models.CampaignStatusDraft}, nil
}

func (f *fakeAdsService) DeleteCampaign(ctx context.Context, userID int, campaignID int64) (bool, bool, error) {
	if f.deleteCampaignFn != nil {
		return f.deleteCampaignFn(ctx, userID, campaignID)
	}
	return true, false, nil
}

func (f *fakeAdsService) AddCreative(ctx context.Context, userID int, campaignID int64, input services.AddCreativeInput) (*models.AdCreative, error) {
	if f.addCreativeFn != nil {
		return f.addCreativeFn(ctx, userID, campaignID, input)
	}
	return &models.AdCreative{ID: 50, CampaignID: campaignID, Name: input.Name, PublicURL: input.PublicURL}, nil
}

func (f *fakeAdsService) ListCreatives(ctx context.Context, userID int, campaignID int64) ([]models.AdCreative, error) {
	if f.listCreativesFn != nil {
		return f.listCreativesFn(ctx, userID, campaignID)
	}
	return []models.AdCreative{
		{ID: 50, CampaignID: campaignID, Name: "Hero Banner"},
	}, nil
}

func (f *fakeAdsService) DeleteCreative(ctx context.Context, userID int, campaignID int64, creativeID int64) error {
	if f.deleteCreativeFn != nil {
		return f.deleteCreativeFn(ctx, userID, campaignID, creativeID)
	}
	return nil
}

func (f *fakeAdsService) ListCampaignPayments(ctx context.Context, userID int, campaignID int64) ([]models.AdPayment, error) {
	if f.listPaymentsFn != nil {
		return f.listPaymentsFn(ctx, userID, campaignID)
	}
	return []models.AdPayment{
		{ID: 99, CampaignID: campaignID, Reference: "salemx-pay-123", Amount: 2500000, Status: models.PaymentStatusPaid},
	}, nil
}

func (f *fakeAdsService) UploadCreative(ctx context.Context, userID int, campaignID int64, file io.Reader, filename string, contentType string, name string, destinationURL string) (*models.AdCreative, error) {
	if f.uploadCreativeFn != nil {
		return f.uploadCreativeFn(ctx, userID, campaignID, file, filename, contentType, name, destinationURL)
	}
	return &models.AdCreative{
		ID:             51,
		CampaignID:     campaignID,
		Name:           name,
		MediaType:      "image",
		MIMEType:       contentType,
		PublicURL:      "https://pub-salemx.r2.dev/test.jpg",
		DestinationURL: destinationURL,
	}, nil
}

func (f *fakeAdsService) ListMyPayments(ctx context.Context, userID int) ([]models.AdPayment, error) {
	return []models.AdPayment{
		{ID: 100, AdvertiserID: 1, Reference: "salemx-pay-all", Amount: 5000000, Status: models.PaymentStatusPaid},
	}, nil
}

func (f *fakeAdsService) SubmitCampaign(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
	if f.submitCampaignFn != nil {
		return f.submitCampaignFn(ctx, userID, campaignID)
	}
	return &models.AdCampaign{ID: campaignID, Status: models.CampaignStatusPendingReview}, nil
}

func (f *fakeAdsService) ActivateCampaign(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
	if f.activateCampaignFn != nil {
		return f.activateCampaignFn(ctx, userID, campaignID)
	}
	return &models.AdCampaign{ID: campaignID, Status: models.CampaignStatusActive}, nil
}

func (f *fakeAdsService) GetCampaignCompatibility(ctx context.Context, userID int, campaignID int64) (*models.CampaignWorkflowStatus, error) {
	return &models.CampaignWorkflowStatus{
		CampaignID:      campaignID,
		Status:          models.CampaignStatusDraft,
		CanSubmitReview: true,
		CanActivate:     false,
		IsDeliverable:   false,
	}, nil
}

func TestRegisterAdvertiser(t *testing.T) {
	service := &fakeAdsService{}
	h := NewAdsHandler(service)

	// 1. Missing authentication
	req := httptest.NewRequest("POST", "/api/v1/ads/advertisers", strings.NewReader(`{"display_name":"Salemx Records"}`))
	rec := httptest.NewRecorder()
	h.RegisterAdvertiser(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 unauthorized, got %d", rec.Code)
	}

	// 2. Invalid request body
	req = httptest.NewRequest("POST", "/api/v1/ads/advertisers", strings.NewReader(`{invalid}`))
	req = req.WithContext(middleware.WithUserID(req.Context(), 5))
	rec = httptest.NewRecorder()
	h.RegisterAdvertiser(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 bad request, got %d", rec.Code)
	}

	// 3. Successful registration
	body := `{"display_name":"Salemx Records","contact_email":"ads@salemx.com","account_type":"company"}`
	req = httptest.NewRequest("POST", "/api/v1/ads/advertisers", strings.NewReader(body))
	req = req.WithContext(middleware.WithUserID(req.Context(), 5))
	rec = httptest.NewRecorder()
	h.RegisterAdvertiser(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 created, got %d: %s", rec.Code, rec.Body.String())
	}

	// 4. Duplicate advertiser conflict
	service.registerAdvFn = func(ctx context.Context, userID int, input services.RegisterAdvertiserInput) (*models.Advertiser, error) {
		return nil, repository.ErrAdvertiserAlreadyExists
	}
	req = httptest.NewRequest("POST", "/api/v1/ads/advertisers", strings.NewReader(body))
	req = req.WithContext(middleware.WithUserID(req.Context(), 5))
	rec = httptest.NewRecorder()
	h.RegisterAdvertiser(rec, req)
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 conflict, got %d", rec.Code)
	}
}

func TestGetMyAdvertiser(t *testing.T) {
	service := &fakeAdsService{}
	h := NewAdsHandler(service)

	// 1. Missing auth
	req := httptest.NewRequest("GET", "/api/v1/ads/advertisers/me", nil)
	rec := httptest.NewRecorder()
	h.GetMyAdvertiser(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}

	// 2. Not found
	service.getAdvFn = func(ctx context.Context, userID int) (*models.Advertiser, error) {
		return nil, repository.ErrAdvertiserNotFound
	}
	req = httptest.NewRequest("GET", "/api/v1/ads/advertisers/me", nil)
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))
	rec = httptest.NewRecorder()
	h.GetMyAdvertiser(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d", rec.Code)
	}

	// 3. Success
	service.getAdvFn = nil
	req = httptest.NewRequest("GET", "/api/v1/ads/advertisers/me", nil)
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))
	rec = httptest.NewRecorder()
	h.GetMyAdvertiser(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
}

func TestListPlansAndPlacements(t *testing.T) {
	service := &fakeAdsService{}
	h := NewAdsHandler(service)

	// List plans
	req := httptest.NewRequest("GET", "/api/v1/ads/plans", nil)
	rec := httptest.NewRecorder()
	h.ListPlans(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for plans, got %d", rec.Code)
	}

	var plans []models.AdvertisingPlan
	if err := json.Unmarshal(rec.Body.Bytes(), &plans); err != nil || len(plans) == 0 {
		t.Fatalf("unexpected plans response: %v", err)
	}

	// List placements
	req = httptest.NewRequest("GET", "/api/v1/ads/placements", nil)
	rec = httptest.NewRecorder()
	h.ListPlacements(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for placements, got %d", rec.Code)
	}

	var placements []models.AdPlacement
	if err := json.Unmarshal(rec.Body.Bytes(), &placements); err != nil || len(placements) == 0 {
		t.Fatalf("unexpected placements response: %v", err)
	}
}

func TestCampaignLifecycleEndpoints(t *testing.T) {
	service := &fakeAdsService{}
	h := NewAdsHandler(service)

	// Create campaign
	campaignBody := `{"name":"Fall Album Tour","objective":"brand_awareness","budget_amount":5000000,"currency":"NGN"}`
	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns", strings.NewReader(campaignBody))
	req = req.WithContext(middleware.WithUserID(req.Context(), 12))
	rec := httptest.NewRecorder()
	h.CreateCampaign(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 created, got %d: %s", rec.Code, rec.Body.String())
	}

	// List campaigns
	req = httptest.NewRequest("GET", "/api/v1/ads/campaigns", nil)
	req = req.WithContext(middleware.WithUserID(req.Context(), 12))
	rec = httptest.NewRecorder()
	h.ListMyCampaigns(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	// Get campaign by ID
	req = httptest.NewRequest("GET", "/api/v1/ads/campaigns/10", nil)
	req.SetPathValue("id", "10")
	req = req.WithContext(middleware.WithUserID(req.Context(), 12))
	rec = httptest.NewRecorder()
	h.GetMyCampaign(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	// Update campaign
	updateBody := `{"name":"Spring Tour Revamped"}`
	req = httptest.NewRequest("PATCH", "/api/v1/ads/campaigns/10", strings.NewReader(updateBody))
	req.SetPathValue("id", "10")
	req = req.WithContext(middleware.WithUserID(req.Context(), 12))
	rec = httptest.NewRecorder()
	h.UpdateCampaign(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	// Delete campaign (draft delete)
	req = httptest.NewRequest("DELETE", "/api/v1/ads/campaigns/10", nil)
	req.SetPathValue("id", "10")
	req = req.WithContext(middleware.WithUserID(req.Context(), 12))
	rec = httptest.NewRecorder()
	h.DeleteCampaign(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var delResult map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &delResult); err != nil || delResult["deleted"] != true {
		t.Fatalf("unexpected delete response: %v", delResult)
	}
}

func TestCreativeAndPaymentEndpoints(t *testing.T) {
	service := &fakeAdsService{}
	h := NewAdsHandler(service)

	// Add creative
	creativeBody := `{
		"name": "Feed Banner",
		"media_type": "image",
		"mime_type": "image/jpeg",
		"r2_key": "ads/creatives/banner.jpg",
		"r2_bucket": "salemx-ads",
		"public_url": "https://cdn.salemx.com/ads/banner.jpg",
		"file_size_bytes": 1048576,
		"destination_url": "https://salemx.com/album/42"
	}`
	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/10/creatives", strings.NewReader(creativeBody))
	req.SetPathValue("id", "10")
	req = req.WithContext(middleware.WithUserID(req.Context(), 15))
	rec := httptest.NewRecorder()
	h.AddCreative(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 created, got %d: %s", rec.Code, rec.Body.String())
	}

	// List creatives
	req = httptest.NewRequest("GET", "/api/v1/ads/campaigns/10/creatives", nil)
	req.SetPathValue("id", "10")
	req = req.WithContext(middleware.WithUserID(req.Context(), 15))
	rec = httptest.NewRecorder()
	h.ListCreatives(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	// Delete creative
	req = httptest.NewRequest("DELETE", "/api/v1/ads/campaigns/10/creatives/50", nil)
	req.SetPathValue("id", "10")
	req.SetPathValue("creative_id", "50")
	req = req.WithContext(middleware.WithUserID(req.Context(), 15))
	rec = httptest.NewRecorder()
	h.DeleteCreative(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	// List payments
	req = httptest.NewRequest("GET", "/api/v1/ads/campaigns/10/payments", nil)
	req.SetPathValue("id", "10")
	req = req.WithContext(middleware.WithUserID(req.Context(), 15))
	rec = httptest.NewRecorder()
	h.ListCampaignPayments(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
}

func TestValidationErrorsAndForbiddenResponses(t *testing.T) {
	service := &fakeAdsService{
		getCampaignFn: func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaignWithDetails, error) {
			return nil, services.ErrUnauthorizedAccess
		},
		updateCampaignFn: func(ctx context.Context, userID int, campaignID int64, input models.UpdateCampaignInput) (*models.AdCampaign, error) {
			return nil, repository.ErrCampaignNotEligibleUpdate
		},
	}
	h := NewAdsHandler(service)

	// Unauthorized access to someone else's campaign -> 403
	req := httptest.NewRequest("GET", "/api/v1/ads/campaigns/99", nil)
	req.SetPathValue("id", "99")
	req = req.WithContext(middleware.WithUserID(req.Context(), 15))
	rec := httptest.NewRecorder()
	h.GetMyCampaign(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 forbidden, got %d", rec.Code)
	}

	// Ineligible campaign update -> 409
	req = httptest.NewRequest("PATCH", "/api/v1/ads/campaigns/99", strings.NewReader(`{"name":"New"}`))
	req.SetPathValue("id", "99")
	req = req.WithContext(middleware.WithUserID(req.Context(), 15))
	rec = httptest.NewRecorder()
	h.UpdateCampaign(rec, req)
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 conflict, got %d", rec.Code)
	}
}

func TestHardenedNegativeCases(t *testing.T) {
	// 1. Privileged status transition forbidden
	service := &fakeAdsService{
		updateCampaignFn: func(ctx context.Context, userID int, campaignID int64, input models.UpdateCampaignInput) (*models.AdCampaign, error) {
			return nil, repository.ErrPrivilegedTransition
		},
	}
	h := NewAdsHandler(service)
	req := httptest.NewRequest("PATCH", "/api/v1/ads/campaigns/1", strings.NewReader(`{"status":"approved"}`))
	req.SetPathValue("id", "1")
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))
	rec := httptest.NewRecorder()
	h.UpdateCampaign(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 forbidden for privileged transition, got %d", rec.Code)
	}

	// 2. Read-only member access blocked
	service.createCampaignFn = func(ctx context.Context, userID int, input services.CreateCampaignInput) (*models.AdCampaignWithDetails, error) {
		return nil, repository.ErrAdvertiserReadOnly
	}
	req = httptest.NewRequest("POST", "/api/v1/ads/campaigns", strings.NewReader(`{"name":"Test","objective":"traffic","budget_amount":100}`))
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))
	rec = httptest.NewRecorder()
	h.CreateCampaign(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 forbidden for read-only member, got %d", rec.Code)
	}

	// 3. Campaign deliverability check failure (unfunded or unapproved creatives)
	service.updateCampaignFn = func(ctx context.Context, userID int, campaignID int64, input models.UpdateCampaignInput) (*models.AdCampaign, error) {
		return nil, repository.ErrCampaignUnfunded
	}
	req = httptest.NewRequest("PATCH", "/api/v1/ads/campaigns/1", strings.NewReader(`{"status":"active"}`))
	req.SetPathValue("id", "1")
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))
	rec = httptest.NewRecorder()
	h.UpdateCampaign(rec, req)
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 conflict for unfunded campaign deliverability failure, got %d", rec.Code)
	}

	// 4. Untrusted media origin
	service.addCreativeFn = func(ctx context.Context, userID int, campaignID int64, input services.AddCreativeInput) (*models.AdCreative, error) {
		return nil, repository.ErrUntrustedMediaOrigin
	}
	creativeBody := `{"name":"Malicious","media_type":"image","mime_type":"image/png","r2_key":"ads/1/m.png","r2_bucket":"b","public_url":"https://evil.com/m.png","file_size_bytes":100,"destination_url":"https://salemx.com"}`
	req = httptest.NewRequest("POST", "/api/v1/ads/campaigns/1/creatives", strings.NewReader(creativeBody))
	req.SetPathValue("id", "1")
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))
	rec = httptest.NewRecorder()
	h.AddCreative(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 bad request for untrusted media origin, got %d", rec.Code)
	}

	// 5. Inactive plan selection rejected
	service.createCampaignFn = func(ctx context.Context, userID int, input services.CreateCampaignInput) (*models.AdCampaignWithDetails, error) {
		return nil, services.ErrPlanNotActive
	}
	planBody := `{"name":"Campaign With Inactive Plan","objective":"traffic","plan_id":1,"budget_amount":2500000}`
	req = httptest.NewRequest("POST", "/api/v1/ads/campaigns", strings.NewReader(planBody))
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))
	rec = httptest.NewRecorder()
	h.CreateCampaign(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 bad request for inactive plan, got %d", rec.Code)
	}
}

func TestUploadCreativeHandler(t *testing.T) {
	service := &fakeAdsService{}
	h := NewAdsHandler(service)

	body := &strings.Builder{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("file", "banner.png")
	if err != nil {
		t.Fatalf("failed to create form file: %v", err)
	}
	part.Write([]byte("fake png binary data"))
	writer.WriteField("name", "Summer Banner")
	writer.WriteField("destination_url", "https://salemx.com/summer")
	writer.Close()

	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/1/creatives/upload", strings.NewReader(body.String()))
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.SetPathValue("id", "1")
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))

	rec := httptest.NewRecorder()
	h.UploadCreative(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 created, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestUploadCreativeHandler_MP3Audio(t *testing.T) {
	service := &fakeAdsService{
		uploadCreativeFn: func(ctx context.Context, userID int, campaignID int64, file io.Reader, filename string, contentType string, name string, destinationURL string) (*models.AdCreative, error) {
			return &models.AdCreative{
				ID:               52,
				CampaignID:       campaignID,
				Name:             name,
				MediaType:        models.MediaTypeAudio,
				MIMEType:         "audio/mpeg",
				PublicURL:        "https://media.salemx.com.ng/ads/1/1/voice-ad.mp3",
				DestinationURL:   destinationURL,
				ModerationStatus: models.ModerationPending,
			}, nil
		},
	}
	h := NewAdsHandler(service)

	body := &strings.Builder{}
	writer := multipart.NewWriter(body)
	part, err := writer.CreateFormFile("file", "voice-ad.mp3")
	if err != nil {
		t.Fatalf("failed to create form file: %v", err)
	}
	part.Write([]byte("ID3\x03\x00\x00\x00\x00\x00\x00\xff\xfb\x90\x00"))
	writer.WriteField("name", "8s Voice Ad")
	writer.WriteField("destination_url", "https://salemx.com.ng/promo")
	writer.Close()

	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/1/creatives/upload", strings.NewReader(body.String()))
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.SetPathValue("id", "1")
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))

	rec := httptest.NewRecorder()
	h.UploadCreative(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 created, got %d: %s", rec.Code, rec.Body.String())
	}

	var creative models.AdCreative
	if err := json.Unmarshal(rec.Body.Bytes(), &creative); err != nil {
		t.Fatalf("failed to decode creative: %v", err)
	}
	if creative.MediaType != models.MediaTypeAudio || creative.MIMEType != "audio/mpeg" {
		t.Fatalf("expected audio/mpeg creative, got media_type=%q mime_type=%q", creative.MediaType, creative.MIMEType)
	}
}

func TestListMyPaymentsHandler(t *testing.T) {
	service := &fakeAdsService{}
	h := NewAdsHandler(service)

	req := httptest.NewRequest("GET", "/api/v1/ads/payments", nil)
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))

	rec := httptest.NewRecorder()
	h.ListMyPayments(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 ok, got %d", rec.Code)
	}
}

func TestListPlans_ActiveAndAll(t *testing.T) {
	service := &fakeAdsService{}
	h := NewAdsHandler(service)

	// 1. Default request returns all plans (including inactive ones)
	reqAll := httptest.NewRequest("GET", "/api/v1/ads/plans", nil)
	recAll := httptest.NewRecorder()
	h.ListPlans(recAll, reqAll)

	if recAll.Code != http.StatusOK {
		t.Fatalf("expected 200 ok, got %d", recAll.Code)
	}
	var allPlans []models.AdvertisingPlan
	if err := json.Unmarshal(recAll.Body.Bytes(), &allPlans); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}
	if len(allPlans) != 2 {
		t.Fatalf("expected 2 total plans (active and inactive), got %d", len(allPlans))
	}

	// 2. Filtered request with ?active_only=true returns only active plans
	reqActive := httptest.NewRequest("GET", "/api/v1/ads/plans?active_only=true", nil)
	recActive := httptest.NewRecorder()
	h.ListPlans(recActive, reqActive)

	if recActive.Code != http.StatusOK {
		t.Fatalf("expected 200 ok, got %d", recActive.Code)
	}
	var activePlans []models.AdvertisingPlan
	if err := json.Unmarshal(recActive.Body.Bytes(), &activePlans); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}
	if len(activePlans) != 1 {
		t.Fatalf("expected 1 active plan, got %d", len(activePlans))
	}
	if !activePlans[0].IsActive {
		t.Fatalf("expected plan to be active, got is_active=false")
	}
}

func TestUpdateCampaign_BudgetAmount(t *testing.T) {
	service := &fakeAdsService{}
	var receivedBudget *int64
	service.updateCampaignFn = func(ctx context.Context, userID int, campaignID int64, input models.UpdateCampaignInput) (*models.AdCampaign, error) {
		receivedBudget = input.BudgetAmount
		b := int64(0)
		if input.BudgetAmount != nil {
			b = *input.BudgetAmount
		}
		return &models.AdCampaign{
			ID:           campaignID,
			AdvertiserID: int64(userID),
			Name:         "Campaign",
			BudgetAmount: b,
			Status:       models.CampaignStatusDraft,
		}, nil
	}

	h := NewAdsHandler(service)

	body := `{"budget_amount": 5000000, "name": "Updated Campaign"}`
	req := httptest.NewRequest("PATCH", "/api/v1/ads/campaigns/42", strings.NewReader(body))
	req.SetPathValue("id", "42")
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))

	rec := httptest.NewRecorder()
	h.UpdateCampaign(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 ok, got %d: %s", rec.Code, rec.Body.String())
	}
	if receivedBudget == nil || *receivedBudget != 5000000 {
		t.Fatalf("expected budget_amount 5000000 to be passed to service, got %v", receivedBudget)
	}
}

func TestListPlans_ActiveOnlyNumeric(t *testing.T) {
	service := &fakeAdsService{}
	h := NewAdsHandler(service)

	req := httptest.NewRequest("GET", "/api/v1/ads/plans?active_only=1", nil)
	rec := httptest.NewRecorder()
	h.ListPlans(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 ok, got %d", rec.Code)
	}
	var plans []models.AdvertisingPlan
	if err := json.Unmarshal(rec.Body.Bytes(), &plans); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}
	if len(plans) != 1 {
		t.Fatalf("expected 1 active plan for active_only=1, got %d", len(plans))
	}
	if !plans[0].IsActive {
		t.Fatalf("expected active plan, got is_active=false")
	}
}

func TestListPlacements_ActiveAndAll(t *testing.T) {
	service := &fakeAdsService{}
	h := NewAdsHandler(service)

	// 1. Default request returns all placements (including inactive)
	reqAll := httptest.NewRequest("GET", "/api/v1/ads/placements", nil)
	recAll := httptest.NewRecorder()
	h.ListPlacements(recAll, reqAll)

	if recAll.Code != http.StatusOK {
		t.Fatalf("expected 200 ok, got %d", recAll.Code)
	}
	var allPlacements []models.AdPlacement
	if err := json.Unmarshal(recAll.Body.Bytes(), &allPlacements); err != nil {
		t.Fatalf("failed to decode: %v", err)
	}
	if len(allPlacements) != 2 {
		t.Fatalf("expected 2 placements (active and inactive), got %d", len(allPlacements))
	}

	// 2. Active only request returns active placements
	reqActive := httptest.NewRequest("GET", "/api/v1/ads/placements?active_only=true", nil)
	recActive := httptest.NewRecorder()
	h.ListPlacements(recActive, reqActive)

	if recActive.Code != http.StatusOK {
		t.Fatalf("expected 200 ok, got %d", recActive.Code)
	}
	var activePlacements []models.AdPlacement
	if err := json.Unmarshal(recActive.Body.Bytes(), &activePlacements); err != nil {
		t.Fatalf("failed to decode: %v", err)
	}
	if len(activePlacements) != 1 {
		t.Fatalf("expected 1 active placement, got %d", len(activePlacements))
	}
	if !activePlacements[0].IsActive {
		t.Fatalf("expected active placement, got inactive")
	}
}

func TestListPlans_UnexpectedDatabaseErrorSanitized(t *testing.T) {
	service := &fakeAdsService{
		listPlansFn: func(ctx context.Context, includeInactive bool) ([]models.AdvertisingPlan, error) {
			return nil, errors.New(`ERROR: relation "advertising_plans" does not exist (SQLSTATE 42P01)`)
		},
	}
	h := NewAdsHandler(service)

	req := httptest.NewRequest("GET", "/api/v1/ads/plans", nil)
	rec := httptest.NewRecorder()
	h.ListPlans(rec, req)

	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500 Internal Server Error, got %d", rec.Code)
	}

	var errResp ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("failed to parse error response: %v", err)
	}

	if errResp.Error.Code != "INTERNAL_ERROR" {
		t.Fatalf("expected code INTERNAL_ERROR, got %q", errResp.Error.Code)
	}
	if errResp.Error.Message != "an unexpected server error occurred" {
		t.Fatalf("expected sanitized message, got %q", errResp.Error.Message)
	}
	if strings.Contains(rec.Body.String(), "advertising_plans") || strings.Contains(rec.Body.String(), "SQLSTATE") {
		t.Fatalf("sensitive database error leaked to response body: %s", rec.Body.String())
	}
}

func TestActivateCampaign_EligibleApprovedActivates(t *testing.T) {
	service := &fakeAdsService{
		activateCampaignFn: func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
			if campaignID != 4 {
				t.Fatalf("expected campaign ID 4, got %d", campaignID)
			}
			return &models.AdCampaign{
				ID:            4,
				AdvertiserID:  1,
				Name:          "Xalems",
				Status:        models.CampaignStatusActive,
				PaymentExempt: true,
			}, nil
		},
	}
	h := NewAdsHandler(service)

	// Direct endpoint
	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/4/activate", nil)
	req.SetPathValue("id", "4")
	req = req.WithContext(middleware.WithUserID(req.Context(), 4))
	rec := httptest.NewRecorder()
	h.ActivateCampaign(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d: %s", rec.Code, rec.Body.String())
	}

	var resp models.AdCampaign
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}
	if resp.Status != models.CampaignStatusActive {
		t.Fatalf("expected status 'active', got %q", resp.Status)
	}
}

func TestActivateCampaign_SuperAdminPaymentExemptWithoutPayment(t *testing.T) {
	called := false
	service := &fakeAdsService{
		activateCampaignFn: func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
			called = true
			return &models.AdCampaign{
				ID:            campaignID,
				AdvertiserID:  1,
				Name:          "Xalems",
				Status:        models.CampaignStatusActive,
				PaymentExempt: true,
			}, nil
		},
	}
	h := NewAdsHandler(service)

	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/4/activate", nil)
	req.SetPathValue("id", "4")
	req = req.WithContext(middleware.WithUserID(req.Context(), 4))
	rec := httptest.NewRecorder()
	h.ActivateCampaign(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK for super-admin payment-exempt campaign, got %d: %s", rec.Code, rec.Body.String())
	}
	if !called {
		t.Fatal("expected activateCampaignFn to be invoked")
	}
}

func TestActivateCampaign_UnfundedOrdinaryBlocked(t *testing.T) {
	service := &fakeAdsService{
		activateCampaignFn: func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
			return nil, fmt.Errorf("%w: verified payments total 0 NGN, required budget is 2500000 NGN", repository.ErrCampaignUnfunded)
		},
	}
	h := NewAdsHandler(service)

	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/12/activate", nil)
	req.SetPathValue("id", "12")
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))
	rec := httptest.NewRecorder()
	h.ActivateCampaign(rec, req)

	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 Conflict for unfunded ordinary campaign, got %d: %s", rec.Code, rec.Body.String())
	}

	var errResp ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("failed to parse error response: %v", err)
	}
	if errResp.Error.Code != "CAMPAIGN_NOT_DELIVERABLE" {
		t.Fatalf("expected CAMPAIGN_NOT_DELIVERABLE error code, got %q", errResp.Error.Code)
	}
	if !strings.Contains(errResp.Error.Message, "verified payments total 0 NGN") {
		t.Fatalf("expected specific funding blocker in message, got: %q", errResp.Error.Message)
	}
}

func TestActivateCampaign_DraftAndRejectedBlocked(t *testing.T) {
	// 1. Draft campaign activation blocked
	draftService := &fakeAdsService{
		activateCampaignFn: func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
			return nil, fmt.Errorf("%w: campaign is in draft status and must be submitted for review and approved before activation", repository.ErrInvalidStatusTransition)
		},
	}
	h := NewAdsHandler(draftService)

	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/10/activate", nil)
	req.SetPathValue("id", "10")
	req = req.WithContext(middleware.WithUserID(req.Context(), 10))
	rec := httptest.NewRecorder()
	h.ActivateCampaign(rec, req)

	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 Conflict for draft campaign activation, got %d: %s", rec.Code, rec.Body.String())
	}
	var errResp ErrorResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("failed to decode error: %v", err)
	}
	if errResp.Error.Code != "INVALID_STATUS_TRANSITION" {
		t.Fatalf("expected INVALID_STATUS_TRANSITION, got %q", errResp.Error.Code)
	}
	if !strings.Contains(errResp.Error.Message, "campaign is in draft status") {
		t.Fatalf("expected message to mention draft status, got: %q", errResp.Error.Message)
	}

	// 2. Rejected campaign activation blocked
	rejectedService := &fakeAdsService{
		activateCampaignFn: func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
			return nil, fmt.Errorf("%w: campaign was rejected and cannot be activated directly; please revise and resubmit for review", repository.ErrInvalidStatusTransition)
		},
	}
	h2 := NewAdsHandler(rejectedService)

	req2 := httptest.NewRequest("POST", "/api/v1/ads/campaigns/11/activate", nil)
	req2.SetPathValue("id", "11")
	req2 = req2.WithContext(middleware.WithUserID(req2.Context(), 10))
	rec2 := httptest.NewRecorder()
	h2.ActivateCampaign(rec2, req2)

	if rec2.Code != http.StatusConflict {
		t.Fatalf("expected 409 Conflict for rejected campaign activation, got %d: %s", rec2.Code, rec2.Body.String())
	}
	var errResp2 ErrorResponse
	if err := json.Unmarshal(rec2.Body.Bytes(), &errResp2); err != nil {
		t.Fatalf("failed to decode error: %v", err)
	}
	if errResp2.Error.Code != "INVALID_STATUS_TRANSITION" {
		t.Fatalf("expected INVALID_STATUS_TRANSITION, got %q", errResp2.Error.Code)
	}
	if !strings.Contains(errResp2.Error.Message, "campaign was rejected") {
		t.Fatalf("expected message to mention rejected status, got: %q", errResp2.Error.Message)
	}
}

func TestActivateCampaign_UnauthorizedAndReadOnlyBlocked(t *testing.T) {
	// 1. Unauthorized user blocked -> 403 FORBIDDEN
	unauthService := &fakeAdsService{
		activateCampaignFn: func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
			return nil, services.ErrUnauthorizedAccess
		},
	}
	h := NewAdsHandler(unauthService)

	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/4/activate", nil)
	req.SetPathValue("id", "4")
	req = req.WithContext(middleware.WithUserID(req.Context(), 999))
	rec := httptest.NewRecorder()
	h.ActivateCampaign(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for unauthorized user, got %d", rec.Code)
	}

	// 2. Read-only member blocked -> 403 READ_ONLY_MEMBER
	roService := &fakeAdsService{
		activateCampaignFn: func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
			return nil, repository.ErrAdvertiserReadOnly
		},
	}
	h2 := NewAdsHandler(roService)

	req2 := httptest.NewRequest("POST", "/api/v1/ads/campaigns/4/activate", nil)
	req2.SetPathValue("id", "4")
	req2 = req2.WithContext(middleware.WithUserID(req2.Context(), 50))
	rec2 := httptest.NewRecorder()
	h2.ActivateCampaign(rec2, req2)

	if rec2.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for read-only member, got %d", rec2.Code)
	}
	var errResp ErrorResponse
	if err := json.Unmarshal(rec2.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("failed to decode error: %v", err)
	}
	if errResp.Error.Code != "READ_ONLY_MEMBER" {
		t.Fatalf("expected READ_ONLY_MEMBER, got %q", errResp.Error.Code)
	}
}

func TestActivateCampaign_StaleRepeatedClickIdempotent(t *testing.T) {
	// Already active campaign returns 200 OK cleanly
	service := &fakeAdsService{
		activateCampaignFn: func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
			return &models.AdCampaign{
				ID:           campaignID,
				AdvertiserID: 1,
				Name:         "Xalems",
				Status:       models.CampaignStatusActive,
			}, nil
		},
	}
	h := NewAdsHandler(service)

	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/4/activate", nil)
	req.SetPathValue("id", "4")
	req = req.WithContext(middleware.WithUserID(req.Context(), 4))
	rec := httptest.NewRecorder()
	h.ActivateCampaign(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK for idempotent activation, got %d: %s", rec.Code, rec.Body.String())
	}
	var resp models.AdCampaign
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("failed to decode: %v", err)
	}
	if resp.Status != models.CampaignStatusActive {
		t.Fatalf("expected status 'active', got %q", resp.Status)
	}
}

func TestCreateAndUpdateCampaign_RejectsClientPaymentExemptClaim(t *testing.T) {
	createCalled := false
	updateCalled := false
	service := &fakeAdsService{
		createCampaignFn: func(ctx context.Context, userID int, input services.CreateCampaignInput) (*models.AdCampaignWithDetails, error) {
			createCalled = true
			return nil, nil
		},
		updateCampaignFn: func(ctx context.Context, userID int, campaignID int64, input models.UpdateCampaignInput) (*models.AdCampaign, error) {
			updateCalled = true
			return nil, nil
		},
	}
	h := NewAdsHandler(service)

	// Regular advertiser attempting to set payment_exempt on POST /campaigns
	createBody := `{"name":"Sneaky Campaign","objective":"brand_awareness","budget_amount":2500000,"currency":"NGN","payment_exempt":true,"placement_ids":[1]}`
	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns", strings.NewReader(createBody))
	req = req.WithContext(middleware.WithUserID(req.Context(), 2))
	rec := httptest.NewRecorder()
	h.CreateCampaign(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 Bad Request when client sends payment_exempt, got %d: %s", rec.Code, rec.Body.String())
	}
	if createCalled {
		t.Fatal("CreateCampaign service should not be called when unknown field payment_exempt is sent")
	}

	// Regular advertiser attempting to set payment_exempt on PATCH /campaigns/{id}
	patchBody := `{"payment_exempt":true}`
	req2 := httptest.NewRequest("PATCH", "/api/v1/ads/campaigns/10", strings.NewReader(patchBody))
	req2.SetPathValue("id", "10")
	req2 = req2.WithContext(middleware.WithUserID(req2.Context(), 2))
	rec2 := httptest.NewRecorder()
	h.UpdateCampaign(rec2, req2)

	if rec2.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 Bad Request when client sends payment_exempt on PATCH, got %d: %s", rec2.Code, rec2.Body.String())
	}
	if updateCalled {
		t.Fatal("UpdateCampaign service should not be called when unknown field payment_exempt is sent")
	}
}

func TestSuperAdminAndRegularAdvertiserVoiceAdWorkflowHandlers(t *testing.T) {
	// Simulate end-to-end handler flow for both SUPER_ADMIN (payment exempt) and regular advertiser (USER).
	type storedCampaign struct {
		campaign models.AdCampaign
		creative *models.AdCreative
	}
	campaigns := map[int64]*storedCampaign{}
	var nextID int64 = 100

	adsSvc := &fakeAdsService{
		createCampaignFn: func(ctx context.Context, userID int, input services.CreateCampaignInput) (*models.AdCampaignWithDetails, error) {
			nextID++
			// Mirror server-side exemption lookup: only SUPER_ADMIN (userID == 1) owns exempt campaigns
			isSuperAdmin := userID == 1
			c := models.AdCampaign{
				ID:            nextID,
				AdvertiserID:  int64(userID),
				Name:          input.Name,
				Objective:     input.Objective,
				BudgetAmount:  input.BudgetAmount,
				Currency:      "NGN",
				Status:        models.CampaignStatusDraft,
				PaymentExempt: isSuperAdmin,
			}
			campaigns[nextID] = &storedCampaign{campaign: c}
			return &models.AdCampaignWithDetails{
				AdCampaign: c,
				Placements: []models.AdPlacement{
					{ID: 2, Name: "Music Audio Interstitial", Identifier: "music_audio_interstitial", Location: "music", SupportedFormats: []string{"audio", "image"}, IsActive: true},
				},
			}, nil
		},
		uploadCreativeFn: func(ctx context.Context, userID int, campaignID int64, file io.Reader, filename string, contentType string, name string, destinationURL string) (*models.AdCreative, error) {
			data, _ := io.ReadAll(file)
			sc := campaigns[campaignID]
			cr := &models.AdCreative{
				ID:               campaignID*10 + 1,
				CampaignID:       campaignID,
				Name:             name,
				MediaType:        models.MediaTypeAudio,
				MIMEType:         "audio/mpeg",
				PublicURL:        "https://media.salemx.com.ng/ads/voice-ad.mp3",
				FileSizeBytes:    int64(len(data)),
				DestinationURL:   destinationURL,
				ModerationStatus: models.ModerationPending,
			}
			sc.creative = cr
			return cr, nil
		},
		submitCampaignFn: func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
			sc := campaigns[campaignID]
			sc.campaign.Status = models.CampaignStatusPendingReview
			c := sc.campaign
			return &c, nil
		},
		activateCampaignFn: func(ctx context.Context, userID int, campaignID int64) (*models.AdCampaign, error) {
			sc := campaigns[campaignID]
			if !sc.campaign.CheckDeliverability(0, 1, 1, time.Now()).IsDeliverable {
				if !sc.campaign.PaymentExempt {
					return nil, fmt.Errorf("%w: verified payments total 0, required budget is %d", repository.ErrCampaignUnfunded, sc.campaign.BudgetAmount)
				}
				return nil, fmt.Errorf("%w: prerequisites unmet", repository.ErrCampaignNotDeliverable)
			}
			sc.campaign.Status = models.CampaignStatusActive
			c := sc.campaign
			return &c, nil
		},
	}

	paySvc := &fakePaystackAdsService{
		initCheckoutFn: func(ctx context.Context, userID int, campaignID int64, clientCallbackURL string) (*services.InitializeCheckoutResult, error) {
			sc := campaigns[campaignID]
			if sc.campaign.PaymentExempt {
				return nil, services.ErrCampaignNotEligiblePayment
			}
			return &services.InitializeCheckoutResult{
				AuthorizationURL: "https://checkout.paystack.com/pay-test",
				Reference:        "salemx-ad-test",
				Amount:           sc.campaign.BudgetAmount,
				Currency:         sc.campaign.Currency,
				CampaignID:       campaignID,
			}, nil
		},
		fundingFn: func(ctx context.Context, userID int, campaignID int64) (*services.CampaignFundingSummary, error) {
			sc := campaigns[campaignID]
			rem := sc.campaign.BudgetAmount
			if sc.campaign.PaymentExempt {
				rem = 0
			}
			return &services.CampaignFundingSummary{
				PaymentExempt:   sc.campaign.PaymentExempt,
				CampaignID:      campaignID,
				BudgetAmount:    sc.campaign.BudgetAmount,
				TotalPaidAmount: 0,
				RemainingAmount: rem,
				Currency:        sc.campaign.Currency,
				IsFullyFunded:   sc.campaign.PaymentExempt,
				PlanIsActive:    true,
				CampaignStatus:  sc.campaign.Status,
			}, nil
		},
	}

	adminSvc := &fakeAdminAdsService{
		approveCampaignFn: func(ctx context.Context, actorUserID int, id int64) (*models.AdCampaign, error) {
			sc := campaigns[id]
			sc.campaign.Status = models.CampaignStatusApproved
			c := sc.campaign
			return &c, nil
		},
		approveCreativeFn: func(ctx context.Context, actorUserID int, id int64) (*models.AdCreative, error) {
			for _, sc := range campaigns {
				if sc.creative != nil && sc.creative.ID == id {
					sc.creative.ModerationStatus = models.ModerationApproved
					return sc.creative, nil
				}
			}
			return nil, repository.ErrAdCreativeNotFound
		},
	}

	deliverySvc := &fakeAdDeliveryService{
		getEligibleAdsFn: func(ctx context.Context, placement string, excludeCampaignIDs []int64, limit int) (*models.AdDeliveryResponse, error) {
			var delivered []models.AdDeliveryItem
			for _, sc := range campaigns {
				if sc.campaign.Status == models.CampaignStatusActive && sc.creative != nil && sc.creative.ModerationStatus == models.ModerationApproved {
					delivered = append(delivered, models.AdDeliveryItem{
						AdID:           fmt.Sprintf("ad_%d_%d", sc.campaign.ID, sc.creative.ID),
						CampaignID:     sc.campaign.ID,
						CreativeID:     sc.creative.ID,
						PlacementID:    2,
						Placement:      placement,
						Name:           sc.creative.Name,
						MediaType:      sc.creative.MediaType,
						MIMEType:       sc.creative.MIMEType,
						MediaURL:       sc.creative.PublicURL,
						DestinationURL: sc.creative.DestinationURL,
					})
				}
			}
			return &models.AdDeliveryResponse{Placement: placement, Ads: delivered}, nil
		},
	}

	adsH := NewAdsHandler(adsSvc)
	payH := NewAdsPaymentHandler(paySvc)
	adminH := NewAdminAdsHandler(adminSvc)
	deliveryH := NewAdDeliveryHandler(deliverySvc)

	uploadVoiceMP3 := func(userID int, campaignID int64) {
		var body bytes.Buffer
		w := multipart.NewWriter(&body)
		part, err := w.CreateFormFile("file", "voice_spot.mp3")
		if err != nil {
			t.Fatal(err)
		}
		_, _ = part.Write([]byte("ID3\x04\x00\x00\x00\x00\x00\x00testmp3audio"))
		_ = w.WriteField("name", "Voice Spot")
		_ = w.WriteField("destination_url", "https://salemx.com.ng/promo")
		_ = w.Close()

		req := httptest.NewRequest("POST", fmt.Sprintf("/api/v1/ads/campaigns/%d/creatives/upload", campaignID), &body)
		req.SetPathValue("id", fmt.Sprintf("%d", campaignID))
		req.Header.Set("Content-Type", w.FormDataContentType())
		req = req.WithContext(middleware.WithUserID(req.Context(), userID))
		rec := httptest.NewRecorder()
		adsH.UploadCreative(rec, req)
		if rec.Code != http.StatusCreated {
			t.Fatalf("upload creative status=%d body=%s", rec.Code, rec.Body.String())
		}
	}

	// --- 1. SUPER_ADMIN workflow (userID=1): zero Paystack payment needed ---
	reqSA := httptest.NewRequest("POST", "/api/v1/ads/campaigns", strings.NewReader(`{"name":"SA Voice Campaign","objective":"brand_awareness","budget_amount":2500000,"currency":"NGN","placement_ids":[2]}`))
	reqSA = reqSA.WithContext(middleware.WithUserID(reqSA.Context(), 1))
	recSA := httptest.NewRecorder()
	adsH.CreateCampaign(recSA, reqSA)
	if recSA.Code != http.StatusCreated {
		t.Fatalf("SA create status=%d body=%s", recSA.Code, recSA.Body.String())
	}
	var saCreated models.AdCampaignWithDetails
	if err := json.Unmarshal(recSA.Body.Bytes(), &saCreated); err != nil {
		t.Fatal(err)
	}
	if !saCreated.PaymentExempt {
		t.Fatal("expected SUPER_ADMIN campaign to have payment_exempt=true")
	}

	uploadVoiceMP3(1, saCreated.ID)

	// Submit campaign
	subSA := httptest.NewRequest("POST", fmt.Sprintf("/api/v1/ads/campaigns/%d/submit", saCreated.ID), nil)
	subSA.SetPathValue("id", fmt.Sprintf("%d", saCreated.ID))
	subSA = subSA.WithContext(middleware.WithUserID(subSA.Context(), 1))
	recSubSA := httptest.NewRecorder()
	adsH.SubmitCampaign(recSubSA, subSA)
	if recSubSA.Code != http.StatusOK {
		t.Fatalf("SA submit failed: %d %s", recSubSA.Code, recSubSA.Body.String())
	}

	// Admin approve campaign & MP3 creative
	appCamp := httptest.NewRequest("POST", fmt.Sprintf("/api/v1/admin/advertising/campaigns/%d/approve", saCreated.ID), nil)
	appCamp.SetPathValue("id", fmt.Sprintf("%d", saCreated.ID))
	appCamp = withAdminContext(appCamp, 1, models.PlatformRoleSuperAdmin)
	recAppCamp := httptest.NewRecorder()
	adminH.ApproveCampaign(recAppCamp, appCamp)
	if recAppCamp.Code != http.StatusOK {
		t.Fatalf("admin approve campaign failed: %d", recAppCamp.Code)
	}

	crID := campaigns[saCreated.ID].creative.ID
	appCr := httptest.NewRequest("POST", fmt.Sprintf("/api/v1/admin/advertising/creatives/%d/approve", crID), nil)
	appCr.SetPathValue("id", fmt.Sprintf("%d", crID))
	appCr = withAdminContext(appCr, 1, models.PlatformRoleSuperAdmin)
	recAppCr := httptest.NewRecorder()
	adminH.ApproveCreative(recAppCr, appCr)
	if recAppCr.Code != http.StatusOK {
		t.Fatalf("admin approve creative failed: %d", recAppCr.Code)
	}

	// Paystack checkout is blocked on payment-exempt campaign
	chkSA := httptest.NewRequest("POST", fmt.Sprintf("/api/v1/ads/campaigns/%d/checkout", saCreated.ID), nil)
	chkSA.SetPathValue("id", fmt.Sprintf("%d", saCreated.ID))
	chkSA = chkSA.WithContext(middleware.WithUserID(chkSA.Context(), 1))
	recChkSA := httptest.NewRecorder()
	payH.InitializeCheckout(recChkSA, chkSA)
	if recChkSA.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 CAMPAIGN_NOT_PAYABLE for exempt checkout, got %d", recChkSA.Code)
	}

	// Funding summary reports exempt & 0 due
	fndSA := httptest.NewRequest("GET", fmt.Sprintf("/api/v1/ads/campaigns/%d/funding", saCreated.ID), nil)
	fndSA.SetPathValue("id", fmt.Sprintf("%d", saCreated.ID))
	fndSA = fndSA.WithContext(middleware.WithUserID(fndSA.Context(), 1))
	recFndSA := httptest.NewRecorder()
	payH.GetCampaignFunding(recFndSA, fndSA)
	var fundSA services.CampaignFundingSummary
	_ = json.Unmarshal(recFndSA.Body.Bytes(), &fundSA)
	if !fundSA.PaymentExempt || !fundSA.IsFullyFunded || fundSA.RemainingAmount != 0 {
		t.Fatalf("unexpected SA funding summary: %+v", fundSA)
	}

	// Activate SA campaign with zero payments -> 200 OK
	actSA := httptest.NewRequest("POST", fmt.Sprintf("/api/v1/ads/campaigns/%d/activate", saCreated.ID), nil)
	actSA.SetPathValue("id", fmt.Sprintf("%d", saCreated.ID))
	actSA = actSA.WithContext(middleware.WithUserID(actSA.Context(), 1))
	recActSA := httptest.NewRecorder()
	adsH.ActivateCampaign(recActSA, actSA)
	if recActSA.Code != http.StatusOK {
		t.Fatalf("expected SA activation 200 OK, got %d: %s", recActSA.Code, recActSA.Body.String())
	}

	// Verify music_audio_interstitial delivers the approved MP3 voice ad
	delReq := httptest.NewRequest("GET", "/api/v1/ads/delivery?placement=music_audio_interstitial", nil)
	delRec := httptest.NewRecorder()
	deliveryH.GetDelivery(delRec, delReq)
	if delRec.Code != http.StatusOK || !strings.Contains(delRec.Body.String(), "voice-ad.mp3") {
		t.Fatalf("expected approved voice ad delivery, got %d: %s", delRec.Code, delRec.Body.String())
	}

	// --- 2. Regular Advertiser workflow (userID=2): unpaid activation blocked ---
	reqReg := httptest.NewRequest("POST", "/api/v1/ads/campaigns", strings.NewReader(`{"name":"Regular Voice Campaign","objective":"brand_awareness","budget_amount":2500000,"currency":"NGN","placement_ids":[2]}`))
	reqReg = reqReg.WithContext(middleware.WithUserID(reqReg.Context(), 2))
	recReg := httptest.NewRecorder()
	adsH.CreateCampaign(recReg, reqReg)
	var regCreated models.AdCampaignWithDetails
	_ = json.Unmarshal(recReg.Body.Bytes(), &regCreated)
	if regCreated.PaymentExempt {
		t.Fatal("regular advertiser campaign must NOT have payment_exempt=true")
	}

	uploadVoiceMP3(2, regCreated.ID)
	campaigns[regCreated.ID].campaign.Status = models.CampaignStatusApproved
	campaigns[regCreated.ID].creative.ModerationStatus = models.ModerationApproved

	actReg := httptest.NewRequest("POST", fmt.Sprintf("/api/v1/ads/campaigns/%d/activate", regCreated.ID), nil)
	actReg.SetPathValue("id", fmt.Sprintf("%d", regCreated.ID))
	actReg = actReg.WithContext(middleware.WithUserID(actReg.Context(), 2))
	recActReg := httptest.NewRecorder()
	adsH.ActivateCampaign(recActReg, actReg)
	if recActReg.Code != http.StatusConflict {
		t.Fatalf("expected 409 Conflict when activating unpaid regular campaign, got %d: %s", recActReg.Code, recActReg.Body.String())
	}

	// Regular advertiser checkout still works normally
	chkReg := httptest.NewRequest("POST", fmt.Sprintf("/api/v1/ads/campaigns/%d/checkout", regCreated.ID), nil)
	chkReg.SetPathValue("id", fmt.Sprintf("%d", regCreated.ID))
	chkReg = chkReg.WithContext(middleware.WithUserID(chkReg.Context(), 2))
	recChkReg := httptest.NewRecorder()
	payH.InitializeCheckout(recChkReg, chkReg)
	if recChkReg.Code != http.StatusOK {
		t.Fatalf("expected 200 OK for regular advertiser checkout, got %d: %s", recChkReg.Code, recChkReg.Body.String())
	}
}

