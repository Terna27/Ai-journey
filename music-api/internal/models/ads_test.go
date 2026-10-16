package models

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestPlanSnapshotCreation(t *testing.T) {
	plan := &AdvertisingPlan{
		ID:           10,
		Name:         "Growth Momentum",
		Slug:         "growth-momentum",
		PriceAmount:  7500000,
		Currency:     "NGN",
		DurationDays: 14,
		Features:     []string{"music_feed", "reels_interstitial"},
		IsActive:     true,
	}

	snapshot := SnapshotFromPlan(plan)
	if snapshot == nil {
		t.Fatal("expected non-nil snapshot")
	}

	if snapshot.ID != plan.ID || snapshot.Name != plan.Name || snapshot.PriceAmount != plan.PriceAmount {
		t.Fatalf("snapshot mismatch: %+v vs %+v", snapshot, plan)
	}

	plan.Features[0] = "mutated"
	if snapshot.Features[0] == "mutated" {
		t.Fatal("snapshot features should be isolated from subsequent mutations")
	}

	if nilSnapshot := SnapshotFromPlan(nil); nilSnapshot != nil {
		t.Fatal("expected nil snapshot for nil plan")
	}
}

func TestAdvertiserStatusTransitionsAndPrivileges(t *testing.T) {
	// Advertisers must NEVER be able to transition draft directly to approved (privileged)
	draft := &AdCampaign{Status: CampaignStatusDraft}
	if draft.CanAdvertiserTransitionTo(CampaignStatusApproved) {
		t.Fatal("advertisers must not be able to self-approve campaigns")
	}
	if !draft.CanAdvertiserTransitionTo(CampaignStatusPendingReview) {
		t.Fatal("advertisers must be able to submit draft for review")
	}

	// Pending review: cannot self-approve
	pending := &AdCampaign{Status: CampaignStatusPendingReview}
	if pending.CanAdvertiserTransitionTo(CampaignStatusApproved) {
		t.Fatal("advertisers must not be able to self-approve pending campaigns")
	}
	if !pending.CanAdvertiserTransitionTo(CampaignStatusDraft) {
		t.Fatal("advertisers must be able to withdraw pending review back to draft")
	}

	// Admin transition allows approval of pending_review
	if !pending.CanAdminTransitionTo(CampaignStatusApproved) {
		t.Fatal("admin must be able to approve pending review campaigns")
	}

	// Approved campaign transitions
	approved := &AdCampaign{Status: CampaignStatusApproved}
	if !approved.CanAdvertiserTransitionTo(CampaignStatusActive) {
		t.Fatal("advertisers should be able to trigger activation for approved campaigns")
	}

	// Active campaign can be paused
	active := &AdCampaign{Status: CampaignStatusActive}
	if !active.CanAdvertiserTransitionTo(CampaignStatusPaused) {
		t.Fatal("advertisers should be able to pause active campaigns")
	}

	// Paused campaign can be resumed
	paused := &AdCampaign{Status: CampaignStatusPaused}
	if !paused.CanAdvertiserTransitionTo(CampaignStatusActive) {
		t.Fatal("advertisers should be able to resume paused campaigns")
	}
}

func TestCampaignDeliverabilityChecks(t *testing.T) {
	now := time.Now().UTC()
	future := now.Add(7 * 24 * time.Hour)
	past := now.Add(-24 * time.Hour)

	campaign := &AdCampaign{
		ID:           1,
		Status:       CampaignStatusApproved,
		BudgetAmount: 5000000,
		StartDate:    &now,
		EndDate:      &future,
	}

	// 1. Success case: fully funded, approved creative, active placement, valid dates
	res := campaign.CheckDeliverability(5000000, 1, 1, now)
	if !res.IsDeliverable {
		t.Fatalf("expected deliverable, got reasons: %v", res.Reasons)
	}

	// 2. Insufficient funding
	res = campaign.CheckDeliverability(2500000, 1, 1, now)
	if res.IsDeliverable {
		t.Fatal("expected failure due to insufficient funding")
	}

	// 3. No approved creatives
	res = campaign.CheckDeliverability(5000000, 0, 1, now)
	if res.IsDeliverable {
		t.Fatal("expected failure due to no approved creatives")
	}

	// 4. No active placements
	res = campaign.CheckDeliverability(5000000, 1, 0, now)
	if res.IsDeliverable {
		t.Fatal("expected failure due to no active placements")
	}

	// 5. Expired end date
	expiredCampaign := &AdCampaign{
		ID:           2,
		Status:       CampaignStatusApproved,
		BudgetAmount: 5000000,
		StartDate:    &past,
		EndDate:      &past,
	}
	res = expiredCampaign.CheckDeliverability(5000000, 1, 1, now)
	if res.IsDeliverable {
		t.Fatal("expected failure due to expired end date")
	}

	// 6. Unapproved status (e.g. draft)
	draftCampaign := &AdCampaign{
		ID:           3,
		Status:       CampaignStatusDraft,
		BudgetAmount: 5000000,
		EndDate:      &future,
	}
	res = draftCampaign.CheckDeliverability(5000000, 1, 1, now)
	if res.IsDeliverable {
		t.Fatal("expected failure due to draft status")
	}
}

