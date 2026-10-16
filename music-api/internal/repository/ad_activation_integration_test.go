package repository

import (
	"errors"
	"os"
	"testing"

	"music-api/internal/models"
)

func TestAdCampaignRepository_ActivateTransitionsAndSafeguards(t *testing.T) {
	db, ctx, schema := setupDisposableTestDB(t)

	// Setup isolated test schema and migration tables
	if _, err := db.Exec(ctx, `CREATE SCHEMA `+schema+`; SET search_path TO `+schema+`, public; CREATE TABLE users(id BIGINT PRIMARY KEY, platform_role TEXT); INSERT INTO users VALUES(1, 'SUPER_ADMIN'), (2, 'USER'); CREATE TABLE audit_log(id BIGSERIAL PRIMARY KEY, actor_user_id BIGINT, action TEXT, target_type TEXT, target_id TEXT, metadata JSONB, created_at TIMESTAMPTZ DEFAULT NOW());`); err != nil {
		t.Fatal(err)
	}

	for _, name := range []string{"0060_advertising_core.up.sql", "0062_super_admin_ad_exemption.up.sql", "0063_ad_delivery_events.up.sql"} {
		sql, err := os.ReadFile("../../migrations/" + name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, string(sql)); err != nil {
			t.Fatal(err)
		}
	}

	// Insert advertisers: 1 (Super Admin, User 1), 2 (Ordinary Brand, User 2)
	if _, err := db.Exec(ctx, `
		INSERT INTO advertisers(id, user_id, display_name, contact_email, status)
		VALUES (1, 1, 'SalemX Global', 'admin@salemx.com', 'active'),
		       (2, 2, 'Ordinary Brand', 'brand@example.com', 'active');
	`); err != nil {
		t.Fatal(err)
	}

	repo := NewAdCampaignRepository(db)

	// 1. Eligible approved, payment-exempt campaign transitions to active
	t.Run("eligible approved payment-exempt campaign activates", func(t *testing.T) {
		if _, err := db.Exec(ctx, `
			INSERT INTO ad_campaigns(id, advertiser_id, name, objective, budget_amount, status, payment_exempt, start_date, end_date)
			VALUES (100, 1, 'SalemX Video Ad', 'brand_awareness', 5000000, 'approved', TRUE, NOW() - INTERVAL '1 hour', NOW() + INTERVAL '1 day');
		`); err != nil {
			t.Fatal(err)
		}

		activated, err := repo.Activate(ctx, 100, 1, 1)
		if err != nil {
			t.Fatalf("expected approved campaign to activate, got error: %v", err)
		}
		if activated.Status != models.CampaignStatusActive {
			t.Fatalf("expected status 'active', got %q", activated.Status)
		}

		// Verify audit log entry
		var auditCount int
		var action, targetID string
		if err := db.QueryRow(ctx, `SELECT count(*), action, target_id FROM audit_log WHERE action='ad_campaign.activate' GROUP BY action, target_id`).Scan(&auditCount, &action, &targetID); err != nil {
			t.Fatalf("failed to query audit_log: %v", err)
		}
		if auditCount != 1 || targetID != "100" {
			t.Fatalf("expected 1 audit entry for target 100, got count=%d target=%s", auditCount, targetID)
		}
	})

	// 2. Stale/repeated click on already active campaign is idempotent
	t.Run("idempotent activation of already active campaign", func(t *testing.T) {
		activated, err := repo.Activate(ctx, 100, 1, 1)
		if err != nil {
			t.Fatalf("expected idempotent activation to succeed, got error: %v", err)
		}
		if activated.Status != models.CampaignStatusActive {
			t.Fatalf("expected status 'active', got %q", activated.Status)
		}
	})

	// 3. Draft campaign cannot activate directly
	t.Run("draft campaign activation blocked", func(t *testing.T) {
		if _, err := db.Exec(ctx, `
			INSERT INTO ad_campaigns(id, advertiser_id, name, objective, budget_amount, status, payment_exempt)
			VALUES (101, 1, 'Draft Campaign', 'brand_awareness', 2500000, 'draft', TRUE);
		`); err != nil {
			t.Fatal(err)
		}

		_, err := repo.Activate(ctx, 101, 1, 1)
		if err == nil {
			t.Fatal("expected error activating draft campaign directly")
		}
		if !errors.Is(err, ErrInvalidStatusTransition) {
			t.Fatalf("expected ErrInvalidStatusTransition, got %v", err)
		}
	})

	// 4. Rejected campaign cannot activate directly
	t.Run("rejected campaign activation blocked", func(t *testing.T) {
		if _, err := db.Exec(ctx, `
			INSERT INTO ad_campaigns(id, advertiser_id, name, objective, budget_amount, status, payment_exempt)
			VALUES (102, 1, 'Rejected Campaign', 'brand_awareness', 2500000, 'rejected', TRUE);
		`); err != nil {
			t.Fatal(err)
		}

		_, err := repo.Activate(ctx, 102, 1, 1)
		if err == nil {
			t.Fatal("expected error activating rejected campaign directly")
		}
		if !errors.Is(err, ErrInvalidStatusTransition) {
			t.Fatalf("expected ErrInvalidStatusTransition, got %v", err)
		}
	})

	// 5. Unauthorized advertiser ownership mismatch blocked
	t.Run("unauthorized advertiser ownership mismatch blocked", func(t *testing.T) {
		// Campaign 100 belongs to advertiser 1; attempt to activate with advertiser 2
		_, err := repo.Activate(ctx, 100, 2, 2)
		if err == nil {
			t.Fatal("expected error activating campaign belonging to another advertiser")
		}
		if !errors.Is(err, ErrAdCampaignNotFound) {
			t.Fatalf("expected ErrAdCampaignNotFound, got %v", err)
		}
	})

	// 6. Generic UpdatePermitted blocks metadata edits on approved campaigns
	t.Run("generic UpdatePermitted blocks metadata modification on approved campaign", func(t *testing.T) {
		if _, err := db.Exec(ctx, `
			INSERT INTO ad_campaigns(id, advertiser_id, name, objective, budget_amount, status, payment_exempt)
			VALUES (103, 1, 'Locked Approved', 'brand_awareness', 2500000, 'approved', TRUE);
		`); err != nil {
			t.Fatal(err)
		}

		newName := "Sneaky Name Change"
		_, err := repo.UpdatePermitted(ctx, 103, 1, models.UpdateCampaignInput{
			Name: &newName,
		})
		if err == nil {
			t.Fatal("expected ErrCampaignNotEligibleUpdate when trying to mutate metadata on approved campaign")
		}
		if !errors.Is(err, ErrCampaignNotEligibleUpdate) {
			t.Fatalf("expected ErrCampaignNotEligibleUpdate, got %v", err)
		}
	})
}
