package models

import (
	"encoding/json"
	"errors"
	"fmt"
	"time"
)

// Advertiser Account Types
const (
	AccountTypeIndividual   = "individual"
	AccountTypeCompany      = "company"
	AccountTypeOrganization = "organization"
)

// Advertiser Verification Statuses
const (
	AdvertiserVerificationUnverified = "unverified"
	AdvertiserVerificationPending    = "pending"
	AdvertiserVerificationVerified   = "verified"
	AdvertiserVerificationRejected   = "rejected"
)

// Advertiser Account Statuses
const (
	AdvertiserStatusActive    = "active"
	AdvertiserStatusSuspended = "suspended"
	AdvertiserStatusInactive  = "inactive"
)

// Advertiser Member Roles
const (
	AdvertiserRoleOwner  = "owner"
	AdvertiserRoleAdmin  = "admin"
	AdvertiserRoleMember = "member"
)

// Ad Placement Locations
const (
	PlacementLocationMusic = "music"
	PlacementLocationReels = "reels"
	PlacementLocationAll   = "all"
)

// Campaign Objectives
const (
	CampaignObjectiveBrandAwareness = "brand_awareness"
	CampaignObjectiveTraffic        = "traffic"
	CampaignObjectiveConversions    = "conversions"
	CampaignObjectiveEngagement     = "engagement"
	CampaignObjectiveAppPromotion   = "app_promotion"
)

// Campaign Lifecycle Statuses
const (
	CampaignStatusDraft         = "draft"
	CampaignStatusPendingReview = "pending_review"
	CampaignStatusApproved      = "approved"
	CampaignStatusActive        = "active"
	CampaignStatusPaused        = "paused"
	CampaignStatusCompleted     = "completed"
	CampaignStatusRejected      = "rejected"
	CampaignStatusArchived      = "archived"
)

// Creative Media Types
const (
	MediaTypeImage = "image"
	MediaTypeVideo = "video"
	MediaTypeAudio = "audio"
)

// Creative Moderation Statuses
const (
	ModerationPending  = "pending"
	ModerationApproved = "approved"
	ModerationRejected = "rejected"
	ModerationFlagged  = "flagged"
)

// Payment Providers
const (
	PaymentProviderPaystack     = "paystack"
	PaymentProviderStripe       = "stripe"
	PaymentProviderManual       = "manual"
	PaymentProviderBankTransfer = "bank_transfer"
)

// Payment Statuses
const (
	PaymentStatusPending   = "pending"
	PaymentStatusPaid      = "paid"
	PaymentStatusFailed    = "failed"
	PaymentStatusRefunded  = "refunded"
	PaymentStatusCancelled = "cancelled"
)

// Advertiser represents an advertising entity on the Salemx platform.
type Advertiser struct {
	ID                 int64      `json:"id"`
	UserID             int64      `json:"user_id"`
	AccountType        string     `json:"account_type"`
	DisplayName        string     `json:"display_name"`
	CompanyName        string     `json:"company_name"`
	ContactEmail       string     `json:"contact_email"`
	ContactPhone       string     `json:"contact_phone"`
	WebsiteURL         string     `json:"website_url"`
	TaxID              string     `json:"tax_id"`
	BusinessAddress    string     `json:"business_address"`
	VerificationStatus string     `json:"verification_status"`
	Status             string     `json:"status"`
	VerifiedAt         *time.Time `json:"verified_at,omitempty"`
	CreatedAt          time.Time  `json:"created_at"`
	UpdatedAt          time.Time  `json:"updated_at"`
}

// AdvertiserMember represents authorized team membership for an advertiser.
type AdvertiserMember struct {
	AdvertiserID int64     `json:"advertiser_id"`
	UserID       int64     `json:"user_id"`
	Role         string    `json:"role"`
	CreatedAt    time.Time `json:"created_at"`
}

