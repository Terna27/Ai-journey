package services

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
	"music-api/internal/repository"
)

var (
	ErrAdPaymentNotFound          = repository.ErrAdPaymentNotFound
	ErrCampaignAlreadyFunded      = errors.New("campaign budget is already fully paid")
	ErrPlanInactiveForPayment     = errors.New("selected advertising plan is inactive or pricing is unapproved")
	ErrInvalidSignature           = errors.New("invalid paystack webhook signature")
	ErrPaystackVerificationFailed = errors.New("paystack payment verification failed")
	ErrAmountMismatch             = errors.New("paid amount does not match payable amount")
	ErrCurrencyMismatch           = errors.New("payment currency does not match campaign currency")
	ErrTooManyPendingOrders       = errors.New("too many pending payment attempts; please complete or wait for existing checkout")
	ErrCampaignNotEligiblePayment = errors.New("campaign is not in an eligible state for payment")
)

type InitializeCheckoutResult struct {
	AuthorizationURL string `json:"authorization_url"`
	Reference        string `json:"reference"`
	Amount           int64  `json:"amount"`
	Currency         string `json:"currency"`
	CampaignID       int64  `json:"campaign_id"`
}

type VerifyPaymentResult struct {
	Payment  *models.AdPayment       `json:"payment"`
	Campaign *models.AdCampaign      `json:"campaign"`
	Funding  *CampaignFundingSummary `json:"funding"`
}

type CampaignFundingSummary struct {
	PaymentExempt   bool                             `json:"payment_exempt"`
	CampaignID      int64                            `json:"campaign_id"`
	BudgetAmount    int64                            `json:"budget_amount"`
	TotalPaidAmount int64                            `json:"total_paid_amount"`
	RemainingAmount int64                            `json:"remaining_amount"`
	Currency        string                           `json:"currency"`
	IsFullyFunded   bool                             `json:"is_fully_funded"`
	PlanIsActive    bool                             `json:"plan_is_active"`
	PlanName        string                           `json:"plan_name,omitempty"`
	Deliverability  models.DeliverabilityCheckResult `json:"deliverability"`
	CampaignStatus  string                           `json:"campaign_status"`
}

type PaystackAdsService interface {
	InitializeCheckout(ctx context.Context, userID int, campaignID int64, clientCallbackURL string) (*InitializeCheckoutResult, error)
	VerifyPayment(ctx context.Context, userID int, reference string) (*VerifyPaymentResult, error)
	GetCampaignFunding(ctx context.Context, userID int, campaignID int64) (*CampaignFundingSummary, error)
	ValidateSignature(body []byte, signature string) bool
	HandleWebhook(ctx context.Context, body []byte) error
}

type paystackAdsService struct {
	db             *pgxpool.Pool
	secret         string
	baseURL        string
	callbackURL    string
	currency       string
	client         *http.Client
	advertiserRepo *repository.AdvertiserRepository
	campaignRepo   *repository.AdCampaignRepository
	planRepo       *repository.AdvertisingPlanRepository
	paymentRepo    *repository.AdPaymentRepository
	creativeRepo   *repository.AdCreativeRepository
	placementRepo  *repository.AdPlacementRepository
}

func NewPaystackAdsService(
	db *pgxpool.Pool,
	advertiserRepo *repository.AdvertiserRepository,
	campaignRepo *repository.AdCampaignRepository,
	planRepo *repository.AdvertisingPlanRepository,
	paymentRepo *repository.AdPaymentRepository,
	creativeRepo *repository.AdCreativeRepository,
	placementRepo *repository.AdPlacementRepository,
) PaystackAdsService {
	currency := os.Getenv("PAYSTACK_ADS_CURRENCY")
	if currency == "" {
		currency = "NGN"
	}
	return &paystackAdsService{
		db:             db,
		secret:         os.Getenv("PAYSTACK_SECRET_KEY"),
		baseURL:        "https://api.paystack.co",
		callbackURL:    os.Getenv("PAYSTACK_ADS_CALLBACK_URL"),
		currency:       currency,
		client:         &http.Client{Timeout: 15 * time.Second},
		advertiserRepo: advertiserRepo,
		campaignRepo:   campaignRepo,
		planRepo:       planRepo,
		paymentRepo:    paymentRepo,
		creativeRepo:   creativeRepo,
		placementRepo:  placementRepo,
	}
}

