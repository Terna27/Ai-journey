package services

import (
	"context"
	"testing"

	"music-api/internal/models"
)

func TestAdDeliveryService_Validation(t *testing.T) {
	svc := &adDeliveryService{}

	t.Run("RecordEvent requires valid event_type", func(t *testing.T) {
		err := svc.RecordEvent(context.Background(), models.AdDeliveryEventInput{
			CampaignID:     1,
			CreativeID:     1,
			EventType:      "unknown_event",
			IdempotencyKey: "key-1",
		}, nil)
		if err != ErrInvalidAdEventType {
			t.Fatalf("expected ErrInvalidAdEventType, got %v", err)
		}
	})

	t.Run("RecordEvent requires idempotency_key", func(t *testing.T) {
		err := svc.RecordEvent(context.Background(), models.AdDeliveryEventInput{
			CampaignID: 1,
			CreativeID: 1,
			EventType:  "impression",
		}, nil)
		if err != ErrMissingIdempotencyKey {
			t.Fatalf("expected ErrMissingIdempotencyKey, got %v", err)
		}
	})

	t.Run("RecordEvent rejects impression below 50% visibility", func(t *testing.T) {
		vis := 49.0
		dur := 2000
		err := svc.RecordEvent(context.Background(), models.AdDeliveryEventInput{
			CampaignID:           1,
			CreativeID:           1,
			EventType:            "impression",
			IdempotencyKey:       "key-vis",
			VisibilityPercentage: &vis,
			DurationMS:           &dur,
		}, nil)
		if err == nil || !errorsIs(err, ErrVisibilityThresholdNotMet) {
			t.Fatalf("expected ErrVisibilityThresholdNotMet, got %v", err)
		}
	})

	t.Run("RecordEvent rejects impression below 1000ms duration", func(t *testing.T) {
		vis := 80.0
		dur := 900
		err := svc.RecordEvent(context.Background(), models.AdDeliveryEventInput{
			CampaignID:           1,
			CreativeID:           1,
			EventType:            "impression",
			IdempotencyKey:       "key-dur",
			VisibilityPercentage: &vis,
			DurationMS:           &dur,
		}, nil)
		if err == nil || !errorsIs(err, ErrVisibilityThresholdNotMet) {
			t.Fatalf("expected ErrVisibilityThresholdNotMet, got %v", err)
		}
	})

	t.Run("RecordEvent rejects click with malformed destination URL", func(t *testing.T) {
		err := svc.RecordEvent(context.Background(), models.AdDeliveryEventInput{
			CampaignID:     1,
			CreativeID:     1,
			EventType:      "click",
			IdempotencyKey: "key-click",
			Metadata: map[string]any{
				"destination_url": "javascript:alert(1)",
			},
		}, nil)
		if err != ErrInvalidDestinationURL {
			t.Fatalf("expected ErrInvalidDestinationURL, got %v", err)
		}
	})
}

func errorsIs(err error, target error) bool {
	if err == nil || target == nil {
		return err == target
	}
	return err == target || (err.Error() != "" && target.Error() != "" && (len(err.Error()) >= len(target.Error()) && err.Error()[:len(target.Error())] == target.Error()))
}
