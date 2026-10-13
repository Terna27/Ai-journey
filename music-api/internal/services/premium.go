package services

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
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

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/oauth2/google"
)

var ErrPremiumUnavailable = errors.New("premium billing is not configured")
var ErrPremiumInvalid = errors.New("subscription could not be verified for this account")

type PremiumStatus struct {
	Provider  string     `json:"provider"`
	Active    bool       `json:"active"`
	ExpiresAt *time.Time `json:"expires_at"`
	AutoRenew bool       `json:"auto_renew"`
	State     string     `json:"state"`
}
type PremiumService struct {
	Paystack                         *PaystackPremiumService
	DB                               *pgxpool.Pool
	Client                           *http.Client
	Package, Secret, Monthly, Annual string
	SalesEnabled                     bool
	BaseURL                          string
}

func NewPremiumService(db *pgxpool.Pool) *PremiumService {
	s := &PremiumService{Paystack: NewPaystackPremiumService(db), DB: db, Package: os.Getenv("GOOGLE_PLAY_PACKAGE_NAME"), Secret: os.Getenv("PREMIUM_ACCOUNT_SECRET"), Monthly: os.Getenv("GOOGLE_PLAY_PREMIUM_MONTHLY_PRODUCT"), Annual: os.Getenv("GOOGLE_PLAY_PREMIUM_ANNUAL_PRODUCT"), SalesEnabled: os.Getenv("PREMIUM_BILLING_ENABLED") == "true", BaseURL: "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/"}
	if s.Package == "" {
		s.Package = "com.salemx.music"
	}
	if raw := os.Getenv("GOOGLE_PLAY_SERVICE_ACCOUNT_JSON"); raw != "" {
		if config, err := google.JWTConfigFromJSON([]byte(raw), "https://www.googleapis.com/auth/androidpublisher"); err == nil {
			s.Client = config.Client(context.Background())
		}
	}
	return s
}
func (s *PremiumService) Ready() bool {
	return s.Client != nil && len(s.Secret) >= 32 && s.Monthly != "" && s.Annual != "" && s.Monthly != s.Annual
}
func (s *PremiumService) AccountID(user int) string {
	mac := hmac.New(sha256.New, []byte(s.Secret))
	fmt.Fprintf(mac, "salemx-premium:%d", user)
	return hex.EncodeToString(mac.Sum(nil))
}

type playSubscription struct {
	SubscriptionState          string `json:"subscriptionState"`
	AcknowledgementState       string `json:"acknowledgementState"`
	ExternalAccountIdentifiers struct {
		ObfuscatedExternalAccountID string `json:"obfuscatedExternalAccountId"`
	} `json:"externalAccountIdentifiers"`
	LineItems []struct {
		ProductID        string `json:"productId"`
		ExpiryTime       string `json:"expiryTime"`
		AutoRenewingPlan *struct {
			AutoRenewEnabled bool `json:"autoRenewEnabled"`
		} `json:"autoRenewingPlan"`
	} `json:"lineItems"`
}