// AdvertisingPlan represents a predefined advertising package with minor-currency unit pricing.
type AdvertisingPlan struct {
	ID           int64     `json:"id"`
	Name         string    `json:"name"`
	Slug         string    `json:"slug"`
	Description  string    `json:"description"`
	PriceAmount  int64     `json:"price_amount"` // Integer minor currency units (e.g. kobo)
	Currency     string    `json:"currency"`
	DurationDays int       `json:"duration_days"`
	Features     []string  `json:"features"`
	IsActive     bool      `json:"is_active"`
	IsFeatured   bool      `json:"is_featured"`
	SortOrder    int       `json:"sort_order"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

// PlanSnapshot captures the complete, immutable state of a plan when purchased for a campaign.
type PlanSnapshot struct {
	ID            int64     `json:"id"`
	Name          string    `json:"name"`
	Slug          string    `json:"slug"`
	PriceAmount   int64     `json:"price_amount"`
	Currency      string    `json:"currency"`
	DurationDays  int       `json:"duration_days"`
	Features      []string  `json:"features"`
	SnapshottedAt time.Time `json:"snapshotted_at"`
}

// AdPlacement defines an inventory slot in Music or Reels with supported formats.
type AdPlacement struct {
	ID               int64     `json:"id"`
	Name             string    `json:"name"`
	Identifier       string    `json:"identifier"`
	Description      string    `json:"description"`
	Location         string    `json:"location"`
	SupportedFormats []string  `json:"supported_formats"`
	IsActive         bool      `json:"is_active"`
	CreatedAt        time.Time `json:"created_at"`
	UpdatedAt        time.Time `json:"updated_at"`
}

// AdCampaign represents a targeted ad campaign created by an advertiser.
type AdCampaign struct {
	PaymentExempt   bool          `json:"payment_exempt"`
	ID              int64         `json:"id"`
	AdvertiserID    int64         `json:"advertiser_id"`
	PlanID          *int64        `json:"plan_id,omitempty"`
	Name            string        `json:"name"`
	Objective       string        `json:"objective"`
	BudgetAmount    int64         `json:"budget_amount"` // Integer minor units, must be > 0
	Currency        string        `json:"currency"`
	StartDate       *time.Time    `json:"start_date,omitempty"`
	EndDate         *time.Time    `json:"end_date,omitempty"`
	Status          string        `json:"status"`
	RejectionReason *string       `json:"rejection_reason,omitempty"`
	PlanSnapshot    *PlanSnapshot `json:"plan_snapshot,omitempty"`
	CreatedAt       time.Time     `json:"created_at"`
	UpdatedAt       time.Time     `json:"updated_at"`
	DeletedAt       *time.Time    `json:"deleted_at,omitempty"`
}

// AdCampaignWithDetails embeds an AdCampaign along with its associated placements and creatives.
type AdCampaignWithDetails struct {
	AdCampaign
	Placements []AdPlacement `json:"placements"`
	Creatives  []AdCreative  `json:"creatives"`
}

// AdCreative represents an uploaded advertisement creative asset linked to Cloudflare R2.
type AdCreative struct {
	ID                int64      `json:"id"`
	CampaignID        int64      `json:"campaign_id"`
	Name              string     `json:"name"`
	MediaType         string     `json:"media_type"`
	MIMEType          string     `json:"mime_type"`
	R2Key             string     `json:"r2_key"`
	R2Bucket          string     `json:"r2_bucket"`
	PublicURL         string     `json:"public_url"`
	FileSizeBytes     int64      `json:"file_size_bytes"`
	Width             *int       `json:"width,omitempty"`
	Height            *int       `json:"height,omitempty"`
	DurationSeconds   *float64   `json:"duration_seconds,omitempty"`
	DestinationURL    string     `json:"destination_url"`
	ModerationStatus  string     `json:"moderation_status"`
	ModerationReason  *string    `json:"moderation_reason,omitempty"`
	ModeratedAt       *time.Time `json:"moderated_at,omitempty"`
	ModeratedByUserID *int64     `json:"moderated_by_user_id,omitempty"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
}

