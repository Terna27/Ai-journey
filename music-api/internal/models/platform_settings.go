package models

import "time"

// PlatformSettings contains the singleton platform identity.
//
// LogoPublicID is intentionally excluded from JSON because it is an
// infrastructure management identifier used for Cloudinary cleanup.
// Public clients only need LogoURL.
type PlatformSettings struct {
	ID              int64     `json:"id"`
	PlatformName    string    `json:"platform_name"`
	LogoURL         *string   `json:"logo_url,omitempty"`
	LogoPublicID    *string   `json:"-"`
	FaviconURL      *string   `json:"favicon_url,omitempty"`
	FaviconPublicID *string   `json:"-"`
	UpdatedBy       *int64    `json:"updated_by,omitempty"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}
