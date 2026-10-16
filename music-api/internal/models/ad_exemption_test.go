package models

import (
	"testing"
	"time"
)

func TestAdExemptionOnlyWaivesFunding(t *testing.T) {
	c := AdCampaign{Status: CampaignStatusApproved, BudgetAmount: 10000}
	if c.CheckDeliverability(0, 1, 1, time.Now()).IsDeliverable {
		t.Fatal("ordinary ad was allowed unpaid")
	}
	c.PaymentExempt = true
	if !c.CheckDeliverability(0, 1, 1, time.Now()).IsDeliverable {
		t.Fatal("exempt ad required payment")
	}
	if c.CheckDeliverability(0, 0, 1, time.Now()).IsDeliverable {
		t.Fatal("exemption bypassed moderation")
	}
	if c.CheckDeliverability(0, 1, 0, time.Now()).IsDeliverable {
		t.Fatal("exemption bypassed inventory")
	}
	c.Status = CampaignStatusDraft
	if c.CheckDeliverability(0, 1, 1, time.Now()).IsDeliverable {
		t.Fatal("exemption bypassed review")
	}
	c.PlanSnapshot = &PlanSnapshot{PriceAmount: 25000}
	if c.RequiredFunding() != 25000 {
		t.Fatal("frozen price not used")
	}
}
