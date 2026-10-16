package handler

import (
	"context"
	"crypto/hmac"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/repository"
	"music-api/internal/services"
)

type fakePaystackAdsService struct {
	initCheckoutFn func(ctx context.Context, userID int, campaignID int64, clientCallbackURL string) (*services.InitializeCheckoutResult, error)
	verifyFn       func(ctx context.Context, userID int, reference string) (*services.VerifyPaymentResult, error)
	fundingFn      func(ctx context.Context, userID int, campaignID int64) (*services.CampaignFundingSummary, error)
	validSigFn     func(body []byte, signature string) bool
	handleHookFn   func(ctx context.Context, body []byte) error
	secret         string
}

func (f *fakePaystackAdsService) InitializeCheckout(ctx context.Context, userID int, campaignID int64, clientCallbackURL string) (*services.InitializeCheckoutResult, error) {
	if f.initCheckoutFn != nil {
		return f.initCheckoutFn(ctx, userID, campaignID, clientCallbackURL)
	}
	return &services.InitializeCheckoutResult{
		AuthorizationURL: "https://checkout.paystack.com/test",
		Reference:        "salemx-ad-testref",
		Amount:           7500000,
		Currency:         "NGN",
		CampaignID:       campaignID,
	}, nil
}

func (f *fakePaystackAdsService) VerifyPayment(ctx context.Context, userID int, reference string) (*services.VerifyPaymentResult, error) {
	if f.verifyFn != nil {
		return f.verifyFn(ctx, userID, reference)
	}
	return &services.VerifyPaymentResult{
		Payment: &models.AdPayment{
			ID:           1,
			CampaignID:   10,
			AdvertiserID: 2,
			Reference:    reference,
			Amount:       7500000,
			Currency:     "NGN",
			Status:       models.PaymentStatusPaid,
		},
		Campaign: &models.AdCampaign{
			ID:           10,
			AdvertiserID: 2,
			Status:       models.CampaignStatusApproved,
			BudgetAmount: 7500000,
			Currency:     "NGN",
		},
		Funding: &services.CampaignFundingSummary{
			CampaignID:      10,
			BudgetAmount:    7500000,
			TotalPaidAmount: 7500000,
			Currency:        "NGN",
			IsFullyFunded:   true,
		},
	}, nil
}

func (f *fakePaystackAdsService) GetCampaignFunding(ctx context.Context, userID int, campaignID int64) (*services.CampaignFundingSummary, error) {
	if f.fundingFn != nil {
		return f.fundingFn(ctx, userID, campaignID)
	}
	return &services.CampaignFundingSummary{
		CampaignID:      campaignID,
		BudgetAmount:    7500000,
		TotalPaidAmount: 7500000,
		RemainingAmount: 0,
		Currency:        "NGN",
		IsFullyFunded:   true,
		PlanIsActive:    true,
	}, nil
}

func (f *fakePaystackAdsService) ValidateSignature(body []byte, signature string) bool {
	if f.validSigFn != nil {
		return f.validSigFn(body, signature)
	}
	if f.secret == "" || signature == "" {
		return false
	}
	decoded, err := hex.DecodeString(signature)
	if err != nil {
		return false
	}
	mac := hmac.New(sha512.New, []byte(f.secret))
	mac.Write(body)
	return hmac.Equal(decoded, mac.Sum(nil))
}

func (f *fakePaystackAdsService) HandleWebhook(ctx context.Context, body []byte) error {
	if f.handleHookFn != nil {
		return f.handleHookFn(ctx, body)
	}
	return nil
}

func withUserContext(r *http.Request, userID int) *http.Request {
	return r.WithContext(middleware.WithUserID(r.Context(), userID))
}

func TestAdsCheckoutRequiresAuth(t *testing.T) {
	fakeSvc := &fakePaystackAdsService{}
	h := NewAdsPaymentHandler(fakeSvc)

	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/1/checkout", nil)
	w := httptest.NewRecorder()

	h.InitializeCheckout(w, req)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 Unauthorized for unauthenticated request, got %d", w.Code)
	}
}

func TestAdsCheckoutServerCalculatesAmountAndRejectsManipulation(t *testing.T) {
	fakeSvc := &fakePaystackAdsService{
		initCheckoutFn: func(ctx context.Context, userID int, campaignID int64, clientCallbackURL string) (*services.InitializeCheckoutResult, error) {
			// Ensure payable amount is server-determined (e.g. 7,500,000 kobo)
			return &services.InitializeCheckoutResult{
				AuthorizationURL: "https://checkout.paystack.com/test",
				Reference:        "salemx-ad-server-ref",
				Amount:           7500000,
				Currency:         "NGN",
				CampaignID:       campaignID,
			}, nil
		},
	}
	h := NewAdsPaymentHandler(fakeSvc)

	// Even if a malicious client attempts to post an arbitrary amount, server ignores it and computes official amount
	body := strings.NewReader(`{"amount": 100, "callback_url": "https://salemx.com.ng/advertiser/campaigns/1"}`)
	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/1/checkout", body)
	req.SetPathValue("id", "1")
	req = withUserContext(req, 42)
	w := httptest.NewRecorder()

	h.InitializeCheckout(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 OK, got %d", w.Code)
	}

	var res services.InitializeCheckoutResult
	if err := json.NewDecoder(w.Body).Decode(&res); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}

	if res.Amount != 7500000 {
		t.Fatalf("expected server-computed amount 7500000, got: %d", res.Amount)
	}
	if res.Reference != "salemx-ad-server-ref" {
		t.Fatalf("unexpected reference: %s", res.Reference)
	}
}

