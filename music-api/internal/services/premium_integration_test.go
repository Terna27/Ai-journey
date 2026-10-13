package services

import (
	"context"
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

func TestPremiumVerifiedPersistence(t *testing.T) {
	database := os.Getenv("PARTY_TEST_DATABASE_URL")
	if database == "" {
		t.Skip("test database not configured")
	}
	ctx := context.Background()
	config, err := pgxpool.ParseConfig(database)
	if err != nil {
		t.Fatal(err)
	}
	config.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	config.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec(ctx, `CREATE SCHEMA IF NOT EXISTS premium_test;SET search_path TO premium_test;CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY);INSERT INTO users VALUES(7),(8) ON CONFLICT DO NOTHING`); err != nil {
		t.Fatal(err)
	}
	sql, err := os.ReadFile("../../migrations/0054_premium_subscriptions.up.sql")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, string(sql)); err != nil {
		t.Fatal(err)
	}
	defer db.Exec(ctx, `DROP SCHEMA premium_test CASCADE`)
	s := &PremiumService{DB: db, Secret: strings.Repeat("s", 32), Package: "com.salemx.music", Monthly: "premium_monthly", Annual: "premium_annual"}
	state := "SUBSCRIPTION_STATE_ACTIVE"
	acknowledged := false
	ackCount := 0
	unavailable := false
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if unavailable {
			w.WriteHeader(503)
			return
		}
		if r.Method == http.MethodPost {
			acknowledged = true
			ackCount++
			w.WriteHeader(204)
			return
		}
		ack := "ACKNOWLEDGEMENT_STATE_PENDING"
		if acknowledged {
			ack = "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED"
		}
		json.NewEncoder(w).Encode(map[string]any{"subscriptionState": state, "acknowledgementState": ack, "externalAccountIdentifiers": map[string]string{"obfuscatedExternalAccountId": s.AccountID(7)}, "lineItems": []any{map[string]any{"productId": "premium_monthly", "expiryTime": time.Now().Add(time.Hour).Format(time.RFC3339), "autoRenewingPlan": map[string]bool{"autoRenewEnabled": true}}}})
	}))
	defer server.Close()
	s.Client = server.Client()
	s.BaseURL = server.URL + "/"
	first, err := s.Verify(ctx, 7, "test-purchase-token")
	if err != nil || !first.Active || ackCount != 1 {
		t.Fatalf("initial verification: %+v %v ack=%d", first, err, ackCount)
	}
	if _, err = s.Verify(ctx, 8, "test-purchase-token"); err == nil {
		t.Fatal("cross-account purchase accepted")
	}
	if _, err = s.Verify(ctx, 7, "test-purchase-token"); err != nil || ackCount != 1 {
		t.Fatalf("idempotent retry failed: %v", err)
	}
	var count int
	if err = db.QueryRow(ctx, `SELECT COUNT(*) FROM premium_subscriptions`).Scan(&count); err != nil || count != 1 {
		t.Fatal("duplicate purchase persisted", count, err)
	}
	state = "SUBSCRIPTION_STATE_CANCELED"
	status, err := s.Status(ctx, 7)
	if err != nil || !status.Active {
		t.Fatal("cancellation lost paid remaining access", err)
	}
	state = "SUBSCRIPTION_STATE_EXPIRED"
	status, err = s.Status(ctx, 7)
	if err != nil || status.Active {
		t.Fatal("revoked entitlement remained active", err)
	}
	unavailable = true
	if status, err = s.Status(ctx, 7); err == nil || status.Active {
		t.Fatal("verification outage granted access")
	}
}
