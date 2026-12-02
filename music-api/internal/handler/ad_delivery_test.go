package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"music-api/internal/models"
	"music-api/internal/services"
)

type fakeAdDeliveryService struct {
	getEligibleAdsFn func(ctx context.Context, placement string, excludeCampaignIDs []int64, limit int) (*models.AdDeliveryResponse, error)
	recordEventFn    func(ctx context.Context, input models.AdDeliveryEventInput, userID *int64) error
}

func (f *fakeAdDeliveryService) GetEligibleAds(ctx context.Context, placement string, excludeCampaignIDs []int64, limit int) (*models.AdDeliveryResponse, error) {
	if f.getEligibleAdsFn != nil {
		return f.getEligibleAdsFn(ctx, placement, excludeCampaignIDs, limit)
	}
	return &models.AdDeliveryResponse{
		Placement: placement,
		Ads: []models.AdDeliveryItem{
			{
				AdID:           "ad_3_1",
				CampaignID:     3,
				CreativeID:     1,
				PlacementID:    3,
				Placement:      placement,
				Name:           "Reels Spotlight",
				MediaType:      "video",
				MIMEType:       "video/mp4",
				MediaURL:       "https://media.salemx.com.ng/ads/video.mp4",
				DestinationURL: "https://www.salemx.com.ng",
				CTALabel:       "Learn More",
				AdvertiserName: "SalemX",
			},
		},
	}, nil
}

func (f *fakeAdDeliveryService) RecordEvent(ctx context.Context, input models.AdDeliveryEventInput, userID *int64) error {
	if f.recordEventFn != nil {
		return f.recordEventFn(ctx, input, userID)
	}
	if input.EventType == "impression" {
		if input.VisibilityPercentage != nil && *input.VisibilityPercentage < 50.0 {
			return services.ErrVisibilityThresholdNotMet
		}
		if input.DurationMS != nil && *input.DurationMS < 1000 {
			return services.ErrVisibilityThresholdNotMet
		}
	}
	return nil
}

func TestAdDelivery_GetDelivery(t *testing.T) {
	svc := &fakeAdDeliveryService{}
	h := NewAdDeliveryHandler(svc)

	t.Run("missing placement returns 400", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/api/v1/ads/delivery", nil)
		w := httptest.NewRecorder()
		h.GetDelivery(w, req)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("expected 400, got %d", w.Code)
		}
	})

	t.Run("valid placement returns delivered ads with public fields only", func(t *testing.T) {
		req := httptest.NewRequest("GET", "/api/v1/ads/delivery?placement=reels_feed_video", nil)
		w := httptest.NewRecorder()
		h.GetDelivery(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", w.Code)
		}

		var resp models.AdDeliveryResponse
		if err := json.NewDecoder(w.Body).Decode(&resp); err != nil {
			t.Fatalf("failed to decode response: %v", err)
		}
		if len(resp.Ads) != 1 {
			t.Fatalf("expected 1 ad, got %d", len(resp.Ads))
		}
		ad := resp.Ads[0]
		if ad.MediaURL == "" || ad.DestinationURL == "" || ad.AdvertiserName == "" {
			t.Fatalf("expected public fields populated, got %+v", ad)
		}
	})

	t.Run("music_audio_interstitial delivers approved MP3 audio creative", func(t *testing.T) {
		dur := 8.0
		audioSvc := &fakeAdDeliveryService{
			getEligibleAdsFn: func(ctx context.Context, placement string, excludeCampaignIDs []int64, limit int) (*models.AdDeliveryResponse, error) {
				if placement != "music_audio_interstitial" {
					t.Fatalf("unexpected placement %q", placement)
				}
				return &models.AdDeliveryResponse{
					Placement: placement,
					Ads: []models.AdDeliveryItem{
						{
							AdID:            "ad_10_52",
							CampaignID:      10,
							CreativeID:      52,
							PlacementID:     1,
							Placement:       "music_audio_interstitial",
							Name:            "8s Test Voice Clip",
							MediaType:       models.MediaTypeAudio,
							MIMEType:        "audio/mpeg",
							MediaURL:        "https://media.salemx.com.ng/ads/1/10/test-voice.mp3",
							DurationSeconds: &dur,
							DestinationURL:  "https://salemx.com.ng",
							CTALabel:        "Visit Site",
							AdvertiserName:  "SalemX",
						},
					},
				}, nil
			},
		}
		audioHandler := NewAdDeliveryHandler(audioSvc)
		req := httptest.NewRequest("GET", "/api/v1/ads/delivery?placement=music_audio_interstitial", nil)
		w := httptest.NewRecorder()
		audioHandler.GetDelivery(w, req)

		if w.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d", w.Code)
		}

		var resp models.AdDeliveryResponse
		if err := json.NewDecoder(w.Body).Decode(&resp); err != nil {
			t.Fatalf("failed to decode response: %v", err)
		}
		if len(resp.Ads) != 1 {
			t.Fatalf("expected 1 audio ad, got %d", len(resp.Ads))
		}
		ad := resp.Ads[0]
		if ad.Placement != "music_audio_interstitial" || ad.MediaType != models.MediaTypeAudio || ad.MIMEType != "audio/mpeg" {
			t.Fatalf("unexpected audio ad payload: %+v", ad)
		}
	})
}

