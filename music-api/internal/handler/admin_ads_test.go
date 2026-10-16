package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/repository"
	"music-api/internal/services"
)

type fakeAdminAdsService struct {
	getOverviewFn      func(ctx context.Context) (*models.AdminAdOverview, error)
	listPlansFn        func(ctx context.Context) ([]models.AdvertisingPlan, error)
	getPlanFn          func(ctx context.Context, id int64) (*models.AdvertisingPlan, error)
	createPlanFn       func(ctx context.Context, actor services.AdminActor, input models.CreateAdvertisingPlanInput) (*models.AdvertisingPlan, error)
	updatePlanFn       func(ctx context.Context, actor services.AdminActor, id int64, input models.UpdateAdvertisingPlanInput) (*models.AdvertisingPlan, error)
	setPlanActiveFn    func(ctx context.Context, actorUserID int, id int64, isActive bool) (*models.AdvertisingPlan, error)
	deletePlanFn       func(ctx context.Context, actorUserID int, id int64) error
	listCampaignsFn    func(ctx context.Context, status string, search string, limit, offset int) ([]models.AdminCampaignSummary, int, error)
	approveCampaignFn  func(ctx context.Context, actorUserID int, id int64) (*models.AdCampaign, error)
	rejectCampaignFn   func(ctx context.Context, actorUserID int, id int64, reason string) (*models.AdCampaign, error)
	pauseCampaignFn    func(ctx context.Context, actorUserID int, id int64) (*models.AdCampaign, error)
	listCreativesFn    func(ctx context.Context, status string, limit, offset int) ([]models.AdminCreativeSummary, int, error)
	approveCreativeFn  func(ctx context.Context, actorUserID int, id int64) (*models.AdCreative, error)
	rejectCreativeFn   func(ctx context.Context, actorUserID int, id int64, reason string) (*models.AdCreative, error)
	listPlacementsFn   func(ctx context.Context) ([]models.AdPlacement, error)
	setPlacementActFn  func(ctx context.Context, actorUserID int, id int64, isActive bool) (*models.AdPlacement, error)
	listPaymentsFn     func(ctx context.Context, status string, limit, offset int) ([]models.AdminPaymentSummary, int, error)
}

func (f *fakeAdminAdsService) GetOverview(ctx context.Context) (*models.AdminAdOverview, error) {
	if f.getOverviewFn != nil {
		return f.getOverviewFn(ctx)
	}
	return &models.AdminAdOverview{
		TotalAdvertisers:  10,
		TotalCampaigns:    25,
		PendingCampaigns:  3,
		ActiveCampaigns:   12,
		TotalRevenueMinor: 45000000,
		PendingPayments:   2,
		ApprovedCreatives: 18,
		RejectedCreatives: 1,
		GeneratedAt:       time.Now().UTC(),
	}, nil
}

func (f *fakeAdminAdsService) ListPlans(ctx context.Context) ([]models.AdvertisingPlan, error) {
	if f.listPlansFn != nil {
		return f.listPlansFn(ctx)
	}
	return []models.AdvertisingPlan{
		{ID: 1, Name: "Starter Spotlight", Slug: "starter-spotlight", PriceAmount: 2500000, Currency: "NGN", DurationDays: 7, IsActive: false, IsFeatured: false, SortOrder: 1},
		{ID: 2, Name: "Growth Momentum", Slug: "growth-momentum", PriceAmount: 7500000, Currency: "NGN", DurationDays: 14, IsActive: true, IsFeatured: true, SortOrder: 2},
	}, nil
}

func (f *fakeAdminAdsService) GetPlan(ctx context.Context, id int64) (*models.AdvertisingPlan, error) {
	if f.getPlanFn != nil {
		return f.getPlanFn(ctx, id)
	}
	return &models.AdvertisingPlan{ID: id, Name: "Plan " + string(rune(id)), PriceAmount: 2500000, Currency: "NGN"}, nil
}

func (f *fakeAdminAdsService) CreatePlan(ctx context.Context, actor services.AdminActor, input models.CreateAdvertisingPlanInput) (*models.AdvertisingPlan, error) {
	if f.createPlanFn != nil {
		return f.createPlanFn(ctx, actor, input)
	}
	return &models.AdvertisingPlan{
		ID:           99,
		Name:         input.Name,
		Slug:         input.Slug,
		PriceAmount:  input.PriceAmount,
		Currency:     input.Currency,
		DurationDays: input.DurationDays,
		IsActive:     input.IsActive,
		IsFeatured:   input.IsFeatured,
		SortOrder:    input.SortOrder,
	}, nil
}

