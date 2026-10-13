package services

import (
	"encoding/json"
	"errors"
	"testing"
	"time"
)

func TestPremiumGoogleStateAndBinding(t *testing.T) {
	s := &PremiumService{Secret: "test-secret-long-enough-for-32-characters", Monthly: "premium_monthly", Annual: "premium_annual"}
	now := time.Date(2026, 10, 13, 0, 0, 0, 0, time.UTC)
	for _, test := range []struct {
		state  string
		active bool
	}{{"SUBSCRIPTION_STATE_ACTIVE", true}, {"SUBSCRIPTION_STATE_IN_GRACE_PERIOD", true}, {"SUBSCRIPTION_STATE_CANCELED", true}, {"SUBSCRIPTION_STATE_ON_HOLD", false}, {"SUBSCRIPTION_STATE_PAUSED", false}, {"SUBSCRIPTION_STATE_PENDING", false}, {"SUBSCRIPTION_STATE_EXPIRED", false}, {"unknown", false}} {
		t.Run(test.state, func(t *testing.T) {
			var p playSubscription
			raw := `{"subscriptionState":"` + test.state + `","externalAccountIdentifiers":{"obfuscatedExternalAccountId":"` + s.AccountID(7) + `"},"lineItems":[{"productId":"premium_monthly","expiryTime":"2026-11-13T00:00:00Z","autoRenewingPlan":{"autoRenewEnabled":true}}]}`
			if err := json.Unmarshal([]byte(raw), &p); err != nil {
				t.Fatal(err)
			}
			status, product, err := s.evaluate(7, p, now)
			if err != nil || status.Active != test.active || product != "premium_monthly" || !status.AutoRenew {
				t.Fatalf("unexpected result: %+v %s %v", status, product, err)
			}
			if _, _, err = s.evaluate(8, p, now); !errors.Is(err, ErrPremiumInvalid) {
				t.Fatal("purchase transferred across accounts")
			}
			status, _, _ = s.evaluate(7, p, now.AddDate(0, 2, 0))
			if status.Active {
				t.Fatal("expired purchase remained active")
			}
			p.LineItems[0].ProductID = "unapproved_product"
			if _, _, err = s.evaluate(7, p, now); !errors.Is(err, ErrPremiumInvalid) {
				t.Fatal("unapproved product accepted")
			}
		})
	}
}
func TestPremiumDisabledAndInvalidToken(t *testing.T) {
	s := &PremiumService{}
	if s.Ready() {
		t.Fatal("unconfigured billing enabled")
	}
	if _, err := s.Verify(t.Context(), 1, "anything"); !errors.Is(err, ErrPremiumUnavailable) {
		t.Fatal(err)
	}
}