func TestPlacementFormatValidation(t *testing.T) {
	if err := ValidatePlacementFormats([]string{"image", "video"}); err != nil {
		t.Fatalf("expected valid formats to pass, got: %v", err)
	}
	if err := ValidatePlacementFormats([]string{"audio"}); err != nil {
		t.Fatalf("expected audio format to pass, got: %v", err)
	}

	// Empty formats
	if err := ValidatePlacementFormats([]string{}); err == nil {
		t.Fatal("expected error for empty formats")
	}

	// Unsupported formats
	if err := ValidatePlacementFormats([]string{"flash", "image"}); err == nil {
		t.Fatal("expected error for unsupported format")
	}
}

func TestAdvertiserRolePermissions(t *testing.T) {
	// Owner permissions
	if !CanRoleManageCampaigns(AdvertiserRoleOwner) || !CanRoleManageBilling(AdvertiserRoleOwner) || !CanRoleManageMembers(AdvertiserRoleOwner) {
		t.Fatal("owner should have all management permissions")
	}

	// Admin permissions
	if !CanRoleManageCampaigns(AdvertiserRoleAdmin) || !CanRoleManageBilling(AdvertiserRoleAdmin) {
		t.Fatal("admin should have campaign and billing permissions")
	}
	if CanRoleManageMembers(AdvertiserRoleAdmin) {
		t.Fatal("admin should not manage members")
	}

	// Member permissions (read-only)
	if CanRoleManageCampaigns(AdvertiserRoleMember) || CanRoleManageBilling(AdvertiserRoleMember) || CanRoleManageMembers(AdvertiserRoleMember) {
		t.Fatal("member must have read-only access and no management permissions")
	}
}

func TestFeaturesJSONParsing(t *testing.T) {
	raw := []byte(`["feed_banner", "audio_interstitial"]`)
	features, err := ParseFeaturesJSON(raw)
	if err != nil {
		t.Fatalf("unexpected error parsing features: %v", err)
	}
	if len(features) != 2 || features[0] != "feed_banner" {
		t.Fatalf("unexpected parsed features: %+v", features)
	}

	empty, err := ParseFeaturesJSON([]byte{})
	if err != nil || len(empty) != 0 {
		t.Fatalf("expected empty slice for empty bytes, got %+v (err: %v)", empty, err)
	}

	var invalid []byte = []byte(`invalid json`)
	if _, err := ParseFeaturesJSON(invalid); err == nil {
		t.Fatal("expected error parsing invalid JSON")
	}
}

func TestValidators(t *testing.T) {
	if !IsValidAccountType(AccountTypeIndividual) || !IsValidAccountType(AccountTypeCompany) || !IsValidAccountType(AccountTypeOrganization) {
		t.Fatal("expected valid account types to pass")
	}
	if IsValidAccountType("government") {
		t.Fatal("unexpected account type passed")
	}

	if !IsValidCampaignObjective(CampaignObjectiveBrandAwareness) || !IsValidCampaignObjective(CampaignObjectiveTraffic) {
		t.Fatal("expected valid campaign objectives to pass")
	}
	if IsValidCampaignObjective("spam") {
		t.Fatal("invalid objective passed")
	}

	if !IsValidCreativeMediaType(MediaTypeImage) || !IsValidCreativeMediaType(MediaTypeVideo) || !IsValidCreativeMediaType(MediaTypeAudio) {
		t.Fatal("expected valid media types to pass")
	}
	if IsValidCreativeMediaType("exe") {
		t.Fatal("invalid media type passed")
	}
}