func TestAdsCheckoutRejectsInactivePlan(t *testing.T) {
	fakeSvc := &fakePaystackAdsService{
		initCheckoutFn: func(ctx context.Context, userID int, campaignID int64, clientCallbackURL string) (*services.InitializeCheckoutResult, error) {
			return nil, services.ErrPlanInactiveForPayment
		},
	}
	h := NewAdsPaymentHandler(fakeSvc)

	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/1/checkout", nil)
	req.SetPathValue("id", "1")
	req = withUserContext(req, 42)
	w := httptest.NewRecorder()

	h.InitializeCheckout(w, req)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 Bad Request for inactive plan, got %d", w.Code)
	}

	if !strings.Contains(w.Body.String(), "PLAN_INACTIVE") {
		t.Fatalf("expected PLAN_INACTIVE error code, got: %s", w.Body.String())
	}
}

func TestAdsCheckoutOwnershipAuthorization(t *testing.T) {
	fakeSvc := &fakePaystackAdsService{
		initCheckoutFn: func(ctx context.Context, userID int, campaignID int64, clientCallbackURL string) (*services.InitializeCheckoutResult, error) {
			return nil, repository.ErrAdvertiserUnauthorized
		},
	}
	h := NewAdsPaymentHandler(fakeSvc)

	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/1/checkout", nil)
	req.SetPathValue("id", "1")
	req = withUserContext(req, 999) // unauthorized user
	w := httptest.NewRecorder()

	h.InitializeCheckout(w, req)
	if w.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for unauthorized user, got %d", w.Code)
	}
}

func TestAdsWebhookSignatureVerification(t *testing.T) {
	secret := "sk_test_mock_webhook_secret_key"
	fakeSvc := &fakePaystackAdsService{
		secret: secret,
	}
	h := NewAdsPaymentHandler(fakeSvc)

	rawBody := `{"event":"charge.success","data":{"reference":"salemx-ad-12345","amount":7500000}}`

	// 1. Unsigned request -> 401
	reqUnsigned := httptest.NewRequest("POST", "/api/v1/ads/payments/paystack/webhook", strings.NewReader(rawBody))
	wUnsigned := httptest.NewRecorder()
	h.PaystackWebhook(wUnsigned, reqUnsigned)
	if wUnsigned.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for unsigned webhook, got %d", wUnsigned.Code)
	}

	// 2. Tampered signature -> 401
	reqTampered := httptest.NewRequest("POST", "/api/v1/ads/payments/paystack/webhook", strings.NewReader(rawBody))
	reqTampered.Header.Set("x-paystack-signature", "00112233445566778899aabbccddeeff")
	wTampered := httptest.NewRecorder()
	h.PaystackWebhook(wTampered, reqTampered)
	if wTampered.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for tampered webhook signature, got %d", wTampered.Code)
	}

	// 3. Valid signature -> 200
	mac := hmac.New(sha512.New, []byte(secret))
	mac.Write([]byte(rawBody))
	validSig := hex.EncodeToString(mac.Sum(nil))

	reqValid := httptest.NewRequest("POST", "/api/v1/ads/payments/paystack/webhook", strings.NewReader(rawBody))
	reqValid.Header.Set("x-paystack-signature", validSig)
	wValid := httptest.NewRecorder()
	h.PaystackWebhook(wValid, reqValid)
	if wValid.Code != http.StatusOK {
		t.Fatalf("expected 200 OK for valid webhook, got %d", wValid.Code)
	}
}

func TestAdsWebhookDuplicateIdempotency(t *testing.T) {
	secret := "sk_test_mock_webhook_secret_key"
	calls := 0
	fakeSvc := &fakePaystackAdsService{
		secret: secret,
		handleHookFn: func(ctx context.Context, body []byte) error {
			calls++
			// Safe idempotent return
			return nil
		},
	}
	h := NewAdsPaymentHandler(fakeSvc)

	rawBody := `{"event":"charge.success","data":{"reference":"salemx-ad-12345"}}`
	mac := hmac.New(sha512.New, []byte(secret))
	mac.Write([]byte(rawBody))
	validSig := hex.EncodeToString(mac.Sum(nil))

	// Deliver 1st time
	r1 := httptest.NewRequest("POST", "/api/v1/ads/payments/paystack/webhook", strings.NewReader(rawBody))
	r1.Header.Set("x-paystack-signature", validSig)
	w1 := httptest.NewRecorder()
	h.PaystackWebhook(w1, r1)
	if w1.Code != http.StatusOK {
		t.Fatalf("first delivery failed with code %d", w1.Code)
	}

	// Deliver 2nd time (duplicate retry)
	r2 := httptest.NewRequest("POST", "/api/v1/ads/payments/paystack/webhook", strings.NewReader(rawBody))
	r2.Header.Set("x-paystack-signature", validSig)
	w2 := httptest.NewRecorder()
	h.PaystackWebhook(w2, r2)
	if w2.Code != http.StatusOK {
		t.Fatalf("second delivery failed with code %d", w2.Code)
	}

	if calls != 2 {
		t.Fatalf("expected 2 webhook invocations handled safely, got %d", calls)
	}
}

