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
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"io"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

var ErrPaystackPending = errors.New("payment has not been completed")

type PaystackPremiumService struct {
	DB                                  *pgxpool.Pool
	Secret, Currency, Callback, BaseURL string
	Monthly, Annual                     int64
	Enabled                             bool
	Client                              *http.Client
}

func NewPaystackPremiumService(db *pgxpool.Pool) *PaystackPremiumService {
	monthly, _ := strconv.ParseInt(os.Getenv("PAYSTACK_PREMIUM_MONTHLY_AMOUNT"), 10, 64)
	annual, _ := strconv.ParseInt(os.Getenv("PAYSTACK_PREMIUM_ANNUAL_AMOUNT"), 10, 64)
	currency := os.Getenv("PAYSTACK_PREMIUM_CURRENCY")
	if currency == "" {
		currency = "NGN"
	}
	return &PaystackPremiumService{DB: db, Secret: os.Getenv("PAYSTACK_SECRET_KEY"), Currency: currency, Callback: os.Getenv("PAYSTACK_PREMIUM_CALLBACK_URL"), Monthly: monthly, Annual: annual, Enabled: os.Getenv("PAYSTACK_PREMIUM_ENABLED") == "true", BaseURL: "https://api.paystack.co", Client: &http.Client{Timeout: 15 * time.Second}}
}
func (s *PaystackPremiumService) domain() string {
	if strings.HasPrefix(s.Secret, "sk_live_") {
		return "live"
	}
	return "test"
}
func (s *PaystackPremiumService) Ready() bool {
	u, err := url.Parse(s.Callback)
	return s.Enabled && (strings.HasPrefix(s.Secret, "sk_test_") || strings.HasPrefix(s.Secret, "sk_live_")) && s.Monthly > 0 && s.Annual > 0 && len(s.Currency) == 3 && err == nil && u.Scheme == "https" && u.Host != ""
}
func (s *PaystackPremiumService) call(ctx context.Context, method, path string, body any, out any) error {
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return err
		}
		reader = bytes.NewReader(encoded)
	}
	req, err := http.NewRequestWithContext(ctx, method, s.BaseURL+path, reader)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+s.Secret)
	req.Header.Set("Content-Type", "application/json")
	res, err := s.Client.Do(req)
	if err != nil {
		return ErrPremiumUnavailable
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return ErrPremiumUnavailable
	}
	if err = json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(out); err != nil {
		return ErrPremiumUnavailable
	}
	return nil
}
func (s *PaystackPremiumService) Initialize(ctx context.Context, user int, period string) (string, string, error) {
	if !s.Ready() {
		return "", "", ErrPremiumUnavailable
	}
	amount := s.Monthly
	if period == "annual" {
		amount = s.Annual
	} else if period != "monthly" {
		return "", "", ErrPremiumInvalid
	}
	var email string
	if err := s.DB.QueryRow(ctx, `SELECT email FROM users WHERE id=$1`, user).Scan(&email); err != nil {
		return "", "", err
	}
	var pending int
	if err := s.DB.QueryRow(ctx, `SELECT COUNT(*) FROM paystack_premium_orders WHERE user_id=$1 AND status='pending' AND created_at>NOW()-INTERVAL '1 hour'`, user).Scan(&pending); err != nil {
		return "", "", err
	}
	if pending >= 10 {
		return "", "", ErrPremiumInvalid
	}
	random := make([]byte, 24)
	if _, err := rand.Read(random); err != nil {
		return "", "", err
	}
	reference := "salemx-" + hex.EncodeToString(random)
	if _, err := s.DB.Exec(ctx, `INSERT INTO paystack_premium_orders(reference,user_id,period,amount,currency,domain) VALUES($1,$2,$3,$4,$5,$6)`, reference, user, period, amount, s.Currency, s.domain()); err != nil {
		return "", "", err
	}
	var response struct {
		Status bool `json:"status"`
		Data   struct {
			AuthorizationURL string `json:"authorization_url"`
			Reference        string `json:"reference"`
		} `json:"data"`
	}
	if err := s.call(ctx, "POST", "/transaction/initialize", map[string]any{"email": email, "amount": amount, "currency": s.Currency, "reference": reference, "callback_url": s.Callback, "metadata": map[string]any{"salemx_reference": reference}}, &response); err != nil {
		return "", "", err
	}
	u, err := url.Parse(response.Data.AuthorizationURL)
	if !response.Status || response.Data.Reference != reference || err != nil || u.Scheme != "https" || u.Host != "checkout.paystack.com" {
		return "", "", ErrPremiumUnavailable
	}
	return response.Data.AuthorizationURL, reference, nil
}