// NewPaystackAdsServiceWithClient allows injecting custom Secret, BaseURL, and HTTP client for testing.
func NewPaystackAdsServiceWithClient(
	db *pgxpool.Pool,
	secret string,
	baseURL string,
	callbackURL string,
	client *http.Client,
	advertiserRepo *repository.AdvertiserRepository,
	campaignRepo *repository.AdCampaignRepository,
	planRepo *repository.AdvertisingPlanRepository,
	paymentRepo *repository.AdPaymentRepository,
	creativeRepo *repository.AdCreativeRepository,
	placementRepo *repository.AdPlacementRepository,
) PaystackAdsService {
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}
	if baseURL == "" {
		baseURL = "https://api.paystack.co"
	}
	return &paystackAdsService{
		db:             db,
		secret:         secret,
		baseURL:        baseURL,
		callbackURL:    callbackURL,
		currency:       "NGN",
		client:         client,
		advertiserRepo: advertiserRepo,
		campaignRepo:   campaignRepo,
		planRepo:       planRepo,
		paymentRepo:    paymentRepo,
		creativeRepo:   creativeRepo,
		placementRepo:  placementRepo,
	}
}

func (s *paystackAdsService) domain() string {
	if strings.HasPrefix(s.secret, "sk_live_") {
		return "live"
	}
	return "test"
}

func (s *paystackAdsService) call(ctx context.Context, method, path string, body any, out any) error {
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(encoded)
	}

	req, err := http.NewRequestWithContext(ctx, method, s.baseURL+path, reader)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+s.secret)
	req.Header.Set("Content-Type", "application/json")

	res, err := s.client.Do(req)
	if err != nil {
		return fmt.Errorf("paystack service unavailable: %w", err)
	}
	defer res.Body.Close()

	if res.StatusCode < 200 || res.StatusCode >= 300 {
		respBody, _ := io.ReadAll(io.LimitReader(res.Body, 4096))
		return fmt.Errorf("paystack returned status %d: %s", res.StatusCode, string(respBody))
	}

	if out != nil {
		if err = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(out); err != nil {
			return fmt.Errorf("failed to decode paystack response: %w", err)
		}
	}
	return nil
}

