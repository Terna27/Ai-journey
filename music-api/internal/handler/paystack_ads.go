package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"time"

	"music-api/internal/repository"
	"music-api/internal/services"
)

type AdsPaymentHandler struct {
	Service services.PaystackAdsService
}

func NewAdsPaymentHandler(service services.PaystackAdsService) *AdsPaymentHandler {
	return &AdsPaymentHandler{Service: service}
}

type checkoutRequest struct {
	CallbackURL string `json:"callback_url"`
}

type verifyRequest struct {
	Reference string `json:"reference"`
}

func writeAdsPaymentError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, repository.ErrAdCampaignNotFound):
		WriteError(w, http.StatusNotFound, "CAMPAIGN_NOT_FOUND", "ad campaign not found")
	case errors.Is(err, repository.ErrAdPaymentNotFound):
		WriteError(w, http.StatusNotFound, "PAYMENT_NOT_FOUND", "ad payment not found")
	case errors.Is(err, repository.ErrAdvertiserNotFound):
		WriteError(w, http.StatusNotFound, "ADVERTISER_NOT_FOUND", "advertiser profile not found")
	case errors.Is(err, repository.ErrAdvertiserUnauthorized), errors.Is(err, services.ErrUnauthorizedAccess):
		WriteError(w, http.StatusForbidden, "FORBIDDEN", "you do not have permission to manage billing for this campaign")
	case errors.Is(err, repository.ErrAdvertiserReadOnly):
		WriteError(w, http.StatusForbidden, "READ_ONLY_MEMBER", "you have read-only access to this advertiser account")
	case errors.Is(err, services.ErrPlanInactiveForPayment), errors.Is(err, services.ErrPlanNotActive):
		WriteError(w, http.StatusBadRequest, "PLAN_INACTIVE", "selected advertising plan is inactive or pricing is unapproved")
	case errors.Is(err, services.ErrCampaignAlreadyFunded):
		WriteError(w, http.StatusConflict, "CAMPAIGN_ALREADY_FUNDED", "campaign budget is already fully paid")
	case errors.Is(err, services.ErrTooManyPendingOrders):
		WriteError(w, http.StatusTooManyRequests, "TOO_MANY_PENDING_ORDERS", "too many pending payment attempts; please complete or wait for existing checkout")
	case errors.Is(err, services.ErrPaystackVerificationFailed):
		WriteError(w, http.StatusBadRequest, "VERIFICATION_FAILED", "payment verification failed with the payment provider")
	case errors.Is(err, services.ErrAmountMismatch):
		WriteError(w, http.StatusBadRequest, "AMOUNT_MISMATCH", "paid amount does not match payable amount")
	case errors.Is(err, services.ErrCurrencyMismatch):
		WriteError(w, http.StatusBadRequest, "CURRENCY_MISMATCH", "payment currency does not match campaign currency")
	case errors.Is(err, services.ErrCampaignNotEligiblePayment):
		WriteError(w, http.StatusBadRequest, "CAMPAIGN_NOT_PAYABLE", err.Error())
	default:
		log.Printf("[Ads Payment Handler] unexpected server error: %v", err)
		WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "an unexpected server error occurred")
	}
}

// POST /api/v1/ads/campaigns/{id}/checkout - Initialize Paystack campaign checkout
func (h *AdsPaymentHandler) InitializeCheckout(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	campaignID, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	var req checkoutRequest
	// Optional body: if present, parse it; if EOF, that's fine
	if r.Body != nil && r.ContentLength > 0 {
		r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
		_ = json.NewDecoder(r.Body).Decode(&req)
	}

	result, err := h.Service.InitializeCheckout(r.Context(), userID, campaignID, req.CallbackURL)
	if err != nil {
		writeAdsPaymentError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, result)
}

// POST /api/v1/ads/payments/verify - Verify Paystack transaction by reference
func (h *AdsPaymentHandler) VerifyPayment(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	var req verifyRequest
	if !decodeAdsJSON(w, r, &req) {
		return
	}

	if req.Reference == "" {
		WriteError(w, http.StatusBadRequest, "MISSING_REFERENCE", "payment reference is required")
		return
	}

	result, err := h.Service.VerifyPayment(r.Context(), userID, req.Reference)
	if err != nil {
		writeAdsPaymentError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, result)
}

// GET /api/v1/ads/campaigns/{id}/funding - Retrieve campaign funding & deliverability status
func (h *AdsPaymentHandler) GetCampaignFunding(w http.ResponseWriter, r *http.Request) {
	userID, ok := requireAdsAuth(w, r)
	if !ok {
		return
	}

	campaignID, ok := parseAdsPathID(w, r, "id")
	if !ok {
		return
	}

	summary, err := h.Service.GetCampaignFunding(r.Context(), userID, campaignID)
	if err != nil {
		writeAdsPaymentError(w, err)
		return
	}

	WriteJSON(w, http.StatusOK, summary)
}

// POST /api/v1/ads/payments/paystack/webhook - Process Paystack advertising payment webhooks
func (h *AdsPaymentHandler) PaystackWebhook(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	body, err := io.ReadAll(r.Body)
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}

	sig := r.Header.Get("x-paystack-signature")
	if !h.Service.ValidateSignature(body, sig) {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
	defer cancel()

	if err := h.Service.HandleWebhook(ctx, body); err != nil {
		if errors.Is(err, services.ErrAmountMismatch) || errors.Is(err, services.ErrCurrencyMismatch) {
			// Acknowledge webhook to stop retries for security mismatches
			w.WriteHeader(http.StatusOK)
			return
		}
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}

	w.WriteHeader(http.StatusOK)
}