func TestAdDelivery_RecordEvent(t *testing.T) {
	svc := &fakeAdDeliveryService{}
	h := NewAdDeliveryHandler(svc)

	t.Run("rejects impression below visibility threshold (duration < 1000ms)", func(t *testing.T) {
		vis := 60.0
		dur := 400 // Less than 1000ms!
		body, _ := json.Marshal(models.AdDeliveryEventInput{
			CampaignID:           3,
			CreativeID:           1,
			EventType:            "impression",
			IdempotencyKey:       "key-under-threshold",
			VisibilityPercentage: &vis,
			DurationMS:           &dur,
		})
		req := httptest.NewRequest("POST", "/api/v1/ads/events", bytes.NewReader(body))
		w := httptest.NewRecorder()
		h.RecordEvent(w, req)
		if w.Code != http.StatusUnprocessableEntity {
			t.Fatalf("expected 422 for visibility threshold failure, got %d", w.Code)
		}
	})

	t.Run("rejects impression below visibility percentage (< 50%)", func(t *testing.T) {
		vis := 30.0 // Less than 50%!
		dur := 2000
		body, _ := json.Marshal(models.AdDeliveryEventInput{
			CampaignID:           3,
			CreativeID:           1,
			EventType:            "impression",
			IdempotencyKey:       "key-under-50pct",
			VisibilityPercentage: &vis,
			DurationMS:           &dur,
		})
		req := httptest.NewRequest("POST", "/api/v1/ads/events", bytes.NewReader(body))
		w := httptest.NewRecorder()
		h.RecordEvent(w, req)
		if w.Code != http.StatusUnprocessableEntity {
			t.Fatalf("expected 422 for visibility percentage failure, got %d", w.Code)
		}
	})

	t.Run("accepts impression meeting documented threshold (>= 50% and >= 1000ms)", func(t *testing.T) {
		vis := 80.0
		dur := 1500
		body, _ := json.Marshal(models.AdDeliveryEventInput{
			CampaignID:           3,
			CreativeID:           1,
			EventType:            "impression",
			IdempotencyKey:       "key-valid-imp",
			VisibilityPercentage: &vis,
			DurationMS:           &dur,
		})
		req := httptest.NewRequest("POST", "/api/v1/ads/events", bytes.NewReader(body))
		w := httptest.NewRecorder()
		h.RecordEvent(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200 for valid impression, got %d (body: %s)", w.Code, w.Body.String())
		}
	})

	t.Run("records valid click with idempotency key", func(t *testing.T) {
		body, _ := json.Marshal(models.AdDeliveryEventInput{
			CampaignID:     3,
			CreativeID:     1,
			EventType:      "click",
			IdempotencyKey: "key-valid-click-1",
			Metadata: map[string]any{
				"destination_url": "https://www.salemx.com.ng",
			},
		})
		req := httptest.NewRequest("POST", "/api/v1/ads/events", bytes.NewReader(body))
		w := httptest.NewRecorder()
		h.RecordEvent(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("expected 200 for valid click, got %d", w.Code)
		}
	})
}