// AdPayment tracks a financial transaction associated with an ad campaign.
type AdPayment struct {
	ID           int64          `json:"id"`
	AdvertiserID int64          `json:"advertiser_id"`
	CampaignID   int64          `json:"campaign_id"`
	Provider     string         `json:"provider"`
	Reference    string         `json:"reference"`
	Amount       int64          `json:"amount"` // Integer minor currency units (> 0)
	Currency     string         `json:"currency"`
	Status       string         `json:"status"`
	PaidAt       *time.Time     `json:"paid_at,omitempty"`
	Metadata     map[string]any `json:"metadata,omitempty"`
	CreatedAt    time.Time      `json:"created_at"`
	UpdatedAt    time.Time      `json:"updated_at"`
}

// UpdateCampaignInput defines allowed fields for partial updates to an eligible campaign.
type UpdateCampaignInput struct {
	Name         *string    `json:"name,omitempty"`
	Objective    *string    `json:"objective,omitempty"`
	BudgetAmount *int64     `json:"budget_amount,omitempty"`
	StartDate    *time.Time `json:"start_date,omitempty"`
	EndDate      *time.Time `json:"end_date,omitempty"`
	Status       *string    `json:"status,omitempty"`
	PlacementIDs []int64    `json:"placement_ids,omitempty"`
}

// UpdateCreativeInput defines allowed fields for updating a creative asset.
type UpdateCreativeInput struct {
	Name           *string `json:"name,omitempty"`
	DestinationURL *string `json:"destination_url,omitempty"`
}

// IsValidAccountType checks if the given type is recognized.
func IsValidAccountType(t string) bool {
	return t == AccountTypeIndividual || t == AccountTypeCompany || t == AccountTypeOrganization
}

// IsValidCampaignObjective checks if the given objective is recognized.
func IsValidCampaignObjective(o string) bool {
	switch o {
	case CampaignObjectiveBrandAwareness,
		CampaignObjectiveTraffic,
		CampaignObjectiveConversions,
		CampaignObjectiveEngagement,
		CampaignObjectiveAppPromotion:
		return true
	default:
		return false
	}
}

// IsValidCampaignStatus checks if the given status is a recognized lifecycle state.
func IsValidCampaignStatus(s string) bool {
	switch s {
	case CampaignStatusDraft,
		CampaignStatusPendingReview,
		CampaignStatusApproved,
		CampaignStatusActive,
		CampaignStatusPaused,
		CampaignStatusCompleted,
		CampaignStatusRejected,
		CampaignStatusArchived:
		return true
	default:
		return false
	}
}

// IsValidCreativeMediaType checks if the media type is supported.
func IsValidCreativeMediaType(m string) bool {
	return m == MediaTypeImage || m == MediaTypeVideo || m == MediaTypeAudio
}

// IsValidPlacementFormat checks if a placement format is supported.
func IsValidPlacementFormat(f string) bool {
	return f == MediaTypeImage || f == MediaTypeVideo || f == MediaTypeAudio
}

// ValidatePlacementFormats ensures all supported formats are valid media types.
func ValidatePlacementFormats(formats []string) error {
	if len(formats) == 0 {
		return errors.New("at least one supported format is required")
	}
	for _, f := range formats {
		if !IsValidPlacementFormat(f) {
			return fmt.Errorf("invalid placement format: %s", f)
		}
	}
	return nil
}

// CanRoleManageCampaigns checks whether a member role has permission to create/edit campaigns and creatives.
func CanRoleManageCampaigns(role string) bool {
	return role == AdvertiserRoleOwner || role == AdvertiserRoleAdmin
}

// CanRoleManageBilling checks whether a member role has permission to manage billing and payments.
func CanRoleManageBilling(role string) bool {
	return role == AdvertiserRoleOwner || role == AdvertiserRoleAdmin
}

// CanRoleManageMembers checks whether a member role has permission to invite or modify team members.
func CanRoleManageMembers(role string) bool {
	return role == AdvertiserRoleOwner
}

// CanBeUpdated returns true if the campaign is in a state that permits updates.
func (c *AdCampaign) CanBeUpdated() bool {
	return c.Status == CampaignStatusDraft ||
		c.Status == CampaignStatusPendingReview ||
		c.Status == CampaignStatusPaused
}

// CanBeDraftDeleted returns true if the campaign is in draft state.
func (c *AdCampaign) CanBeDraftDeleted() bool {
	return c.Status == CampaignStatusDraft
}

