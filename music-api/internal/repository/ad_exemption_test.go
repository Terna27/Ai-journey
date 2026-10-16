package repository

import (
	"context"
	"fmt"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"music-api/internal/models"
	"os"
	"testing"
	"time"
)

func TestAdExemptionOwnershipAndAudit(t *testing.T) {
	url := os.Getenv("PARTY_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("database fixture not configured")
	}
	ctx := context.Background()
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	cfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	schema := fmt.Sprintf("ad_exempt_%d", time.Now().UnixNano())
	if _, err = db.Exec(ctx, `CREATE SCHEMA `+schema+`; SET search_path TO `+schema+`; CREATE TABLE users(id BIGINT PRIMARY KEY,platform_role TEXT); INSERT INTO users VALUES(1,'SUPER_ADMIN'),(2,'ADMIN'),(3,'USER');CREATE TABLE audit_log(actor_user_id BIGINT,action TEXT,target_type TEXT,target_id TEXT,metadata JSONB);`); err != nil {
		t.Fatal(err)
	}
	defer db.Exec(ctx, `DROP SCHEMA `+schema+` CASCADE`)
	for _, name := range []string{"0060_advertising_core.up.sql", "0062_super_admin_ad_exemption.up.sql"} {
		sql, err := os.ReadFile("../../migrations/" + name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, string(sql)); err != nil {
			t.Fatal(err)
		}
	}
	if _, err = db.Exec(ctx, `INSERT INTO advertisers(id,user_id,display_name,contact_email)VALUES(1,1,'Super','s@example.com'),(2,2,'Admin','a@example.com'),(3,3,'User','u@example.com')`); err != nil {
		t.Fatal(err)
	}
	repo := NewAdCampaignRepository(db)
	for _, tc := range []struct {
		actor    int
		adv      int64
		expected bool
	}{{1, 1, true}, {2, 2, false}, {3, 3, false}, {1, 3, false}, {0, 1, false}} {
		c, err := repo.CreateForUser(ctx, &models.AdCampaign{AdvertiserID: tc.adv, Name: "Campaign", Objective: models.CampaignObjectiveBrandAwareness, BudgetAmount: 10000, PaymentExempt: true}, nil, tc.actor)
		if err != nil {
			t.Fatal(err)
		}
		if c.PaymentExempt != tc.expected {
			t.Fatalf("actor=%d owner=%d exemption=%v", tc.actor, tc.adv, c.PaymentExempt)
		}
	}
	var count int
	if err = db.QueryRow(ctx, `SELECT count(*) FROM audit_log WHERE action='AD_CAMPAIGN_PAYMENT_EXEMPT'`).Scan(&count); err != nil || count != 1 {
		t.Fatalf("audit count=%d err=%v", count, err)
	}
	if err = db.QueryRow(ctx, `SELECT count(*) FROM ad_payments`).Scan(&count); err != nil || count != 0 {
		t.Fatal("free ads created payment records", err)
	}
	// Demotion takes effect on the next creation and cannot reuse a cached role.
	if _, err = db.Exec(ctx, `UPDATE users SET platform_role='USER' WHERE id=1`); err != nil {
		t.Fatal(err)
	}
	c, err := repo.CreateForUser(ctx, &models.AdCampaign{AdvertiserID: 1, Name: "After demotion", Objective: models.CampaignObjectiveBrandAwareness, BudgetAmount: 10000}, nil, 1)
	if err != nil || c.PaymentExempt {
		t.Fatalf("demoted creator: %#v %v", c, err)
	}
	if _, err = db.Exec(ctx, `INSERT INTO ad_payments(advertiser_id,campaign_id,provider,reference,amount,currency,status,metadata) VALUES(1,$1,'paystack','test-reference',1000,'NGN','paid','{"domain":"test"}'),(1,$1,'paystack','live-reference',2000,'NGN','paid','{"domain":"live"}'),(1,$1,'paystack','legacy-reference',3000,'NGN','paid','{}')`, c.ID); err != nil {
		t.Fatal(err)
	}
	payments := NewAdPaymentRepository(db)
	live, err := payments.GetTotalVerifiedPaidForCampaign(ctx, c.ID, "live")
	if err != nil || live != 2000 {
		t.Fatalf("live funding includes tests or legacy: %d %v", live, err)
	}
	test, err := payments.GetTotalVerifiedPaidForCampaign(ctx, c.ID, "test")
	if err != nil || test != 1000 {
		t.Fatalf("test funding mixed environments: %d %v", test, err)
	}

	var before int
	_ = db.QueryRow(ctx, `SELECT count(*) FROM ad_campaigns`).Scan(&before)
	if _, err = db.Exec(ctx, `UPDATE users SET platform_role='SUPER_ADMIN' WHERE id=1;DROP TABLE audit_log`); err != nil {
		t.Fatal(err)
	}
	_, err = repo.CreateForUser(ctx, &models.AdCampaign{AdvertiserID: 1, Name: "Audit unavailable", Objective: models.CampaignObjectiveBrandAwareness, BudgetAmount: 10000}, nil, 1)
	if err == nil {
		t.Fatal("unaudited free campaign committed")
	}
	var after int
	_ = db.QueryRow(ctx, `SELECT count(*) FROM ad_campaigns`).Scan(&after)
	if before != after {
		t.Fatal("failed audit did not roll back creation")
	}

}