func TestAdCampaignWithDetailsJSON(t *testing.T) {
	now := time.Now().UTC()
	details := AdCampaignWithDetails{
		AdCampaign: AdCampaign{
			ID:           1,
			AdvertiserID: 100,
			Name:         "Summer Splash",
			Objective:    CampaignObjectiveBrandAwareness,
			BudgetAmount: 5000000,
			Currency:     "NGN",
			Status:       CampaignStatusDraft,
			CreatedAt:    now,
			UpdatedAt:    now,
		},
		Placements: []AdPlacement{
			{ID: 1, Identifier: "music_audio_interstitial", Name: "Audio Interstitial"},
		},
		Creatives: []AdCreative{
			{ID: 10, Name: "Audio 1", MediaType: MediaTypeAudio, PublicURL: "https://cdn.salemx.com/audio.mp3", DestinationURL: "https://salemx.com"},
		},
	}

	bytes, err := json.Marshal(details)
	if err != nil {
		t.Fatalf("failed to marshal AdCampaignWithDetails: %v", err)
	}

	var parsed map[string]any
	if err := json.Unmarshal(bytes, &parsed); err != nil {
		t.Fatalf("failed to unmarshal JSON: %v", err)
	}

	if parsed["name"] != "Summer Splash" {
		t.Fatalf("expected name 'Summer Splash', got %v", parsed["name"])
	}
	if len(parsed["placements"].([]any)) != 1 {
		t.Fatalf("expected 1 placement, got %v", parsed["placements"])
	}
	if len(parsed["creatives"].([]any)) != 1 {
		t.Fatalf("expected 1 creative, got %v", parsed["creatives"])
	}
}

func TestCampaignActivationTransitionAndDeliverabilityRules(t *testing.T) {
	// 1. Status transition rules
	approved := &AdCampaign{Status: CampaignStatusApproved}
	if !approved.CanAdvertiserTransitionTo(CampaignStatusActive) {
		t.Fatal("approved campaign must be able to transition to active")
	}

	paused := &AdCampaign{Status: CampaignStatusPaused}
	if !paused.CanAdvertiserTransitionTo(CampaignStatusActive) {
		t.Fatal("paused campaign must be able to transition to active")
	}

	draft := &AdCampaign{Status: CampaignStatusDraft}
	if draft.CanAdvertiserTransitionTo(CampaignStatusActive) {
		t.Fatal("draft campaign must NOT be able to activate directly")
	}

	rejected := &AdCampaign{Status: CampaignStatusRejected}
	if rejected.CanAdvertiserTransitionTo(CampaignStatusActive) {
		t.Fatal("rejected campaign must NOT be able to activate directly")
	}

	pending := &AdCampaign{Status: CampaignStatusPendingReview}
	if pending.CanAdvertiserTransitionTo(CampaignStatusActive) {
		t.Fatal("pending_review campaign must NOT be able to activate directly without approval")
	}

	// 2. Deliverability rules
	now := time.Now().UTC()
	future := now.Add(24 * time.Hour)

	// Super-admin payment-exempt campaign with 0 funding is deliverable
	exemptCampaign := &AdCampaign{
		ID:            4,
		Status:        CampaignStatusApproved,
		BudgetAmount:  2500000,
		PaymentExempt: true,
		EndDate:       &future,
	}
	resExempt := exemptCampaign.CheckDeliverability(0, 1, 1, now)
	if !resExempt.IsDeliverable {
		t.Fatalf("expected payment-exempt campaign to be deliverable with 0 paid, got reasons: %v", resExempt.Reasons)
	}

	// Ordinary campaign without funding is blocked
	ordinaryCampaign := &AdCampaign{
		ID:            5,
		Status:        CampaignStatusApproved,
		BudgetAmount:  2500000,
		PaymentExempt: false,
		EndDate:       &future,
	}
	resUnfunded := ordinaryCampaign.CheckDeliverability(0, 1, 1, now)
	if resUnfunded.IsDeliverable {
		t.Fatal("expected unfunded ordinary campaign to be blocked from delivery")
	}
	hasFundingReason := false
	for _, r := range resUnfunded.Reasons {
		if strings.Contains(r, "insufficient verified funding") {
			hasFundingReason = true
			break
		}
	}
	if !hasFundingReason {
		t.Fatalf("expected insufficient verified funding reason, got: %v", resUnfunded.Reasons)
	}

	// Ordinary campaign with full funding is deliverable
	resFunded := ordinaryCampaign.CheckDeliverability(2500000, 1, 1, now)
	if !resFunded.IsDeliverable {
		t.Fatalf("expected fully funded campaign to be deliverable, got: %v", resFunded.Reasons)
	}
}