func (s *PremiumService) evaluate(user int, p playSubscription, now time.Time) (PremiumStatus, string, error) {
	if !hmac.Equal([]byte(p.ExternalAccountIdentifiers.ObfuscatedExternalAccountID), []byte(s.AccountID(user))) {
		return PremiumStatus{}, "", ErrPremiumInvalid
	}
	result := PremiumStatus{State: p.SubscriptionState, Provider: "google_play"}
	product := ""
	for _, line := range p.LineItems {
		if line.ProductID != s.Monthly && line.ProductID != s.Annual {
			continue
		}
		expiry, err := time.Parse(time.RFC3339Nano, line.ExpiryTime)
		if err != nil {
			return PremiumStatus{}, "", ErrPremiumInvalid
		}
		if result.ExpiresAt == nil || expiry.After(*result.ExpiresAt) {
			result.ExpiresAt = &expiry
			product = line.ProductID
			result.AutoRenew = line.AutoRenewingPlan != nil && line.AutoRenewingPlan.AutoRenewEnabled
		}
	}
	if product == "" {
		return result, "", ErrPremiumInvalid
	}
	switch p.SubscriptionState {
	case "SUBSCRIPTION_STATE_ACTIVE", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD", "SUBSCRIPTION_STATE_CANCELED":
		result.Active = result.ExpiresAt.After(now)
	}
	return result, product, nil
}
func (s *PremiumService) Verify(ctx context.Context, user int, token string) (PremiumStatus, error) {
	if !s.Ready() {
		return PremiumStatus{}, ErrPremiumUnavailable
	}
	if len(token) < 10 || len(token) > 4096 || strings.TrimSpace(token) != token {
		return PremiumStatus{}, ErrPremiumInvalid
	}
	endpoint := s.BaseURL + url.PathEscape(s.Package) + "/purchases/subscriptionsv2/tokens/" + url.PathEscape(token)
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	res, err := s.Client.Do(req)
	if err != nil {
		return PremiumStatus{}, ErrPremiumUnavailable
	}
	defer res.Body.Close()
	if res.StatusCode == 404 || res.StatusCode == 410 {
		return PremiumStatus{}, ErrPremiumInvalid
	}
	if res.StatusCode != 200 {
		return PremiumStatus{}, ErrPremiumUnavailable
	}
	var purchase playSubscription
	if json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&purchase) != nil {
		return PremiumStatus{}, ErrPremiumUnavailable
	}
	status, product, err := s.evaluate(user, purchase, time.Now())
	if err != nil {
		return status, err
	}
	tag, err := s.DB.Exec(ctx, `INSERT INTO premium_subscriptions(purchase_token,user_id,product_id,subscription_state,expires_at,auto_renew) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(purchase_token) DO UPDATE SET subscription_state=EXCLUDED.subscription_state,expires_at=EXCLUDED.expires_at,auto_renew=EXCLUDED.auto_renew,verified_at=NOW() WHERE premium_subscriptions.user_id=EXCLUDED.user_id`, token, user, product, status.State, status.ExpiresAt, status.AutoRenew)
	if err != nil {
		return PremiumStatus{}, err
	}
	if tag.RowsAffected() != 1 {
		return PremiumStatus{}, ErrPremiumInvalid
	}
	if status.Active && purchase.AcknowledgementState == "ACKNOWLEDGEMENT_STATE_PENDING" {
		req, _ = http.NewRequestWithContext(ctx, http.MethodPost, s.BaseURL+url.PathEscape(s.Package)+"/purchases/subscriptions/"+url.PathEscape(product)+"/tokens/"+url.PathEscape(token)+":acknowledge", strings.NewReader("{}"))
		req.Header.Set("Content-Type", "application/json")
		ack, err := s.Client.Do(req)
		if err != nil {
			return PremiumStatus{}, ErrPremiumUnavailable
		}
		ack.Body.Close()
		if ack.StatusCode < 200 || ack.StatusCode >= 300 {
			return PremiumStatus{}, ErrPremiumUnavailable
		}
	}
	return status, nil
}
func (s *PremiumService) Status(ctx context.Context, user int) (PremiumStatus, error) {
	result := PremiumStatus{State: "FREE"}
	rows, err := s.DB.Query(ctx, `SELECT purchase_token FROM premium_subscriptions WHERE user_id=$1 ORDER BY verified_at DESC LIMIT 20`, user)
	if err != nil {
		return result, err
	}
	tokens := []string{}
	for rows.Next() {
		var token string
		if err = rows.Scan(&token); err != nil {
			rows.Close()
			return result, err
		}
		tokens = append(tokens, token)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return result, err
	}
	var verificationError error
	for _, token := range tokens {
		status, err := s.Verify(ctx, user, token)
		if errors.Is(err, ErrPremiumInvalid) {
			continue
		}
		if err != nil {
			verificationError = err
			continue
		}
		if status.Active && (result.ExpiresAt == nil || status.ExpiresAt.After(*result.ExpiresAt)) {
			result = status
		}
	}
	if s.Paystack != nil {
		paystack, err := s.Paystack.Status(ctx, user)
		if err != nil {
			verificationError = err
		} else if paystack.Active && (result.ExpiresAt == nil || paystack.ExpiresAt.After(*result.ExpiresAt)) {
			result = paystack
		}
	}
	if !result.Active && verificationError != nil {
		return PremiumStatus{}, verificationError
	}
	return result, nil
}