func (f *fakeAdminAdsService) UpdatePlan(ctx context.Context, actor services.AdminActor, id int64, input models.UpdateAdvertisingPlanInput) (*models.AdvertisingPlan, error) {
	if f.updatePlanFn != nil {
		return f.updatePlanFn(ctx, actor, id, input)
	}
	name := "Updated Plan"
	if input.Name != nil {
		name = *input.Name
	}
	return &models.AdvertisingPlan{ID: id, Name: name, PriceAmount: 5000000, Currency: "NGN"}, nil
}

func (f *fakeAdminAdsService) SetPlanActive(ctx context.Context, actorUserID int, id int64, isActive bool) (*models.AdvertisingPlan, error) {
	if f.setPlanActiveFn != nil {
		return f.setPlanActiveFn(ctx, actorUserID, id, isActive)
	}
	return &models.AdvertisingPlan{ID: id, Name: "Plan", IsActive: isActive}, nil
}

func (f *fakeAdminAdsService) DeletePlan(ctx context.Context, actorUserID int, id int64) error {
	if f.deletePlanFn != nil {
		return f.deletePlanFn(ctx, actorUserID, id)
	}
	return nil
}

func (f *fakeAdminAdsService) ListCampaigns(ctx context.Context, status string, search string, limit, offset int) ([]models.AdminCampaignSummary, int, error) {
	if f.listCampaignsFn != nil {
		return f.listCampaignsFn(ctx, status, search, limit, offset)
	}
	return []models.AdminCampaignSummary{
		{
			AdCampaign:      models.AdCampaign{ID: 10, AdvertiserID: 1, Name: "Test Campaign", Status: "pending_review", BudgetAmount: 2500000, Currency: "NGN"},
			AdvertiserName:  "Test Advertiser",
			AdvertiserEmail: "adv@example.com",
			TotalPaidAmount: 2500000,
		},
	}, 1, nil
}

func (f *fakeAdminAdsService) ApproveCampaign(ctx context.Context, actorUserID int, id int64) (*models.AdCampaign, error) {
	if f.approveCampaignFn != nil {
		return f.approveCampaignFn(ctx, actorUserID, id)
	}
	return &models.AdCampaign{ID: id, Status: models.CampaignStatusApproved}, nil
}

func (f *fakeAdminAdsService) RejectCampaign(ctx context.Context, actorUserID int, id int64, reason string) (*models.AdCampaign, error) {
	if f.rejectCampaignFn != nil {
		return f.rejectCampaignFn(ctx, actorUserID, id, reason)
	}
	return &models.AdCampaign{ID: id, Status: models.CampaignStatusRejected, RejectionReason: &reason}, nil
}

func (f *fakeAdminAdsService) PauseCampaign(ctx context.Context, actorUserID int, id int64) (*models.AdCampaign, error) {
	if f.pauseCampaignFn != nil {
		return f.pauseCampaignFn(ctx, actorUserID, id)
	}
	return &models.AdCampaign{ID: id, Status: models.CampaignStatusPaused}, nil
}

func (f *fakeAdminAdsService) ListCreatives(ctx context.Context, status string, limit, offset int) ([]models.AdminCreativeSummary, int, error) {
	if f.listCreativesFn != nil {
		return f.listCreativesFn(ctx, status, limit, offset)
	}
	return []models.AdminCreativeSummary{
		{
			AdCreative:     models.AdCreative{ID: 5, CampaignID: 10, Name: "Banner 1", ModerationStatus: "pending"},
			CampaignName:   "Test Campaign",
			AdvertiserName: "Test Advertiser",
		},
	}, 1, nil
}

func (f *fakeAdminAdsService) ApproveCreative(ctx context.Context, actorUserID int, id int64) (*models.AdCreative, error) {
	if f.approveCreativeFn != nil {
		return f.approveCreativeFn(ctx, actorUserID, id)
	}
	return &models.AdCreative{ID: id, ModerationStatus: "approved"}, nil
}

func (f *fakeAdminAdsService) RejectCreative(ctx context.Context, actorUserID int, id int64, reason string) (*models.AdCreative, error) {
	if f.rejectCreativeFn != nil {
		return f.rejectCreativeFn(ctx, actorUserID, id, reason)
	}
	return &models.AdCreative{ID: id, ModerationStatus: "rejected", ModerationReason: &reason}, nil
}