type paystackTransaction struct {
	Status, Reference, Currency, Domain string
	Amount                              int64
	PaidAt                              string `json:"paid_at"`
}

func (s *PaystackPremiumService) verifiedTransaction(ctx context.Context, reference string) (paystackTransaction, error) {
	var response struct {
		Status bool
		Data   paystackTransaction
	}
	if s.Secret == "" {
		return response.Data, ErrPremiumUnavailable
	}
	if len(reference) < 1 || len(reference) > 200 {
		return response.Data, ErrPremiumInvalid
	}
	if err := s.call(ctx, "GET", "/transaction/verify/"+url.PathEscape(reference), nil, &response); err != nil {
		return response.Data, err
	}
	if !response.Status || response.Data.Reference != reference {
		return response.Data, ErrPremiumInvalid
	}
	if response.Data.Status != "success" {
		return response.Data, ErrPaystackPending
	}
	if response.Data.Domain != s.domain() {
		return response.Data, ErrPremiumInvalid
	}
	return response.Data, nil
}
func premiumPeriodEnd(start time.Time, period string) time.Time {
	months := 1
	if period == "annual" {
		months = 12
	}
	first := time.Date(start.Year(), start.Month()+time.Month(months), 1, start.Hour(), start.Minute(), start.Second(), start.Nanosecond(), start.Location())
	last := time.Date(first.Year(), first.Month()+1, 0, 0, 0, 0, 0, start.Location()).Day()
	day := start.Day()
	if day > last {
		day = last
	}
	return first.AddDate(0, 0, day-1)
}
func (s *PaystackPremiumService) rebuild(ctx context.Context, tx pgx.Tx, user int) error {
	rows, err := tx.Query(ctx, `SELECT reference,period,paid_at FROM paystack_premium_orders WHERE user_id=$1 AND status='paid' AND domain=$2 ORDER BY paid_at,reference`, user, s.domain())
	if err != nil {
		return err
	}
	type item struct {
		reference, period string
		paid              time.Time
	}
	items := []item{}
	for rows.Next() {
		var i item
		if err = rows.Scan(&i.reference, &i.period, &i.paid); err != nil {
			rows.Close()
			return err
		}
		items = append(items, i)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	var end time.Time
	for _, i := range items {
		start := i.paid
		if end.After(start) {
			start = end
		}
		end = premiumPeriodEnd(start, i.period)
		if _, err = tx.Exec(ctx, `UPDATE paystack_premium_orders SET expires_at=$1 WHERE reference=$2`, end, i.reference); err != nil {
			return err
		}
	}
	return nil
}
func (s *PaystackPremiumService) Verify(ctx context.Context, user int, reference string) error {
	data, err := s.verifiedTransaction(ctx, reference)
	if err != nil {
		return err
	}
	paid, err := time.Parse(time.RFC3339Nano, data.PaidAt)
	if err != nil || paid.After(time.Now().Add(5*time.Minute)) {
		return ErrPremiumInvalid
	}
	tx, err := s.DB.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	// Lock the account before its orders so concurrent callbacks cannot double-extend access.
	if _, err = tx.Exec(ctx, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, user); err != nil {
		return err
	}
	var owner int
	var amount int64
	var currency, state string
	var created time.Time
	err = tx.QueryRow(ctx, `SELECT user_id,amount,currency,status,created_at FROM paystack_premium_orders WHERE reference=$1 FOR UPDATE`, reference).Scan(&owner, &amount, &currency, &state, &created)
	if err != nil {
		return ErrPremiumInvalid
	}
	if owner != user || amount != data.Amount || currency != data.Currency || paid.Before(created.Add(-5*time.Minute)) {
		return ErrPremiumInvalid
	}
	if state == "refunded" || state == "disputed" {
		return ErrPremiumInvalid
	}
	if state == "paid" {
		return tx.Commit(ctx)
	}
	if _, err = tx.Exec(ctx, `UPDATE paystack_premium_orders SET status='paid',paid_at=$1 WHERE reference=$2`, paid, reference); err != nil {
		return err
	}
	if err = s.rebuild(ctx, tx, user); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
func (s *PaystackPremiumService) Status(ctx context.Context, user int) (PremiumStatus, error) {
	result := PremiumStatus{State: "FREE"}
	var expires *time.Time
	err := s.DB.QueryRow(ctx, `SELECT MAX(expires_at) FROM paystack_premium_orders WHERE user_id=$1 AND status='paid' AND domain=$2`, user, s.domain()).Scan(&expires)
	if err != nil {
		return result, err
	}
	if expires != nil && expires.After(time.Now()) {
		result = PremiumStatus{Active: true, ExpiresAt: expires, AutoRenew: false, State: "PREPAID_ACTIVE", Provider: "paystack"}
	}
	return result, nil
}
func (s *PaystackPremiumService) ValidateSignature(body []byte, signature string) bool {
	if s.Secret == "" {
		return false
	}
	decoded, err := hex.DecodeString(signature)
	if err != nil {
		return false
	}
	mac := hmac.New(sha512.New, []byte(s.Secret))
	mac.Write(body)
	return hmac.Equal(decoded, mac.Sum(nil))
}
func (s *PaystackPremiumService) Webhook(ctx context.Context, body []byte) error {
	var event struct {
		Event string
		Data  struct {
			Reference            string
			TransactionReference string `json:"transaction_reference"`
			Transaction          struct{ Reference string }
			DisputeStatus        string `json:"status"`
		}
	}
	if json.Unmarshal(body, &event) != nil {
		return ErrPremiumInvalid
	}
	reference := event.Data.Reference
	if event.Data.TransactionReference != "" {
		reference = event.Data.TransactionReference
	}
	if reference == "" {
		reference = event.Data.Transaction.Reference
	}
	if reference == "" {
		return nil
	}
	var user int
	err := s.DB.QueryRow(ctx, `SELECT user_id FROM paystack_premium_orders WHERE reference=$1`, reference).Scan(&user)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	switch event.Event {
	case "charge.success":
		return s.Verify(ctx, user, reference)
	case "refund.processed", "charge.dispute.create":
		tx, err := s.DB.Begin(ctx)
		if err != nil {
			return err
		}
		defer tx.Rollback(ctx)
		if _, err = tx.Exec(ctx, `SELECT id FROM users WHERE id=$1 FOR UPDATE`, user); err != nil {
			return err
		}
		state := "refunded"
		if event.Event == "charge.dispute.create" {
			state = "disputed"
		}
		if _, err = tx.Exec(ctx, `UPDATE paystack_premium_orders SET status=$1,expires_at=NULL WHERE reference=$2`, state, reference); err != nil {
			return err
		}
		if err = s.rebuild(ctx, tx, user); err != nil {
			return err
		}
		return tx.Commit(ctx)
	}
	return nil
}
func (s *PaystackPremiumService) Prices() map[string]any {
	return map[string]any{"enabled": s.Ready(), "currency": s.Currency, "monthly_amount": s.Monthly, "annual_amount": s.Annual, "renewal": "manual", "description": fmt.Sprintf("Monthly or annual Premium, paid upfront in %s. No automatic debit.", s.Currency)}
}
