package models

import "time"

const (
	HomePlacementAfterNewMusic    = "HOME_AFTER_NEW_MUSIC"
	HomePlacementAfterNewReleases = "HOME_AFTER_NEW_RELEASES"
)

type HomePromotion struct {
	ID             int64      `json:"id"`
	Placement      string     `json:"placement"`
	ContentType    string     `json:"content_type"`
	Title          string     `json:"title"`
	Subtitle       *string    `json:"subtitle,omitempty"`
	VideoURL       *string    `json:"video_url,omitempty"`
	VideoPublicID  *string    `json:"-"`
	PosterURL      *string    `json:"poster_url,omitempty"`
	PosterPublicID *string    `json:"-"`
	TargetType     *string    `json:"target_type,omitempty"`
	TargetID       *int64     `json:"target_id,omitempty"`
	TargetURL      *string    `json:"target_url,omitempty"`
	CTALabel       *string    `json:"cta_label,omitempty"`
	StartsAt       *time.Time `json:"starts_at,omitempty"`
	EndsAt         *time.Time `json:"ends_at,omitempty"`
	Priority       int        `json:"priority"`
	IsActive       bool       `json:"is_active"`
	CreatedBy      *int64     `json:"created_by,omitempty"`
	CreatedAt      time.Time  `json:"created_at"`
	UpdatedAt      time.Time  `json:"updated_at"`
}

type CreateHomePromotionInput struct {
	Placement      string     `json:"placement"`
	ContentType    string     `json:"content_type"`
	Title          string     `json:"title"`
	Subtitle       *string    `json:"subtitle"`
	VideoURL       *string    `json:"video_url"`
	VideoPublicID  *string    `json:"-"`
	PosterURL      *string    `json:"poster_url"`
	PosterPublicID *string    `json:"-"`
	TargetType     *string    `json:"target_type"`
	TargetID       *int64     `json:"target_id"`
	TargetURL      *string    `json:"target_url"`
	CTALabel       *string    `json:"cta_label"`
	StartsAt       *time.Time `json:"starts_at"`
	EndsAt         *time.Time `json:"ends_at"`
	Priority       int        `json:"priority"`
	IsActive       bool       `json:"is_active"`
}

type PublicHomePromotions struct {
	AfterNewMusic    []HomePromotion `json:"after_new_music"`
	AfterNewReleases []HomePromotion `json:"after_new_releases"`
}
