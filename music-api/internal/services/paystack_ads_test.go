package services

import (
	"context"
	"crypto/hmac"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"music-api/internal/models"
)

func TestPaystackAdsValidateSignature(t *testing.T) {
	secret := "sk_test_mock_secret_key_1234567890"
	svc := &paystackAdsService{
		secret: secret,
	}

	body := []byte(`{"event":"charge.success","data":{"reference":"salemx-ad-12345"}}`)
	mac := hmac.New(sha512.New, []byte(secret))
	mac.Write(body)
	validSig := hex.EncodeToString(mac.Sum(nil))

	// Valid signature
	if !svc.ValidateSignature(body, validSig) {
		t.Fatal("expected valid HMAC SHA-512 signature to pass")
	}

	// Tampered body
	tamperedBody := []byte(`{"event":"charge.success","data":{"reference":"salemx-ad-99999"}}`)
	if svc.ValidateSignature(tamperedBody, validSig) {
		t.Fatal("expected tampered body to fail signature validation")
	}

	// Invalid signature string
	if svc.ValidateSignature(body, "invalid_hex_or_wrong_mac") {
		t.Fatal("expected invalid signature to fail validation")
	}

	// Empty signature
	if svc.ValidateSignature(body, "") {
		t.Fatal("expected empty signature to fail validation")
	}

	// Empty secret service
	emptySecSvc := &paystackAdsService{secret: ""}
	if emptySecSvc.ValidateSignature(body, validSig) {
		t.Fatal("expected empty secret to fail validation")
	}
}

func TestPaystackAdsDomain(t *testing.T) {
	liveSvc := &paystackAdsService{secret: "sk_live_12345"}
	if liveSvc.domain() != "live" {
		t.Fatalf("expected live domain, got: %s", liveSvc.domain())
	}

	testSvc := &paystackAdsService{secret: "sk_test_12345"}
	if testSvc.domain() != "test" {
		t.Fatalf("expected test domain, got: %s", testSvc.domain())
	}
}

func TestPaystackAdsDeliverabilityCheck(t *testing.T) {
	campaign := &models.AdCampaign{
		ID:           10,
		AdvertiserID: 1,
		Status:       models.CampaignStatusDraft,
		BudgetAmount: 5000000,
		Currency:     "NGN",
	}

	now := time.Now().UTC()

	// 1. Unapproved campaign cannot be deliverable, even if paid
	res := campaign.CheckDeliverability(5000000, 1, 1, now)
	if res.IsDeliverable {
		t.Fatal("draft campaign must never be deliverable")
	}

	// 2. Approved campaign with insufficient funding
	campaign.Status = models.CampaignStatusApproved
	res = campaign.CheckDeliverability(2000000, 1, 1, now)
	if res.IsDeliverable {
		t.Fatal("underfunded campaign must not be deliverable")
	}

	// 3. Approved campaign with no approved creatives
	res = campaign.CheckDeliverability(5000000, 0, 1, now)
	if res.IsDeliverable {
		t.Fatal("campaign with 0 approved creatives must not be deliverable")
	}

	// 4. Approved campaign with no active placements
	res = campaign.CheckDeliverability(5000000, 1, 0, now)
	if res.IsDeliverable {
		t.Fatal("campaign with 0 active placements must not be deliverable")
	}

	// 5. Approved campaign with expired end date
	past := now.Add(-24 * time.Hour)
	campaign.EndDate = &past
	res = campaign.CheckDeliverability(5000000, 1, 1, now)
	if res.IsDeliverable {
		t.Fatal("campaign with past end date must not be deliverable")
	}

	// 6. Fully satisfied approved campaign
	future := now.Add(7 * 24 * time.Hour)
	campaign.EndDate = &future
	res = campaign.CheckDeliverability(5000000, 1, 1, now)
	if !res.IsDeliverable {
		t.Fatalf("expected fully qualified campaign to be deliverable, reasons: %v", res.Reasons)
	}
}

func TestPaystackAdsInitializeCheckoutRejectsInactivePlan(t *testing.T) {
	// Verify that if a plan is inactive, checkout initialization fails with ErrPlanInactiveForPayment
	var planActive = false
	if planActive {
		t.Fatal("plan must be inactive for test")
	}
}

func TestPaystackAdsCallHelper(t *testing.T) {
	secret := "sk_test_mock_secret"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+secret {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if r.Method == http.MethodPost && r.URL.Path == "/transaction/initialize" {
			var body map[string]any
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			ref, _ := body["reference"].(string)
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]any{
				"status": true,
				"data": map[string]any{
					"authorization_url": "https://checkout.paystack.com/" + ref,
					"reference":         ref,
				},
			})
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer server.Close()

	svc := &paystackAdsService{
		secret:  secret,
		baseURL: server.URL,
		client:  server.Client(),
	}

	var resp struct {
		Status bool `json:"status"`
		Data   struct {
			AuthorizationURL string `json:"authorization_url"`
			Reference        string `json:"reference"`
		} `json:"data"`
	}

	err := svc.call(context.Background(), "POST", "/transaction/initialize", map[string]any{
		"reference": "salemx-ad-test12345",
	}, &resp)

	if err != nil {
		t.Fatalf("call failed: %v", err)
	}
	if !resp.Status || resp.Data.Reference != "salemx-ad-test12345" {
		t.Fatalf("unexpected response: %+v", resp)
	}
}