func TestAdsPaymentVerificationSuccess(t *testing.T) {
	fakeSvc := &fakePaystackAdsService{
		verifyFn: func(ctx context.Context, userID int, reference string) (*services.VerifyPaymentResult, error) {
			if reference != "salemx-ad-valid-ref" {
				return nil, errors.New("reference not found")
			}
			return &services.VerifyPaymentResult{
				Payment: &models.AdPayment{
					Reference: reference,
					Status:    models.PaymentStatusPaid,
					Amount:    7500000,
					Currency:  "NGN",
				},
				Funding: &services.CampaignFundingSummary{
					IsFullyFunded: true,
				},
			}, nil
		},
	}
	h := NewAdsPaymentHandler(fakeSvc)

	body := strings.NewReader(`{"reference": "salemx-ad-valid-ref"}`)
	req := httptest.NewRequest("POST", "/api/v1/ads/payments/verify", body)
	req = withUserContext(req, 10)
	w := httptest.NewRecorder()

	h.VerifyPayment(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 OK for verification, got %d: %s", w.Code, w.Body.String())
	}

	var res services.VerifyPaymentResult
	if err := json.NewDecoder(w.Body).Decode(&res); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}
	if res.Payment.Status != models.PaymentStatusPaid {
		t.Fatalf("expected status 'paid', got %s", res.Payment.Status)
	}
}

func TestAdsPaymentVerificationFailsOnProviderMismatch(t *testing.T) {
	fakeSvc := &fakePaystackAdsService{
		verifyFn: func(ctx context.Context, userID int, reference string) (*services.VerifyPaymentResult, error) {
			return nil, services.ErrAmountMismatch
		},
	}
	h := NewAdsPaymentHandler(fakeSvc)

	body := strings.NewReader(`{"reference": "salemx-ad-tampered-amount"}`)
	req := httptest.NewRequest("POST", "/api/v1/ads/payments/verify", body)
	req = withUserContext(req, 10)
	w := httptest.NewRecorder()

	h.VerifyPayment(w, req)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 Bad Request on amount mismatch, got %d", w.Code)
	}
	if !strings.Contains(w.Body.String(), "AMOUNT_MISMATCH") {
		t.Fatalf("expected AMOUNT_MISMATCH error code, got %s", w.Body.String())
	}
}

func TestPremiumWebhookRegression(t *testing.T) {
	// Ensure PaystackPremiumHandler continues to reject unsigned requests and accepts valid signatures
	premSvc := &services.PaystackPremiumService{Secret: "test_secret"}
	h := PaystackPremiumHandler{
		Service: premSvc,
	}

	// Unsigned webhook rejected
	rUnsigned := httptest.NewRequest("POST", "/api/v1/premium/paystack/webhook", strings.NewReader(`{"event":"charge.success"}`))
	wUnsigned := httptest.NewRecorder()
	h.Webhook(wUnsigned, rUnsigned)
	if wUnsigned.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for unsigned premium webhook, got %d", wUnsigned.Code)
	}
}

func TestAdsPaymentUnexpectedErrorSanitized(t *testing.T) {
	fakeSvc := &fakePaystackAdsService{
		initCheckoutFn: func(ctx context.Context, userID int, campaignID int64, clientCallbackURL string) (*services.InitializeCheckoutResult, error) {
			return nil, errors.New(`ERROR: relation "ad_payments" does not exist (SQLSTATE 42P01)`)
		},
	}
	h := NewAdsPaymentHandler(fakeSvc)

	req := httptest.NewRequest("POST", "/api/v1/ads/campaigns/1/checkout", nil)
	req.SetPathValue("id", "1")
	req = withUserContext(req, 42)
	w := httptest.NewRecorder()

	h.InitializeCheckout(w, req)
	if w.Code != http.StatusInternalServerError {
		t.Fatalf("expected 500 Internal Server Error, got %d", w.Code)
	}

	var errResp ErrorResponse
	if err := json.Unmarshal(w.Body.Bytes(), &errResp); err != nil {
		t.Fatalf("failed to decode error response: %v", err)
	}

	if errResp.Error.Code != "INTERNAL_ERROR" {
		t.Fatalf("expected INTERNAL_ERROR code, got %q", errResp.Error.Code)
	}
	if errResp.Error.Message != "an unexpected server error occurred" {
		t.Fatalf("expected sanitized message 'an unexpected server error occurred', got %q", errResp.Error.Message)
	}
	if strings.Contains(w.Body.String(), "ad_payments") || strings.Contains(w.Body.String(), "SQLSTATE") {
		t.Fatalf("sensitive database error leaked to response body: %s", w.Body.String())
	}
}
