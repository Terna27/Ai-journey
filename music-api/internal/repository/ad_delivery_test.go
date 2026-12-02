package repository

import (
	"os"
	"testing"

	"music-api/internal/models"
)

func TestAdDeliveryRepository_Eligibility(t *testing.T) {
	db, ctx, schema := setupDisposableTestDB(t)

	if _, err := db.Exec(ctx, `CREATE SCHEMA `+schema+`; SET search_path TO `+schema+`, public; CREATE TABLE users(id BIGINT PRIMARY KEY,platform_role TEXT); INSERT INTO users VALUES(1,'SUPER_ADMIN'),(2,'USER');`); err != nil {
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

	// Create active advertiser (user 1, super admin) and ordinary advertiser (user 2)
	if _, err := db.Exec(ctx, `
		INSERT INTO advertisers(id, user_id, display_name, contact_email, status)
		VALUES (1, 1, 'SalemX Global', 'admin@salemx.com', 'active'),
		       (2, 2, 'Ordinary Brand', 'brand@example.com', 'active'),
		       (3, 2, 'Suspended Brand', 'susp@example.com', 'suspended');
	`); err != nil {
		t.Fatal(err)
	}

	// Placements: 2 = music_feed_banner (image), 3 = reels_feed_video (video)
	// Create Campaign A: Super Admin exempt, active, within schedule
	// Has video creative (approved)
	if _, err := db.Exec(ctx, `
		INSERT INTO ad_campaigns(id, advertiser_id, name, objective, budget_amount, status, payment_exempt, start_date, end_date)
		VALUES (10, 1, 'SalemX Video Ad', 'brand_awareness', 5000000, 'active', TRUE, NOW() - INTERVAL '1 hour', NOW() + INTERVAL '1 day');

		INSERT INTO ad_campaign_placements(campaign_id, placement_id) VALUES (10, 2), (10, 3);

		INSERT INTO ad_creatives(id, campaign_id, name, media_type, mime_type, r2_key, r2_bucket, public_url, file_size_bytes, destination_url, moderation_status)
		VALUES (101, 10, 'Reel Video', 'video', 'video/mp4', 'k1', 'b1', 'https://media.salemx.com/v1.mp4', 1000, 'https://salemx.com.ng', 'approved');
	`); err != nil {
		t.Fatal(err)
	}

	repo := NewAdDeliveryRepository(db)

	t.Run("video creative qualifies for reels_feed_video", func(t *testing.T) {
		ads, err := repo.GetEligibleAds(ctx, "reels_feed_video", "test", nil, 10)
		if err != nil {
			t.Fatal(err)
		}
		if len(ads) != 1 || ads[0].CreativeID != 101 {
			t.Fatalf("expected creative 101, got %+v", ads)
		}
		if ads[0].MediaType != "video" {
			t.Fatalf("expected media type video, got %s", ads[0].MediaType)
		}
	})

	t.Run("video creative DOES NOT qualify for music_feed_banner (format mismatch)", func(t *testing.T) {
		ads, err := repo.GetEligibleAds(ctx, "music_feed_banner", "test", nil, 10)
		if err != nil {
			t.Fatal(err)
		}
		if len(ads) != 0 {
			t.Fatalf("expected 0 ads due to format mismatch, got %d", len(ads))
		}
	})

	t.Run("image creative qualifies for music_feed_banner once uploaded and approved", func(t *testing.T) {
		if _, err := db.Exec(ctx, `
			INSERT INTO ad_creatives(id, campaign_id, name, media_type, mime_type, r2_key, r2_bucket, public_url, file_size_bytes, destination_url, moderation_status)
			VALUES (102, 10, 'Feed Banner', 'image', 'image/png', 'k2', 'b2', 'https://media.salemx.com/banner.png', 500, 'https://salemx.com.ng', 'approved');
		`); err != nil {
			t.Fatal(err)
		}

		ads, err := repo.GetEligibleAds(ctx, "music_feed_banner", "test", nil, 10)
		if err != nil {
			t.Fatal(err)
		}
		if len(ads) != 1 || ads[0].CreativeID != 102 {
			t.Fatalf("expected creative 102 for music_feed_banner, got %+v", ads)
		}
	})

	t.Run("approved MP3 audio creative qualifies for music_audio_interstitial when placement is active in test", func(t *testing.T) {
		if _, err := db.Exec(ctx, `
			UPDATE ad_placements SET is_active = TRUE WHERE identifier = 'music_audio_interstitial';
			INSERT INTO ad_campaign_placements(campaign_id, placement_id)
			SELECT 10, id FROM ad_placements WHERE identifier = 'music_audio_interstitial';
			INSERT INTO ad_creatives(id, campaign_id, name, media_type, mime_type, r2_key, r2_bucket, public_url, file_size_bytes, duration_seconds, destination_url, moderation_status)
			VALUES (103, 10, 'Test Voice Clip 8s', 'audio', 'audio/mpeg', 'ads/1/10/test-voice.mp3', 'b2', 'https://media.salemx.com/ads/1/10/test-voice.mp3', 64000, 8, 'https://salemx.com.ng', 'approved');
		`); err != nil {
			t.Fatal(err)
		}

		ads, err := repo.GetEligibleAds(ctx, "music_audio_interstitial", "test", nil, 10)
		if err != nil {
			t.Fatal(err)
		}
		foundAudio := false
		for _, ad := range ads {
			if ad.CreativeID == 101 {
				t.Fatalf("video creative 101 must not qualify for music_audio_interstitial")
			}
			if ad.CreativeID == 103 && ad.MediaType == "audio" && ad.MIMEType == "audio/mpeg" {
				foundAudio = true
			}
		}
		if !foundAudio {
			t.Fatalf("expected approved audio creative 103 for music_audio_interstitial, got %+v", ads)
		}
	})

	t.Run("exclude_ids prevents duplicate deliveries", func(t *testing.T) {
		ads, err := repo.GetEligibleAds(ctx, "reels_feed_video", "test", []int64{10}, 10)
		if err != nil {
			t.Fatal(err)
		}
		if len(ads) != 0 {
			t.Fatalf("expected 0 ads when excluded, got %d", len(ads))
		}
	})

	t.Run("record event with idempotency protection", func(t *testing.T) {
		vis := 75.0
		dur := 1500
		pID := int64(3)
		input := models.AdDeliveryEventInput{
			CampaignID:           10,
			CreativeID:           101,
			PlacementID:          &pID,
			EventType:            "impression",
			IdempotencyKey:       "idem-test-1",
			SessionID:            "sess-1",
			VisibilityPercentage: &vis,
			DurationMS:           &dur,
		}

		err := repo.RecordEvent(ctx, input, nil)
		if err != nil {
			t.Fatalf("expected first insert to succeed, got %v", err)
		}

		// Duplicate call returns ErrDuplicateAdEvent
		err = repo.RecordEvent(ctx, input, nil)
		if err != ErrDuplicateAdEvent {
			t.Fatalf("expected ErrDuplicateAdEvent, got %v", err)
		}
	})
}