// CanAdvertiserTransitionTo reports whether an advertiser/admin can execute a status transition.
// Advertisers CANNOT directly approve their own campaigns (privileged moderation transition).
func (c *AdCampaign) CanAdvertiserTransitionTo(target string) bool {
	if c.Status == target {
		return true
	}
	switch c.Status {
	case CampaignStatusDraft:
		return target == CampaignStatusPendingReview || target == CampaignStatusArchived
	case CampaignStatusPendingReview:
		return target == CampaignStatusDraft || target == CampaignStatusArchived
	case CampaignStatusApproved:
		return target == CampaignStatusActive || target == CampaignStatusPaused || target == CampaignStatusArchived
	case CampaignStatusActive:
		return target == CampaignStatusPaused || target == CampaignStatusArchived
	case CampaignStatusPaused:
		return target == CampaignStatusActive || target == CampaignStatusArchived
	case CampaignStatusRejected:
		return target == CampaignStatusDraft || target == CampaignStatusArchived
	default:
		return false
	}
}

// CanAdminTransitionTo reports transitions allowed for platform administrators and moderation workers.
func (c *AdCampaign) CanAdminTransitionTo(target string) bool {
	if c.Status == target {
		return true
	}
	switch c.Status {
	case CampaignStatusPendingReview:
		return target == CampaignStatusApproved || target == CampaignStatusRejected
	case CampaignStatusApproved:
		return target == CampaignStatusActive || target == CampaignStatusRejected || target == CampaignStatusArchived
	case CampaignStatusActive:
		return target == CampaignStatusPaused || target == CampaignStatusCompleted || target == CampaignStatusArchived
	case CampaignStatusPaused:
		return target == CampaignStatusActive || target == CampaignStatusArchived || target == CampaignStatusCompleted
	case CampaignStatusDraft:
		return target == CampaignStatusArchived
	default:
		return false
	}
}

// DeliverabilityCheckResult captures whether a campaign is deliverable and any blocking reasons.
type DeliverabilityCheckResult struct {
	IsDeliverable bool     `json:"is_deliverable"`
	Reasons       []string `json:"reasons,omitempty"`
}

// CheckDeliverability verifies whether a campaign satisfies all prerequisites to become active and deliverable:
// 1. Status must be approved or paused (or already active)
// 2. Verified funding: total paid amount must cover campaign budget
// 3. Approved creatives: must have at least one approved creative
// 4. Active placements: must have at least one active placement configured
// 5. Valid dates: end_date cannot be in the past
func (c *AdCampaign) CheckDeliverability(totalPaidAmount int64, approvedCreativesCount int, activePlacementsCount int, now time.Time) DeliverabilityCheckResult {
	var reasons []string

	if c.Status != CampaignStatusApproved && c.Status != CampaignStatusActive && c.Status != CampaignStatusPaused {
		reasons = append(reasons, fmt.Sprintf("campaign status '%s' is not approved for delivery", c.Status))
	}

	if c.BudgetAmount <= 0 {
		reasons = append(reasons, "campaign budget must be positive")
	}

	if !c.PaymentExempt && totalPaidAmount < c.RequiredFunding() {
		reasons = append(reasons, fmt.Sprintf("insufficient verified funding: verified payments total %d, required budget is %d", totalPaidAmount, c.RequiredFunding()))
	}

	if approvedCreativesCount <= 0 {
		reasons = append(reasons, "campaign has no approved creative assets")
	}

	if activePlacementsCount <= 0 {
		reasons = append(reasons, "campaign has no active inventory placements configured")
	}

	if c.EndDate != nil && !c.EndDate.After(now) {
		reasons = append(reasons, "campaign end date is in the past")
	}

	return DeliverabilityCheckResult{
		IsDeliverable: len(reasons) == 0,
		Reasons:       reasons,
	}
}