func (f *fakeAdminAdsService) ListPlacements(ctx context.Context) ([]models.AdPlacement, error) {
	if f.listPlacementsFn != nil {
		return f.listPlacementsFn(ctx)
	}
	return []models.AdPlacement{
		{ID: 1, Name: "Music Feed Banner", Identifier: "music_feed_banner", Location: "music", IsActive: true},
	}, nil
}

func (f *fakeAdminAdsService) SetPlacementActive(ctx context.Context, actorUserID int, id int64, isActive bool) (*models.AdPlacement, error) {
	if f.setPlacementActFn != nil {
		return f.setPlacementActFn(ctx, actorUserID, id, isActive)
	}
	return &models.AdPlacement{ID: id, Name: "Placement", IsActive: isActive}, nil
}

func (f *fakeAdminAdsService) ListPayments(ctx context.Context, status string, limit, offset int) ([]models.AdminPaymentSummary, int, error) {
	if f.listPaymentsFn != nil {
		return f.listPaymentsFn(ctx, status, limit, offset)
	}
	return []models.AdminPaymentSummary{
		{
			AdPayment:       models.AdPayment{ID: 1, CampaignID: 10, Provider: "paystack", Reference: "ref-123", Amount: 2500000, Currency: "NGN", Status: "paid"},
			CampaignName:    "Test Campaign",
			AdvertiserName:  "Test Advertiser",
			AdvertiserEmail: "adv@example.com",
		},
	}, 1, nil
}

func withAdminContext(r *http.Request, userID int, role string) *http.Request {
	ctx := middleware.WithUserID(r.Context(), userID)
	ctx = middleware.WithPlatformRole(ctx, role)
	return r.WithContext(ctx)
}

func TestAdminAdsHandler_GetOverview(t *testing.T) {
	svc := &fakeAdminAdsService{}
	h := NewAdminAdsHandler(svc)

	req := httptest.NewRequest("GET", "/api/v1/admin/advertising/overview", nil)
	req = withAdminContext(req, 1, "ADMIN")
	rec := httptest.NewRecorder()

	h.GetOverview(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}

	var res models.AdminAdOverview
	if err := json.NewDecoder(rec.Body).Decode(&res); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}
	if res.TotalAdvertisers != 10 || res.TotalRevenueMinor != 45000000 {
		t.Errorf("unexpected overview stats: %+v", res)
	}
}

