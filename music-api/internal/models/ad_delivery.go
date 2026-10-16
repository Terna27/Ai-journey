package models

import "time"

// AdDeliveryItem represents a publicly delivered ad item for a specific placement.
// Billing, advertiser private contact details, and internal financials are strictly omitted.
type AdDeliveryItem struct {
	AdID            string   `json:"ad_id"`
	CampaignID      int64    `json:"campaign_id"`
	CreativeID      int64    `json:"creative_id"`
	PlacementID     int64    `json:"placement_id"`
	Placement       string   `json:"placement"`
	Name            string   `json:"name"`
	MediaType       string   `json:"media_type"`
	MIMEType        string   `json:"mime_type"`
	MediaURL        string   `json:"media_url"`
	Width           *int     `json:"width,omitempty"`
	Height          *int     `json:"height,omitempty"`
	DurationSeconds *float64 `json:"duration_seconds,omitempty"`
	DestinationURL  string   `json:"destination_url"`
	CTALabel        string   `json:"cta_label"`
	AdvertiserName  string   `json:"advertiser_name"`
}

// AdDeliveryResponse wraps delivered ads for a placement request.
type AdDeliveryResponse struct {
	Placement string           `json:"placement"`
	Ads       []AdDeliveryItem `json:"ads"`
}

// AdDeliveryEventInput defines the payload for recording ad impressions and clicks.
type AdDeliveryEventInput struct {
	CampaignID           int64          `json:"campaign_id"`
	CreativeID           int64          `json:"creative_id"`
	Placement            string         `json:"placement"`
	PlacementID          *int64         `json:"placement_id,omitempty"`
	EventType            string         `json:"event_type"` // "impression" | "click"
	IdempotencyKey       string         `json:"idempotency_key"`
	SessionID            string         `json:"session_id,omitempty"`
	VisibilityPercentage *float64       `json:"visibility_percentage,omitempty"`
	DurationMS           *int           `json:"duration_ms,omitempty"`
	Metadata             map[string]any `json:"metadata,omitempty"`
}

// AdDeliveryEvent records an impression or click event.
type AdDeliveryEvent struct {
	ID             int64          `json:"id"`
	CampaignID     int64          `json:"campaign_id"`
	CreativeID     int64          `json:"creative_id"`
	PlacementID    *int64         `json:"placement_id,omitempty"`
	EventType      string         `json:"event_type"`
	SessionID      string         `json:"session_id"`
	IdempotencyKey string         `json:"idempotency_key"`
	UserID         *int64         `json:"user_id,omitempty"`
	Metadata       map[string]any `json:"metadata"`
	CreatedAt      time.Time      `json:"created_at"`
}

// PlacementCompatibilityReport summarizes whether a campaign's placements have matching creative assets.
type PlacementCompatibilityReport struct {
	PlacementID         int64    `json:"placement_id"`
	PlacementName       string   `json:"placement_name"`
	Identifier          string   `json:"identifier"`
	SupportedFormats    []string `json:"supported_formats"`
	IsActive            bool     `json:"is_active"`
	HasCreative         bool     `json:"has_creative"`
	HasApprovedCreative bool     `json:"has_approved_creative"`
	IsCompatible        bool     `json:"is_compatible"`
	MatchingCreativeIDs []int64  `json:"matching_creative_ids"`
	AvailableFormats    []string `json:"available_formats"`
	MissingReason       string   `json:"missing_reason,omitempty"`
}

// CampaignWorkflowStatus represents the workflow state and deliverability prerequisites for a campaign.
type CampaignWorkflowStatus struct {
	CampaignID       int64                          `json:"campaign_id"`
	Status           string                         `json:"status"`
	CanSubmitReview  bool                           `json:"can_submit_review"`
	CanActivate      bool                           `json:"can_activate"`
	CanPause         bool                           `json:"can_pause"`
	IsDeliverable    bool                           `json:"is_deliverable"`
	DeliverableNotes []string                       `json:"deliverable_notes,omitempty"`
	Placements       []PlacementCompatibilityReport `json:"placements"`
}
