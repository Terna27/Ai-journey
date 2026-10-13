package services

import (
	"context"
	"crypto/hmac"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestPaystackSignatureAndCalendar(t *testing.T) {
	s := &PaystackPremiumService{Secret: "sk_test_example"}
	body := []byte(`{"event":"charge.success"}`)
	mac := hmac.New(sha512.New, []byte(s.Secret))
	mac.Write(body)
	signature := hex.EncodeToString(mac.Sum(nil))
	if !s.ValidateSignature(body, signature) || s.ValidateSignature([]byte(`changed`), signature) || s.ValidateSignature(body, "invalid") {
		t.Fatal("invalid webhook signature handling")
	}
	start := time.Date(2027, 1, 31, 12, 0, 0, 0, time.UTC)
	if end := premiumPeriodEnd(start, "monthly"); end.Month() != time.February || end.Day() != 28 {
		t.Fatal("month-end billing overflow", end)
	}
	start = time.Date(2028, 2, 29, 12, 0, 0, 0, time.UTC)
	if end := premiumPeriodEnd(start, "annual"); end.Year() != 2029 || end.Month() != time.February || end.Day() != 28 {
		t.Fatal("leap-year billing overflow", end)
	}
	if s.Ready() {
		t.Fatal("unset prices enabled checkout")
	}
}
func TestPaystackPaymentLedger(t *testing.T) {
	database := os.Getenv("PARTY_TEST_DATABASE_URL")
	if database == "" {
		t.Skip("test database not configured")
	}
	ctx := context.Background()
	config, err := pgxpool.ParseConfig(database)
	if err != nil {
		t.Fatal(err)
	}
	config.MaxConns = 1
	config.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	db, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec(ctx, `CREATE SCHEMA IF NOT EXISTS paystack_test; SET search_path TO paystack_test;CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT);INSERT INTO users VALUES(7,'test@example.com'),(8,'other@example.com') ON CONFLICT DO NOTHING`); err != nil {
		t.Fatal(err)
	}
	defer db.Exec(ctx, `DROP SCHEMA paystack_test CASCADE`)
	for _, name := range []string{"0054_premium_subscriptions", "0055_paystack_premium"} {
		sql, err := os.ReadFile("../../migrations/" + name + ".up.sql")
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, string(sql)); err != nil {
			t.Fatal(err)
		}
	}
	s := &PaystackPremiumService{DB: db, Secret: "sk_test_example", Monthly: 200000, Annual: 2000000, Currency: "NGN", Callback: "https://example.com/premium", Enabled: true}
	amount := int64(200000)
	currency := "NGN"
	paymentStatus := "success"
	paid := time.Now().UTC().Truncate(time.Millisecond)
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+s.Secret {
			t.Error("missing server secret")
		}
		if r.Method == http.MethodPost {
			var input map[string]any
			json.NewDecoder(r.Body).Decode(&input)
			if input["amount"] != float64(200000) {
				t.Error("client chose payment amount")
			}
			json.NewEncoder(w).Encode(map[string]any{"status": true, "data": map[string]any{"reference": input["reference"], "authorization_url": "https://checkout.paystack.com/test"}})
			return
		}
		calls++
		ref := strings.TrimPrefix(r.URL.Path, "/transaction/verify/")
		json.NewEncoder(w).Encode(map[string]any{"status": true, "data": map[string]any{"reference": ref, "status": paymentStatus, "amount": amount, "currency": currency, "domain": "test", "paid_at": paid.Format(time.RFC3339Nano)}})
	}))
	defer server.Close()
	s.Client = server.Client()
	s.BaseURL = server.URL
	_, ref, err := s.Initialize(ctx, 7, "monthly")
	if err != nil {
		t.Fatal(err)
	}
	if err = s.Verify(ctx, 8, ref); err == nil {
		t.Fatal("cross-account grant")
	}
	amount = 1
	if err = s.Verify(ctx, 7, ref); err == nil {
		t.Fatal("underpayment grant")
	}
	amount = 200000
	currency = "USD"
	if err = s.Verify(ctx, 7, ref); err == nil {
		t.Fatal("currency mismatch grant")
	}
	currency = "NGN"
	paymentStatus = "pending"
	if err = s.Verify(ctx, 7, ref); err != ErrPaystackPending {
		t.Fatal("pending grant", err)
	}
	paymentStatus = "success"
	if err = s.Verify(ctx, 7, ref); err != nil {
		t.Fatal(err)
	}
	first, err := s.Status(ctx, 7)
	if err != nil || !first.Active || first.AutoRenew {
		t.Fatal("prepaid grant", first, err)
	}
	if err = s.Verify(ctx, 7, ref); err != nil {
		t.Fatal(err)
	}
	again, _ := s.Status(ctx, 7)
	if !again.ExpiresAt.Equal(*first.ExpiresAt) {
		t.Fatal("duplicate extends access")
	}
	s.Secret = "sk_live_example"
	liveStatus, err := s.Status(ctx, 7)
	if err != nil || liveStatus.Active {
		t.Fatal("test payment granted live access", err)
	}
	s.Secret = "sk_test_example"
	premium := &PremiumService{DB: db, Paystack: s}
	combined, err := premium.Status(ctx, 7)
	if err != nil || !combined.Active || combined.Provider != "paystack" {
		t.Fatal("Paystack access requires Google config", combined, err)
	}
	paid = paid.Add(time.Minute)
	_, second, err := s.Initialize(ctx, 7, "monthly")
	if err != nil {
		t.Fatal(err)
	}
	if err = s.Verify(ctx, 7, second); err != nil {
		t.Fatal(err)
	}
	renewed, _ := s.Status(ctx, 7)
	if !renewed.ExpiresAt.Equal(premiumPeriodEnd(*first.ExpiresAt, "monthly")) {
		t.Fatal("early renewal did not extend")
	}
	body, _ := json.Marshal(map[string]any{"event": "refund.processed", "data": map[string]any{"transaction_reference": ref}})
	if err = s.Webhook(ctx, body); err != nil {
		t.Fatal(err)
	}
	afterRefund, _ := s.Status(ctx, 7)
	if !afterRefund.ExpiresAt.Equal(premiumPeriodEnd(paid, "monthly")) {
		t.Fatal("refund did not recalculate remaining paid periods", afterRefund.ExpiresAt, premiumPeriodEnd(paid, "monthly"))
	}
	if err = s.Verify(ctx, 7, ref); err == nil {
		t.Fatal("refund resurrected")
	}
	body, _ = json.Marshal(map[string]any{"event": "charge.dispute.create", "data": map[string]any{"transaction": map[string]string{"reference": second}}})
	if err = s.Webhook(ctx, body); err != nil {
		t.Fatal(err)
	}
	afterDispute, _ := s.Status(ctx, 7)
	if afterDispute.Active {
		t.Fatal("disputed access retained")
	}
	if calls < 5 {
		t.Fatal("payments not verified server-side")
	}
}