func (s *paystackAdsService) InitializeCheckout(
	ctx context.Context,
	userID int,
	campaignID int64,
	clientCallbackURL string,
) (*InitializeCheckoutResult, error) {
	if s.secret == "" {
		return nil, errors.New("paystack payments are not configured on this server")
	}

	// 1. Fetch user email
	var email string
	if err := s.db.QueryRow(ctx, `SELECT email FROM users WHERE id = $1`, userID).Scan(&email); err != nil {
		return nil, fmt.Errorf("failed to retrieve user email: %w", err)
	}

	// 2. Fetch campaign
	campaign, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return nil, err
	}
	if campaign.Status == models.CampaignStatusArchived || campaign.Status == models.CampaignStatusCompleted {
		return nil, ErrCampaignNotEligiblePayment
	}

	// 3. Verify advertiser membership and permissions
	authorized, role, err := s.advertiserRepo.IsAuthorized(ctx, campaign.AdvertiserID, userID)
	if err != nil {
		return nil, err
	}
	if !authorized {
		return nil, repository.ErrAdvertiserUnauthorized
	}
	if !models.CanRoleManageBilling(role) {
		return nil, repository.ErrAdvertiserReadOnly
	}

	adv, err := s.advertiserRepo.GetByID(ctx, campaign.AdvertiserID)
	if err != nil {
		return nil, err
	}
	if adv.Status != models.AdvertiserStatusActive {
		return nil, errors.New("advertiser account is suspended or inactive")
	}

	if campaign.PaymentExempt {
		return nil, ErrCampaignNotEligiblePayment
	}
	// 4. Determine payable amount strictly on server
	var expectedTotal int64
	var expectedCurrency string

	if campaign.PlanID != nil {
		plan, err := s.planRepo.GetByID(ctx, *campaign.PlanID)
		if err != nil {
			return nil, repository.ErrAdvertisingPlanNotFound
		}
		if !plan.IsActive {
			return nil, ErrPlanInactiveForPayment
		}
		expectedTotal = campaign.RequiredFunding()
		expectedCurrency = campaign.Currency
	} else {
		expectedTotal = campaign.BudgetAmount
		expectedCurrency = campaign.Currency
	}

	if expectedTotal <= 0 {
		return nil, errors.New("campaign budget must be positive")
	}
	if len(expectedCurrency) != 3 {
		expectedCurrency = s.currency
	}

	totalPaid, err := s.paymentRepo.GetTotalVerifiedPaidForCampaign(ctx, campaignID, s.domain())
	if err != nil {
		return nil, err
	}
	if totalPaid >= expectedTotal {
		return nil, ErrCampaignAlreadyFunded
	}
	amountToPay := expectedTotal - totalPaid

	// 5. Rate-limiting check for pending checkout attempts
	var pendingCount int
	if err := s.db.QueryRow(ctx, `
		SELECT COUNT(*) FROM ad_payments
		WHERE campaign_id = $1 AND status = 'pending' AND created_at > NOW() - INTERVAL '1 hour'
	`, campaignID).Scan(&pendingCount); err != nil {
		return nil, err
	}
	if pendingCount >= 10 {
		return nil, ErrTooManyPendingOrders
	}

	// 6. Generate secure random reference
	randomBytes := make([]byte, 24)
	if _, err := rand.Read(randomBytes); err != nil {
		return nil, err
	}
	reference := "salemx-ad-" + hex.EncodeToString(randomBytes)

	// 7. Resolve callback URL
	callback := adsCheckoutCallback(s.callbackURL, clientCallbackURL, campaignID)

	// 8. Create pending payment record
	payment := &models.AdPayment{
		AdvertiserID: campaign.AdvertiserID,
		CampaignID:   campaignID,
		Provider:     models.PaymentProviderPaystack,
		Reference:    reference,
		Amount:       amountToPay,
		Currency:     expectedCurrency,
		Status:       models.PaymentStatusPending,
		Metadata: map[string]any{
			"domain":        s.domain(),
			"user_id":       userID,
			"campaign_id":   campaignID,
			"advertiser_id": campaign.AdvertiserID,
			"plan_id":       campaign.PlanID,
			"created_at":    time.Now().UTC().Format(time.RFC3339),
		},
	}
	if _, err := s.paymentRepo.Create(ctx, payment); err != nil {
		return nil, err
	}

	// 9. Call Paystack /transaction/initialize
	var response struct {
		Status  bool   `json:"status"`
		Message string `json:"message"`
		Data    struct {
			AuthorizationURL string `json:"authorization_url"`
			Reference        string `json:"reference"`
		} `json:"data"`
	}

	payload := map[string]any{
		"email":        email,
		"amount":       amountToPay,
		"currency":     expectedCurrency,
		"reference":    reference,
		"callback_url": callback,
		"metadata": map[string]any{
			"salemx_reference": reference,
			"campaign_id":      campaignID,
			"advertiser_id":    campaign.AdvertiserID,
			"payment_type":     "ad_campaign",
		},
	}

	if err := s.call(ctx, "POST", "/transaction/initialize", payload, &response); err != nil {
		return nil, err
	}

	authURL, err := url.Parse(response.Data.AuthorizationURL)
	if !response.Status || response.Data.Reference != reference || err != nil || authURL.Scheme != "https" {
		return nil, errors.New("invalid authorization URL from payment gateway")
	}

	// Allow checkout.paystack.com for live, or mock test server hosts in tests
	if !(authURL.Hostname() == "paystack.com" || strings.HasSuffix(authURL.Hostname(), ".paystack.com")) && !strings.Contains(s.baseURL, authURL.Host) {
		return nil, errors.New("untrusted checkout host from payment gateway")
	}

	return &InitializeCheckoutResult{
		AuthorizationURL: response.Data.AuthorizationURL,
		Reference:        reference,
		Amount:           amountToPay,
		Currency:         expectedCurrency,
		CampaignID:       campaignID,
	}, nil
}

