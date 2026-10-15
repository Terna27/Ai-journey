package services

import (
	"testing"
)

func TestValidateDestinationURL(t *testing.T) {
	validURLs := []string{
		"https://salemx.com",
		"http://example.com/promo?ref=ads",
		"https://sub.domain.co.uk/path/to/page#anchor",
		"https://artist.salemx.com/album/456",
		"https://www.apple.com/music",
	}

	for _, u := range validURLs {
		if err := ValidateDestinationURL(u); err != nil {
			t.Fatalf("expected URL %q to be valid, got err: %v", u, err)
		}
	}

	invalidURLs := []string{
		"",
		"   ",
		"javascript:alert(1)",
		"data:text/html,<script>alert(1)</script>",
		"ftp://files.example.com",
		"file:///etc/passwd",
		"https://user:pass@example.com",
		"not-a-url",
		"://missing-scheme.com",
		// SSRF & private IP / loopback vectors
		"http://localhost/admin",
		"http://127.0.0.1:8080/metrics",
		"http://10.0.0.1/status",
		"http://172.16.0.5/api",
		"http://192.168.1.1/router",
		"http://169.254.169.254/latest/meta-data/",
		"http://server.local/internal",
		"http://backend.internal:3000",
	}

	for _, u := range invalidURLs {
		if err := ValidateDestinationURL(u); err == nil {
			t.Fatalf("expected URL %q to be invalid, but validation succeeded", u)
		}
	}
}

func TestValidateCreativeMediaURL(t *testing.T) {
	validURLs := []string{
		"https://salemx.r2.cloudflarestorage.com/ads/1/banner.jpg",
		"https://pub-abc123xyz.r2.dev/ads/1/video.mp4",
		"https://cdn.salemx.com/ads/1/creative.png",
		"https://media.salemx.com/ads/1/audio.mp3",
	}

	for _, u := range validURLs {
		if err := ValidateCreativeMediaURL(u); err != nil {
			t.Fatalf("expected media URL %q to be valid, got: %v", u, err)
		}
	}

	invalidURLs := []string{
		"",
		"http://cdn.salemx.com/ads/1/image.jpg", // HTTP rejected (must be HTTPS)
		"https://evil-attacker.com/malicious.jpg",
		"https://untrusted-storage.blob.core.windows.net/ads/img.png",
		"https://s3.amazonaws.com/untrusted-bucket/img.jpg",
	}

	for _, u := range invalidURLs {
		if err := ValidateCreativeMediaURL(u); err == nil {
			t.Fatalf("expected media URL %q to be rejected, but validation passed", u)
		}
	}
}

func TestValidateR2StorageKey(t *testing.T) {
	advertiserID := int64(42)
	campaignID := int64(100)

	validKeys := []string{
		"ads/42/banner.jpg",
		"ads/42/100/creative.png",
		"ads/42/subfolder/track.mp3",
	}

	for _, k := range validKeys {
		if err := ValidateR2StorageKey(k, advertiserID, campaignID); err != nil {
			t.Fatalf("expected key %q to be valid for advertiser %d, got err: %v", k, advertiserID, err)
		}
	}

	invalidKeys := []string{
		"",
		"   ",
		"../secrets/key.pem",
		"ads/42/../escaped.png",
		"/ads/42/leading-slash.jpg",
		"\\ads\\42\\windows-path.jpg",
		"ads/99/banner.jpg", // unauthorized advertiser ID 99 vs 42
		"ads/43/100/creative.png",
		"music/audio/track-123.mp3", // must be within ads/ namespace
		"user/avatars/avatar.png",
	}

	for _, k := range invalidKeys {
		if err := ValidateR2StorageKey(k, advertiserID, campaignID); err == nil {
			t.Fatalf("expected key %q to be rejected for advertiser %d, but validation succeeded", k, advertiserID)
		}
	}
}

func TestValidateR2StorageKey_CampaignFolder(t *testing.T) {
	advID := int64(10)
	campaignID := int64(25)

	// Valid namespace: ads/{advertiser_id}/{campaign_id}/*
	validKey := "ads/10/25/banner.png"
	if err := ValidateR2StorageKey(validKey, advID, campaignID); err != nil {
		t.Fatalf("expected valid key %q, got error: %v", validKey, err)
	}

	// Mismatched advertiser ID
	wrongAdvKey := "ads/99/25/banner.png"
	if err := ValidateR2StorageKey(wrongAdvKey, advID, campaignID); err == nil {
		t.Fatalf("expected error for mismatched advertiser key %q, got nil", wrongAdvKey)
	}

	// Old legacy format without advertiser ID prefix: ads/campaigns/{id}/*
	oldKey := "ads/campaigns/25/banner.png"
	if err := ValidateR2StorageKey(oldKey, advID, campaignID); err == nil {
		t.Fatalf("expected error for key without advertiser prefix %q, got nil", oldKey)
	}
}