// SnapshotFromPlan creates a frozen snapshot from an AdvertisingPlan.
func SnapshotFromPlan(plan *AdvertisingPlan) *PlanSnapshot {
	if plan == nil {
		return nil
	}
	features := make([]string, len(plan.Features))
	copy(features, plan.Features)
	return &PlanSnapshot{
		ID:            plan.ID,
		Name:          plan.Name,
		Slug:          plan.Slug,
		PriceAmount:   plan.PriceAmount,
		Currency:      plan.Currency,
		DurationDays:  plan.DurationDays,
		Features:      features,
		SnapshottedAt: time.Now().UTC(),
	}
}

// ParseFeaturesJSON converts JSON bytes into []string.
func ParseFeaturesJSON(raw []byte) ([]string, error) {
	if len(raw) == 0 {
		return []string{}, nil
	}
	var features []string
	if err := json.Unmarshal(raw, &features); err != nil {
		return nil, err
	}
	return features, nil
}

// AdminAdOverview summarizes platform-wide advertising activity and verified revenue.
type AdminAdOverview struct {
	TotalAdvertisers  int       `json:"total_advertisers"`
	TotalCampaigns    int       `json:"total_campaigns"`
	PendingCampaigns  int       `json:"pending_campaigns"`
	ActiveCampaigns   int       `json:"active_campaigns"`
	TotalRevenueMinor int64     `json:"total_revenue_minor"`
	PendingPayments   int       `json:"pending_payments"`
	ApprovedCreatives int       `json:"approved_creatives"`
	RejectedCreatives int       `json:"rejected_creatives"`
	GeneratedAt       time.Time `json:"generated_at"`
}

// AdminCampaignSummary provides extended campaign info for moderation and oversight.
type AdminCampaignSummary struct {
	AdCampaign
	AdvertiserName  string `json:"advertiser_name"`
	AdvertiserEmail string `json:"advertiser_email"`
	AccountType     string `json:"account_type"`
	TotalPaidAmount int64  `json:"total_paid_amount"`
	CreativesCount  int    `json:"creatives_count"`
	PlacementsCount int    `json:"placements_count"`
}

// AdminCreativeSummary embeds creative asset info with campaign and advertiser names.
type AdminCreativeSummary struct {
	AdCreative
	CampaignName   string `json:"campaign_name"`
	AdvertiserName string `json:"advertiser_name"`
}

// AdminPaymentSummary provides transaction records with campaign and advertiser metadata.
type AdminPaymentSummary struct {
	AdPayment
	CampaignName    string `json:"campaign_name"`
	AdvertiserName  string `json:"advertiser_name"`
	AdvertiserEmail string `json:"advertiser_email"`
}

// CreateAdvertisingPlanInput defines payloads for creating an advertising package.
type CreateAdvertisingPlanInput struct {
	Name         string   `json:"name"`
	Slug         string   `json:"slug"`
	Description  string   `json:"description"`
	PriceAmount  int64    `json:"price_amount"` // minor currency units (e.g. kobo)
	PriceNaira   *float64 `json:"price_naira,omitempty"`
	Currency     string   `json:"currency"`
	DurationDays int      `json:"duration_days"`
	Features     []string `json:"features"`
	IsActive     bool     `json:"is_active"`
	IsFeatured   bool     `json:"is_featured"`
	SortOrder    int      `json:"sort_order"`
}

// UpdateAdvertisingPlanInput defines partial updates for an advertising package.
type UpdateAdvertisingPlanInput struct {
	Name         *string   `json:"name,omitempty"`
	Description  *string   `json:"description,omitempty"`
	PriceAmount  *int64    `json:"price_amount,omitempty"`
	PriceNaira   *float64  `json:"price_naira,omitempty"`
	DurationDays *int      `json:"duration_days,omitempty"`
	Features     *[]string `json:"features,omitempty"`
	IsActive     *bool     `json:"is_active,omitempty"`
	IsFeatured   *bool     `json:"is_featured,omitempty"`
	SortOrder    *int      `json:"sort_order,omitempty"`
}

// RequiredFunding preserves the agreed package price after future pricing edits.
func (c *AdCampaign) RequiredFunding() int64 {
	if c.PlanSnapshot != nil && c.PlanSnapshot.PriceAmount > 0 {
		return c.PlanSnapshot.PriceAmount
	}
	return c.BudgetAmount
}