func TestAdminAdsHandler_PlansCRUD(t *testing.T) {
	svc := &fakeAdminAdsService{}
	h := NewAdminAdsHandler(svc)

	// 1. List Plans
	listReq := httptest.NewRequest("GET", "/api/v1/admin/advertising/plans", nil)
	listReq = withAdminContext(listReq, 1, "ADMIN")
	rec := httptest.NewRecorder()
	h.ListPlans(rec, listReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for ListPlans, got %d", rec.Code)
	}

	// 2. Create Plan - Success
	createBody, _ := json.Marshal(models.CreateAdvertisingPlanInput{
		Name:         "Custom Brand Booster",
		Slug:         "custom-brand-booster",
		PriceAmount:  5000000,
		Currency:     "NGN",
		DurationDays: 14,
		IsActive:     true,
		IsFeatured:   true,
		SortOrder:    4,
	})
	createReq := httptest.NewRequest("POST", "/api/v1/admin/advertising/plans", bytes.NewReader(createBody))
	createReq = withAdminContext(createReq, 1, models.PlatformRoleSuperAdmin)
	rec = httptest.NewRecorder()
	h.CreatePlan(rec, createReq)
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 for CreatePlan, got %d: %s", rec.Code, rec.Body.String())
	}

	// 3. Activate & Deactivate Plan
	actReq := httptest.NewRequest("POST", "/api/v1/admin/advertising/plans/99/activate", nil)
	actReq.SetPathValue("id", "99")
	actReq = withAdminContext(actReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.ActivatePlan(rec, actReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for ActivatePlan, got %d", rec.Code)
	}

	deactReq := httptest.NewRequest("POST", "/api/v1/admin/advertising/plans/99/deactivate", nil)
	deactReq.SetPathValue("id", "99")
	deactReq = withAdminContext(deactReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.DeactivatePlan(rec, deactReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for DeactivatePlan, got %d", rec.Code)
	}

	// 4. Delete Plan - Conflict when referenced by campaigns
	svc.deletePlanFn = func(ctx context.Context, actorUserID int, id int64) error {
		return repository.ErrPlanHasCampaigns
	}
	delReq := httptest.NewRequest("DELETE", "/api/v1/admin/advertising/plans/99", nil)
	delReq.SetPathValue("id", "99")
	delReq = withAdminContext(delReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.DeletePlan(rec, delReq)
	if rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 Conflict for DeletePlan with active campaigns, got %d: %s", rec.Code, rec.Body.String())
	}

	// 5. Delete Plan - Success
	svc.deletePlanFn = func(ctx context.Context, actorUserID int, id int64) error {
		return nil
	}
	delReq = httptest.NewRequest("DELETE", "/api/v1/admin/advertising/plans/99", nil)
	delReq.SetPathValue("id", "99")
	delReq = withAdminContext(delReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.DeletePlan(rec, delReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for DeletePlan without campaigns, got %d", rec.Code)
	}
}

func TestAdminAdsHandler_CampaignModeration(t *testing.T) {
	svc := &fakeAdminAdsService{}
	h := NewAdminAdsHandler(svc)

	// 1. List Campaigns
	listReq := httptest.NewRequest("GET", "/api/v1/admin/advertising/campaigns?status=pending_review", nil)
	listReq = withAdminContext(listReq, 1, "ADMIN")
	rec := httptest.NewRecorder()
	h.ListCampaigns(rec, listReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for ListCampaigns, got %d", rec.Code)
	}

	// 2. Approve Campaign
	appReq := httptest.NewRequest("POST", "/api/v1/admin/advertising/campaigns/10/approve", nil)
	appReq.SetPathValue("id", "10")
	appReq = withAdminContext(appReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.ApproveCampaign(rec, appReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for ApproveCampaign, got %d", rec.Code)
	}

	// 3. Reject Campaign - Blank Reason Should Return 400
	rejBlankBody, _ := json.Marshal(map[string]string{"reason": "  "})
	rejBlankReq := httptest.NewRequest("POST", "/api/v1/admin/advertising/campaigns/10/reject", bytes.NewReader(rejBlankBody))
	rejBlankReq.SetPathValue("id", "10")
	rejBlankReq = withAdminContext(rejBlankReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.RejectCampaign(rec, rejBlankReq)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for rejection with blank reason, got %d", rec.Code)
	}

	// 4. Reject Campaign - Valid Reason Should Return 200
	rejBody, _ := json.Marshal(map[string]string{"reason": "Uploaded artwork contains trademark violation."})
	rejReq := httptest.NewRequest("POST", "/api/v1/admin/advertising/campaigns/10/reject", bytes.NewReader(rejBody))
	rejReq.SetPathValue("id", "10")
	rejReq = withAdminContext(rejReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.RejectCampaign(rec, rejReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for RejectCampaign, got %d", rec.Code)
	}

	// 5. Pause Campaign
	pauseReq := httptest.NewRequest("POST", "/api/v1/admin/advertising/campaigns/10/pause", nil)
	pauseReq.SetPathValue("id", "10")
	pauseReq = withAdminContext(pauseReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.PauseCampaign(rec, pauseReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for PauseCampaign, got %d", rec.Code)
	}
}

func TestAdminAdsHandler_CreativeModeration(t *testing.T) {
	svc := &fakeAdminAdsService{}
	h := NewAdminAdsHandler(svc)

	// List Creatives
	listReq := httptest.NewRequest("GET", "/api/v1/admin/advertising/creatives", nil)
	listReq = withAdminContext(listReq, 1, "ADMIN")
	rec := httptest.NewRecorder()
	h.ListCreatives(rec, listReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for ListCreatives, got %d", rec.Code)
	}

	// Approve Creative
	appReq := httptest.NewRequest("POST", "/api/v1/admin/advertising/creatives/5/approve", nil)
	appReq.SetPathValue("id", "5")
	appReq = withAdminContext(appReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.ApproveCreative(rec, appReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for ApproveCreative, got %d", rec.Code)
	}

	// Reject Creative - Blank Reason Fails
	rejBlankBody, _ := json.Marshal(map[string]string{"reason": ""})
	rejBlankReq := httptest.NewRequest("POST", "/api/v1/admin/advertising/creatives/5/reject", bytes.NewReader(rejBlankBody))
	rejBlankReq.SetPathValue("id", "5")
	rejBlankReq = withAdminContext(rejBlankReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.RejectCreative(rec, rejBlankReq)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for creative rejection with blank reason, got %d", rec.Code)
	}

	// Reject Creative - Valid Reason
	rejBody, _ := json.Marshal(map[string]string{"reason": "Image resolution below minimum requirement."})
	rejReq := httptest.NewRequest("POST", "/api/v1/admin/advertising/creatives/5/reject", bytes.NewReader(rejBody))
	rejReq.SetPathValue("id", "5")
	rejReq = withAdminContext(rejReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.RejectCreative(rec, rejReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for RejectCreative, got %d", rec.Code)
	}
}

func TestAdminAdsHandler_PlacementsAndPayments(t *testing.T) {
	svc := &fakeAdminAdsService{}
	h := NewAdminAdsHandler(svc)

	// List Placements
	placReq := httptest.NewRequest("GET", "/api/v1/admin/advertising/placements", nil)
	placReq = withAdminContext(placReq, 1, "ADMIN")
	rec := httptest.NewRecorder()
	h.ListPlacements(rec, placReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for ListPlacements, got %d", rec.Code)
	}

	// Toggle Placement
	toggleBody, _ := json.Marshal(map[string]bool{"is_active": false})
	toggleReq := httptest.NewRequest("PATCH", "/api/v1/admin/advertising/placements/1", bytes.NewReader(toggleBody))
	toggleReq.SetPathValue("id", "1")
	toggleReq = withAdminContext(toggleReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.TogglePlacement(rec, toggleReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for TogglePlacement, got %d", rec.Code)
	}

	// List Payments
	payReq := httptest.NewRequest("GET", "/api/v1/admin/advertising/payments?status=paid", nil)
	payReq = withAdminContext(payReq, 1, "ADMIN")
	rec = httptest.NewRecorder()
	h.ListPayments(rec, payReq)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for ListPayments, got %d", rec.Code)
	}
}

func TestAdminAdsHandler_InternalErrorDoesNotLeak(t *testing.T) {
	svc := &fakeAdminAdsService{
		getOverviewFn: func(ctx context.Context) (*models.AdminAdOverview, error) {
			return nil, errors.New("pq: password authentication failed for user secret_db_user")
		},
	}
	h := NewAdminAdsHandler(svc)

	req := httptest.NewRequest("GET", "/api/v1/admin/advertising/overview", nil)
	req = withAdminContext(req, 1, "ADMIN")
	rec := httptest.NewRecorder()

	h.GetOverview(rec, req)
	if rec.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500, got %d", rec.Code)
	}

	var res ErrorResponse
	_ = json.NewDecoder(rec.Body).Decode(&res)
	if bytes.Contains(rec.Body.Bytes(), []byte("secret_db_user")) {
		t.Errorf("sensitive database credentials leaked in response: %s", rec.Body.String())
	}
	if res.Error.Message != "an unexpected server error occurred" {
		t.Errorf("expected generic error message, got: %s", res.Error.Message)
	}
	if res.Error.Code != "INTERNAL_ERROR" {
		t.Errorf("expected INTERNAL_ERROR code, got: %s", res.Error.Code)
	}
}

type fakeUserLookupForAdsTest struct {
	users map[int]models.User
}

func (f *fakeUserLookupForAdsTest) GetByID(ctx context.Context, id int) (models.User, error) {
	u, ok := f.users[id]
	if !ok {
		return models.User{}, errors.New("not found")
	}
	return u, nil
}

func TestAdminAdsHandler_AuthorizationSecurity(t *testing.T) {
	jwtSvc := services.NewJWTService("admin-test-jwt-secret-key-32-chars!")
	userRepo := &fakeUserLookupForAdsTest{
		users: map[int]models.User{
			1: {ID: 1, Email: "user@example.com", PlatformRole: "USER", EmailVerified: true},
			2: {ID: 2, Email: "admin@example.com", PlatformRole: "ADMIN", EmailVerified: true},
			3: {ID: 3, Email: "suspended@example.com", PlatformRole: "ADMIN", IsSuspended: true, EmailVerified: true},
		},
	}

	svc := &fakeAdminAdsService{}
	h := NewAdminAdsHandler(svc)

	guardedHandler := middleware.JWTAuth(jwtSvc, middleware.RequireAdmin(userRepo, http.HandlerFunc(h.GetOverview)))

	// Case 1: Unauthenticated (no token) -> 401
	req1 := httptest.NewRequest("GET", "/api/v1/admin/advertising/overview", nil)
	rec1 := httptest.NewRecorder()
	guardedHandler.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusUnauthorized {
		t.Errorf("expected 401 for unauthenticated request, got %d", rec1.Code)
	}

	// Case 2: Authenticated as normal non-admin user -> 403 Forbidden
	userToken, _ := jwtSvc.GenerateUserToken(1, "user@example.com")
	req2 := httptest.NewRequest("GET", "/api/v1/admin/advertising/overview", nil)
	req2.Header.Set("Authorization", "Bearer "+userToken)
	rec2 := httptest.NewRecorder()
	guardedHandler.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusForbidden {
		t.Errorf("expected 403 Forbidden for non-admin user, got %d: %s", rec2.Code, rec2.Body.String())
	}

	// Case 3: Suspended admin user -> 403 Forbidden
	suspToken, _ := jwtSvc.GenerateUserToken(3, "suspended@example.com")
	req3 := httptest.NewRequest("GET", "/api/v1/admin/advertising/overview", nil)
	req3.Header.Set("Authorization", "Bearer "+suspToken)
	rec3 := httptest.NewRecorder()
	guardedHandler.ServeHTTP(rec3, req3)
	if rec3.Code != http.StatusForbidden {
		t.Errorf("expected 403 Forbidden for suspended admin user, got %d: %s", rec3.Code, rec3.Body.String())
	}

	// Case 4: Authenticated as active admin user -> 200 OK
	adminToken, _ := jwtSvc.GenerateUserToken(2, "admin@example.com")
	req4 := httptest.NewRequest("GET", "/api/v1/admin/advertising/overview", nil)
	req4.Header.Set("Authorization", "Bearer "+adminToken)
	rec4 := httptest.NewRecorder()
	guardedHandler.ServeHTTP(rec4, req4)
	if rec4.Code != http.StatusOK {
		t.Errorf("expected 200 OK for active admin user, got %d: %s", rec4.Code, rec4.Body.String())
	}
}

func TestAdminAdsHandler_PriceEditAuthorization(t *testing.T) {
	svc := &fakeAdminAdsService{}
	h := NewAdminAdsHandler(svc)

	var lastActor services.AdminActor
	var lastInput models.UpdateAdvertisingPlanInput
	svc.updatePlanFn = func(ctx context.Context, actor services.AdminActor, id int64, input models.UpdateAdvertisingPlanInput) (*models.AdvertisingPlan, error) {
		lastActor = actor
		lastInput = input
		if input.PriceAmount != nil && *input.PriceAmount != 2500000 {
			if actor.PlatformRole != models.PlatformRoleSuperAdmin {
				return nil, services.ErrAdminInsufficientPrivilege
			}
		}
		return &models.AdvertisingPlan{ID: id, Name: "Updated", PriceAmount: *input.PriceAmount}, nil
	}

	// 1. Regular ADMIN tries to change price -> 403 Forbidden with SUPER_ADMIN_REQUIRED
	newPrice := int64(5000) // ₦50.00
	body, _ := json.Marshal(models.UpdateAdvertisingPlanInput{
		PriceAmount: &newPrice,
	})
	req := httptest.NewRequest("PATCH", "/api/v1/admin/advertising/plans/1", bytes.NewReader(body))
	req.SetPathValue("id", "1")
	req = withAdminContext(req, 10, "ADMIN")
	rec := httptest.NewRecorder()
	h.UpdatePlan(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for regular admin price edit, got %d: %s", rec.Code, rec.Body.String())
	}
	var errResp struct {
		Error struct {
			Code    string `json:"code"`
			Message string `json:"message"`
		} `json:"error"`
	}
	_ = json.NewDecoder(rec.Body).Decode(&errResp)
	if errResp.Error.Code != "SUPER_ADMIN_REQUIRED" {
		t.Errorf("expected error code SUPER_ADMIN_REQUIRED, got %s", errResp.Error.Code)
	}

	// 2. SUPER_ADMIN changes price -> 200 OK
	req = httptest.NewRequest("PATCH", "/api/v1/admin/advertising/plans/1", bytes.NewReader(body))
	req.SetPathValue("id", "1")
	req = withAdminContext(req, 1, models.PlatformRoleSuperAdmin)
	rec = httptest.NewRecorder()
	h.UpdatePlan(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 OK for super admin price edit, got %d: %s", rec.Code, rec.Body.String())
	}
	if lastActor.PlatformRole != models.PlatformRoleSuperAdmin {
		t.Errorf("expected actor platform role SUPER_ADMIN, got %s", lastActor.PlatformRole)
	}
	if *lastInput.PriceAmount != 5000 {
		t.Errorf("expected price_amount 5000, got %d", *lastInput.PriceAmount)
	}
}


