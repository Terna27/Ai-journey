package models

import "time"

type PlatformGenreMedia struct {
	ID int64 `json:"-"`

	VideoURL *string `json:"video_url"`

	VideoPublicID *string `json:"-"`

	UpdatedBy *int `json:"-"`

	CreatedAt time.Time `json:"-"`

	UpdatedAt time.Time `json:"updated_at"`
}
