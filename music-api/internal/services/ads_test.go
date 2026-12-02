package services

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"strings"
	"testing"

	"music-api/internal/models"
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
		// Legitimate upload-generated production URLs
		"https://media.salemx.com.ng/ads/1/banner.jpg",
		"https://media.salemx.com.ng/ads/42/100/creative.png",
		"https://media.salemx.com.ng:443/ads/1/banner.jpg", // explicit standard port 443

		// Cloudflare R2 direct public endpoints
		"https://salemx.r2.cloudflarestorage.com/ads/1/banner.jpg",
		"https://pub-abc123xyz.r2.dev/ads/1/video.mp4",

		// Established Salemx media origins
		"https://cdn.salemx.com/ads/1/creative.png",
		"https://media.salemx.com/ads/1/audio.mp3",
	}

	for _, u := range validURLs {
		if err := ValidateCreativeMediaURL(u); err != nil {
			t.Fatalf("expected media URL %q to be valid, got: %v", u, err)
		}
		if err := ValidateCreativeMediaOrigin(u); err != nil {
			t.Fatalf("expected ValidateCreativeMediaOrigin for %q to be valid, got: %v", u, err)
		}
	}

	invalidURLs := []string{
		"",
		"   ",
		// Unsupported scheme
		"http://media.salemx.com.ng/ads/1/image.jpg",
		"http://cdn.salemx.com/ads/1/image.jpg",
		"ftp://media.salemx.com.ng/ads/1/banner.jpg",
		"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAUA",
		"javascript:alert(1)",

		// Deceptive suffix & subdomain attacks
		"https://media.salemx.com.ng.evil.example/ads/1/banner.jpg",
		"https://media.salemx.com.ng.attacker.com/ads/1/banner.jpg",
		"https://evil-media.salemx.com.ng/ads/1/banner.jpg",
		"https://evil-salemx.com/ads/1/banner.jpg",
		"https://attacker-r2.dev/ads/1/video.mp4",
		"https://attacker.r2.dev.evil.example/ads/1/video.mp4",

		// Wildcard *.salemx.com.ng rejection (only authorized media host allowed)
		"https://random.salemx.com.ng/ads/1/banner.jpg",
		"https://user-content.salemx.com.ng/ads/1/banner.jpg",
		"https://api.salemx.com.ng/ads/1/banner.jpg",

		// Userinfo tricks
		"https://media.salemx.com.ng@evil.example/ads/1/banner.jpg",
		"https://user:password@media.salemx.com.ng/ads/1/banner.jpg",
		"https://admin@media.salemx.com.ng/ads/1/banner.jpg",

		// Non-standard port attacks
		"https://media.salemx.com.ng:8080/ads/1/banner.jpg",
		"https://media.salemx.com.ng:1337/ads/1/banner.jpg",
		"https://media.salemx.com.ng:80/ads/1/banner.jpg",

		// Untrusted 3rd party domains
		"https://evil-attacker.com/malicious.jpg",
		"https://untrusted-storage.blob.core.windows.net/ads/img.png",
		"https://s3.amazonaws.com/untrusted-bucket/img.jpg",
	}

	for _, u := range invalidURLs {
		if err := ValidateCreativeMediaURL(u); err == nil {
			t.Fatalf("expected media URL %q to be rejected, but validation passed", u)
		}
		if err := ValidateCreativeMediaOrigin(u); err == nil {
			t.Fatalf("expected ValidateCreativeMediaOrigin to reject %q, but validation passed", u)
		}
	}
}

