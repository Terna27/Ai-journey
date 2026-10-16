package repository

import "errors"

var (
	ErrAdvertiserNotFound            = errors.New("advertiser not found")
	ErrAdvertiserAlreadyExists       = errors.New("advertiser account already exists for user")
	ErrAdvertiserUnauthorized        = errors.New("user is not authorized for this advertiser account")
	ErrAdvertiserReadOnly            = errors.New("user has read-only member access to this advertiser account")
	ErrAdvertisingPlanNotFound       = errors.New("advertising plan not found")
	ErrAdPlacementNotFound           = errors.New("ad placement not found")
	ErrAdCampaignNotFound            = errors.New("ad campaign not found")
	ErrCampaignNotEligibleUpdate     = errors.New("campaign is not in an eligible state for update")
	ErrCampaignNotEligibleDelete     = errors.New("campaign is not in an eligible state for deletion")
	ErrAdCreativeNotFound            = errors.New("ad creative not found")
	ErrAdPaymentNotFound             = errors.New("ad payment not found")
	ErrInconsistentPaymentAdvertiser = errors.New("payment advertiser does not match campaign owner")
	ErrCampaignUnfunded              = errors.New("campaign requires verified funding covering the budget before activation")
	ErrCampaignNoApprovedCreatives   = errors.New("campaign requires at least one approved creative before activation")
	ErrCampaignNoActivePlacements    = errors.New("campaign requires at least one active placement before activation")
	ErrCampaignExpired               = errors.New("campaign end date has passed")
	ErrPrivilegedTransition          = errors.New("privileged status transition requires administrator authorization")
	ErrUntrustedMediaOrigin          = errors.New("creative media URL is not from a trusted origin")
	ErrInvalidInput                  = errors.New("invalid input parameter")
	ErrInvalidDateRange              = errors.New("end date must be after start date")
	ErrPlanHasCampaigns              = errors.New("cannot delete plan referenced by existing campaigns; deactivate it instead")
	ErrPlanSlugConflict              = errors.New("a plan with this slug already exists")
	ErrInvalidStatusTransition       = errors.New("invalid status transition")
	ErrCampaignNotDeliverable        = errors.New("campaign does not satisfy live delivery requirements")
)