func (s *paystackAdsService) VerifyPayment(
	ctx context.Context,
	userID int,
	reference string,
) (*VerifyPaymentResult, error) {
	if s.secret == "" {
		return nil, errors.New("paystack payments are not configured on this server")
	}

	cleanRef := strings.TrimSpace(reference)
	if len(cleanRef) < 1 || len(cleanRef) > 200 {
		return nil, errors.New("invalid payment reference")
	}

	// 1. Fetch payment record
	payment, err := s.paymentRepo.GetByReference(ctx, cleanRef)
	if err != nil {
		return nil, err
	}

	// 2. Verify advertiser authorization if userID provided
	if userID > 0 {
		authorized, role, err := s.advertiserRepo.IsAuthorized(ctx, payment.AdvertiserID, userID)
		if err != nil {
			return nil, err
		}
		if !authorized {
			return nil, repository.ErrAdvertiserUnauthorized
		}
		if !models.CanRoleManageBilling(role) {
			return nil, repository.ErrAdvertiserReadOnly
		}
	}

	// 3. Call Paystack /transaction/verify/{reference}
	var response struct {
		Status  bool   `json:"status"`
		Message string `json:"message"`
		Data    struct {
			Status          string `json:"status"`
			Reference       string `json:"reference"`
			Amount          int64  `json:"amount"`
			Currency        string `json:"currency"`
			Domain          string `json:"domain"`
			PaidAt          string `json:"paid_at"`
			Channel         string `json:"channel"`
			GatewayResponse string `json:"gateway_response"`
		} `json:"data"`
	}

	if err := s.call(ctx, "GET", "/transaction/verify/"+url.PathEscape(cleanRef), nil, &response); err != nil {
		return nil, err
	}

	if !response.Status || response.Data.Reference != cleanRef {
		return nil, ErrPaystackVerificationFailed
	}
	if response.Data.Status != "success" {
		return nil, ErrPaystackVerificationFailed
	}
	if response.Data.Domain != s.domain() {
		return nil, errors.New("payment domain mismatch")
	}
	if response.Data.Amount != payment.Amount {
		return nil, ErrAmountMismatch
	}
	if !strings.EqualFold(response.Data.Currency, payment.Currency) {
		return nil, ErrCurrencyMismatch
	}

	paidAt, err := time.Parse(time.RFC3339Nano, response.Data.PaidAt)
	if err != nil {
		paidAt = time.Now().UTC()
	}
	if paidAt.After(time.Now().Add(5 * time.Minute)) {
		return nil, errors.New("payment timestamp cannot be in the future")
	}

	// 4. Atomic PostgreSQL reconciliation
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var currentStatus string
	var currentAmount int64
	var currentCurrency string
	var rawMetadata []byte

	err = tx.QueryRow(ctx, `
		SELECT status, amount, currency, metadata
		FROM ad_payments
		WHERE reference = $1
		FOR UPDATE
	`, cleanRef).Scan(&currentStatus, &currentAmount, &currentCurrency, &rawMetadata)
	if err != nil {
		return nil, err
	}

	var metadata map[string]any
	if len(rawMetadata) > 0 {
		_ = json.Unmarshal(rawMetadata, &metadata)
	}
	if metadata == nil {
		metadata = make(map[string]any)
	}

	if currentStatus == models.PaymentStatusPaid {
		// Idempotent completion
		_ = tx.Commit(ctx)
		return s.buildVerificationResult(ctx, payment)
	}

	if currentStatus != models.PaymentStatusPending {
		return nil, fmt.Errorf("payment cannot be verified from status '%s'", currentStatus)
	}

	metadata["domain"] = response.Data.Domain
	metadata["paystack_paid_at"] = response.Data.PaidAt
	metadata["channel"] = response.Data.Channel
	metadata["gateway_response"] = response.Data.GatewayResponse
	metaBytes, _ := json.Marshal(metadata)

	_, err = tx.Exec(ctx, `
		UPDATE ad_payments
		SET status = $1, paid_at = $2, metadata = $3, updated_at = NOW()
		WHERE reference = $4
	`, models.PaymentStatusPaid, paidAt, string(metaBytes), cleanRef)
	if err != nil {
		return nil, err
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	// Update in-memory payment object
	payment.Status = models.PaymentStatusPaid
	payment.PaidAt = &paidAt
	payment.Metadata = metadata

	return s.buildVerificationResult(ctx, payment)
}

func (s *paystackAdsService) buildVerificationResult(ctx context.Context, payment *models.AdPayment) (*VerifyPaymentResult, error) {
	campaign, err := s.campaignRepo.GetByID(ctx, payment.CampaignID)
	if err != nil {
		return nil, err
	}

	funding, err := s.GetCampaignFunding(ctx, 0, payment.CampaignID)
	if err != nil {
		return nil, err
	}

	return &VerifyPaymentResult{
		Payment:  payment,
		Campaign: &campaign.AdCampaign,
		Funding:  funding,
	}, nil
}

func (s *paystackAdsService) GetCampaignFunding(
	ctx context.Context,
	userID int,
	campaignID int64,
) (*CampaignFundingSummary, error) {
	campaign, err := s.campaignRepo.GetByID(ctx, campaignID)
	if err != nil {
		return nil, err
	}

	if userID > 0 {
		authorized, _, err := s.advertiserRepo.IsAuthorized(ctx, campaign.AdvertiserID, userID)
		if err != nil {
			return nil, err
		}
		if !authorized {
			return nil, repository.ErrAdvertiserUnauthorized
		}
	}

	var planActive bool = true
	var planName string
	var budgetAmount int64 = campaign.RequiredFunding()

	if campaign.PlanID != nil {
		plan, err := s.planRepo.GetByID(ctx, *campaign.PlanID)
		if err == nil {
			planActive = plan.IsActive
			planName = plan.Name
			budgetAmount = campaign.RequiredFunding()
		}
	}

	totalPaid, err := s.paymentRepo.GetTotalVerifiedPaidForCampaign(ctx, campaignID, s.domain())
	if err != nil {
		return nil, err
	}

	remaining := budgetAmount - totalPaid
	if remaining < 0 {
		remaining = 0
	}
	isFullyFunded := campaign.PaymentExempt || (totalPaid >= budgetAmount && budgetAmount > 0)
	if campaign.PaymentExempt {
		remaining = 0
	}

	approvedCreatives := 0
	for _, cr := range campaign.Creatives {
		if cr.ModerationStatus == models.ModerationApproved {
			approvedCreatives++
		}
	}

	activePlacements := 0
	for _, pl := range campaign.Placements {
		if pl.IsActive {
			activePlacements++
		}
	}

	deliverability := campaign.AdCampaign.CheckDeliverability(totalPaid, approvedCreatives, activePlacements, time.Now().UTC())

	return &CampaignFundingSummary{
		PaymentExempt:   campaign.PaymentExempt,
		CampaignID:      campaignID,
		BudgetAmount:    budgetAmount,
		TotalPaidAmount: totalPaid,
		RemainingAmount: remaining,
		Currency:        campaign.Currency,
		IsFullyFunded:   isFullyFunded,
		PlanIsActive:    planActive,
		PlanName:        planName,
		Deliverability:  deliverability,
		CampaignStatus:  campaign.Status,
	}, nil
}

func (s *paystackAdsService) ValidateSignature(body []byte, signature string) bool {
	if s.secret == "" || signature == "" {
		return false
	}
	decoded, err := hex.DecodeString(signature)
	if err != nil {
		return false
	}
	mac := hmac.New(sha512.New, []byte(s.secret))
	mac.Write(body)
	return hmac.Equal(decoded, mac.Sum(nil))
}

func (s *paystackAdsService) HandleWebhook(ctx context.Context, body []byte) error {
	var event struct {
		Event string `json:"event"`
		Data  struct {
			Reference            string `json:"reference"`
			TransactionReference string `json:"transaction_reference"`
			Transaction          struct {
				Reference string `json:"reference"`
			} `json:"transaction"`
			Amount          int64          `json:"amount"`
			Currency        string         `json:"currency"`
			Status          string         `json:"status"`
			Domain          string         `json:"domain"`
			PaidAt          string         `json:"paid_at"`
			Channel         string         `json:"channel"`
			GatewayResponse string         `json:"gateway_response"`
			Metadata        map[string]any `json:"metadata"`
		} `json:"data"`
	}

	if err := json.Unmarshal(body, &event); err != nil {
		return fmt.Errorf("invalid webhook JSON: %w", err)
	}

	ref := event.Data.Reference
	if ref == "" {
		ref = event.Data.TransactionReference
	}
	if ref == "" {
		ref = event.Data.Transaction.Reference
	}
	if ref == "" {
		return nil
	}

	// Check if this reference exists in ad_payments
	var paymentID, campaignID, advertiserID, amount int64
	var currency, status string
	var rawMetadata []byte

	err := s.db.QueryRow(ctx, `
		SELECT id, campaign_id, advertiser_id, amount, currency, status, metadata
		FROM ad_payments
		WHERE reference = $1
	`, ref).Scan(&paymentID, &campaignID, &advertiserID, &amount, &currency, &status, &rawMetadata)

	if errors.Is(err, pgx.ErrNoRows) {
		// Not an advertising payment (e.g. premium subscription); safely ignore
		return nil
	}
	if err != nil {
		return err
	}

	switch event.Event {
	case "charge.success":
		if event.Data.Domain != s.domain() {
			return ErrPaystackVerificationFailed
		}
		// Verify amount & currency
		if event.Data.Amount != amount {
			return fmt.Errorf("%w: expected %d, got %d", ErrAmountMismatch, amount, event.Data.Amount)
		}
		if !strings.EqualFold(event.Data.Currency, currency) {
			return fmt.Errorf("%w: expected %s, got %s", ErrCurrencyMismatch, currency, event.Data.Currency)
		}

		tx, err := s.db.Begin(ctx)
		if err != nil {
			return err
		}
		defer tx.Rollback(ctx)

		var currentStatus string
		if err := tx.QueryRow(ctx, `
			SELECT status FROM ad_payments WHERE id = $1 FOR UPDATE
		`, paymentID).Scan(&currentStatus); err != nil {
			return err
		}

		if currentStatus == models.PaymentStatusPaid {
			// Idempotent: already marked paid
			return tx.Commit(ctx)
		}

		paidAt, err := time.Parse(time.RFC3339Nano, event.Data.PaidAt)
		if err != nil {
			paidAt = time.Now().UTC()
		}

		var meta map[string]any
		if len(rawMetadata) > 0 {
			_ = json.Unmarshal(rawMetadata, &meta)
		}
		if meta == nil {
			meta = make(map[string]any)
		}
		meta["domain"] = event.Data.Domain
		meta["webhook_event"] = event.Event
		meta["webhook_received_at"] = time.Now().UTC().Format(time.RFC3339)
		meta["channel"] = event.Data.Channel
		meta["gateway_response"] = event.Data.GatewayResponse
		metaBytes, _ := json.Marshal(meta)

		if _, err := tx.Exec(ctx, `
			UPDATE ad_payments
			SET status = $1, paid_at = $2, metadata = $3, updated_at = NOW()
			WHERE id = $4
		`, models.PaymentStatusPaid, paidAt, string(metaBytes), paymentID); err != nil {
			return err
		}

		return tx.Commit(ctx)

	case "charge.failed":
		tx, err := s.db.Begin(ctx)
		if err != nil {
			return err
		}
		defer tx.Rollback(ctx)

		var currentStatus string
		if err := tx.QueryRow(ctx, `
			SELECT status FROM ad_payments WHERE id = $1 FOR UPDATE
		`, paymentID).Scan(&currentStatus); err != nil {
			return err
		}

		if currentStatus == models.PaymentStatusPending {
			if _, err := tx.Exec(ctx, `
				UPDATE ad_payments
				SET status = $1, updated_at = NOW()
				WHERE id = $2
			`, models.PaymentStatusFailed, paymentID); err != nil {
				return err
			}
		}

		return tx.Commit(ctx)
	}

	return nil
}

func adsCheckoutCallback(configured, requested string, campaignID int64) string {
	fallback := fmt.Sprintf("https://salemx.com.ng/advertiser/campaigns/%d", campaignID)
	trusted, err := url.Parse(configured)
	if err != nil || trusted.Scheme != "https" || trusted.Host == "" || trusted.User != nil {
		trusted, _ = url.Parse(fallback)
	}
	candidate, err := url.Parse(requested)
	if err == nil && candidate.Scheme == "https" && candidate.Host == trusted.Host && candidate.User == nil && candidate.Path == fmt.Sprintf("/advertiser/campaigns/%d", campaignID) {
		candidate.Fragment = ""
		return candidate.String()
	}
	trusted.Path = fmt.Sprintf("/advertiser/campaigns/%d", campaignID)
	trusted.RawQuery = ""
	trusted.Fragment = ""
	return trusted.String()
}