func TestValidateCreativeMediaURL_DynamicConfiguredOrigin(t *testing.T) {
	orig := os.Getenv("R2_PUBLIC_URL")
	defer os.Setenv("R2_PUBLIC_URL", orig)

	// Configure a custom R2 public domain
	customOrigin := "https://custom-cdn.salemx.org"
	os.Setenv("R2_PUBLIC_URL", customOrigin)

	validCustom := "https://custom-cdn.salemx.org/ads/42/1/promo.jpg"
	if err := ValidateCreativeMediaOrigin(validCustom); err != nil {
		t.Fatalf("expected dynamically configured R2_PUBLIC_URL %q to be valid, got: %v", validCustom, err)
	}

	// Deceptive lookalike of the custom origin must still fail
	deceptiveCustom := "https://custom-cdn.salemx.org.evil.example/ads/42/1/promo.jpg"
	if err := ValidateCreativeMediaOrigin(deceptiveCustom); err == nil {
		t.Fatalf("expected deceptive lookalike %q to be rejected, but passed", deceptiveCustom)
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

func TestPrepareCreativeMediaUpload_MP3AudioValidationAndStorage(t *testing.T) {
	id3MP3 := append([]byte("ID3\x03\x00\x00\x00\x00\x00\x00"), bytes.Repeat([]byte{0xFF, 0xFB, 0x90, 0x00}, 64)...)
	frameSyncMP3 := bytes.Repeat([]byte{0xFF, 0xFB, 0x90, 0x00}, 64)

	t.Run("accepts ID3-tagged MP3 and stores as audio creative via R2StorageService", func(t *testing.T) {
		mediaType, mimeType, outName, reader, err := prepareCreativeMediaUpload(
			bytes.NewReader(id3MP3),
			"Test Voice Ad.mp3",
			"audio/mpeg",
		)
		if err != nil {
			t.Fatalf("expected valid ID3 MP3, got error: %v", err)
		}
		if mediaType != models.MediaTypeAudio {
			t.Fatalf("expected mediaType %q, got %q", models.MediaTypeAudio, mediaType)
		}
		if mimeType != "audio/mpeg" {
			t.Fatalf("expected mimeType audio/mpeg, got %q", mimeType)
		}

		storage := NewTestR2StorageService("https://media.salemx.com.ng", "salemx-test")
		res, err := storage.UploadAudio(context.Background(), reader, outName, "ads/10/25")
		if err != nil {
			t.Fatalf("UploadAudio failed: %v", err)
		}
		if !strings.HasPrefix(res.Key, "ads/10/25/") || !strings.HasSuffix(res.Key, ".mp3") {
			t.Fatalf("unexpected R2 object key %q", res.Key)
		}
		if err := ValidateR2StorageKey(res.Key, 10, 25); err != nil {
			t.Fatalf("ValidateR2StorageKey failed for %q: %v", res.Key, err)
		}
		if err := ValidateCreativeMediaURL(res.URL); err != nil {
			t.Fatalf("ValidateCreativeMediaURL failed for %q: %v", res.URL, err)
		}
	})

	t.Run("accepts raw MPEG frame-sync MP3 with audio/mp3 or octet-stream content type", func(t *testing.T) {
		for _, ct := range []string{"audio/mp3", "application/octet-stream", ""} {
			mediaType, mimeType, _, reader, err := prepareCreativeMediaUpload(
				bytes.NewReader(frameSyncMP3),
				"spot.mp3",
				ct,
			)
			if err != nil {
				t.Fatalf("expected MP3 with content-type %q to pass, got: %v", ct, err)
			}
			if mediaType != models.MediaTypeAudio || mimeType != "audio/mpeg" {
				t.Fatalf("unexpected result for %q: mediaType=%q mimeType=%q", ct, mediaType, mimeType)
			}
			allBytes, err := io.ReadAll(reader)
			if err != nil || !bytes.Equal(allBytes, frameSyncMP3) {
				t.Fatalf("expected full byte-for-byte MP3 stream preserved")
			}
		}
	})

	t.Run("rejects empty, disguised, or non-MP3 audio files", func(t *testing.T) {
		cases := []struct {
			name string
			data []byte
			file string
			ct   string
		}{
			{"empty mp3", []byte{}, "empty.mp3", "audio/mpeg"},
			{"disguised wav as mp3", []byte("RIFF\x00\x00\x00\x00WAVEfmt "), "fake.mp3", "audio/mpeg"},
			{"plain text as mp3", []byte("not really an mp3 file"), "notes.mp3", "audio/mpeg"},
			{"wav file", []byte("RIFF\x00\x00\x00\x00WAVEfmt "), "spot.wav", "audio/wav"},
			{"ogg file", []byte("OggS\x00\x02"), "spot.ogg", "audio/ogg"},
		}

		for _, tc := range cases {
			_, _, _, _, err := prepareCreativeMediaUpload(bytes.NewReader(tc.data), tc.file, tc.ct)
			if err == nil || !errors.Is(err, ErrInvalidInput) {
				t.Fatalf("%s: expected ErrInvalidInput, got %v", tc.name, err)
			}
		}
	})
}
