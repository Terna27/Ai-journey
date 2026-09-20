package models

import "time"

// ReleaseType identifies the kind of music release.
type ReleaseType string

const (
	ReleaseTypeSingle ReleaseType = "SINGLE"
	ReleaseTypeEP     ReleaseType = "EP"
	ReleaseTypeAlbum  ReleaseType = "ALBUM"
)

// Release represents a collection of music published by an artist.
//
// A SINGLE, EP, or ALBUM is represented by the same domain model.
// Individual tracks remain stored in the music table.
type CatalogStatus string

const (
	CatalogStatusDraft CatalogStatus = "DRAFT"

	CatalogStatusScheduled CatalogStatus = "SCHEDULED"

	CatalogStatusLive CatalogStatus = "LIVE"
)

// Release represents the persisted release together with its derived
// catalog lifecycle state.
//
// CatalogStatus is not stored in PostgreSQL. It is calculated from
// IsPublished and ReleaseDate so those persisted fields remain the
// single source of truth.
type Release struct {
	ID int `json:"id"`

	ArtistID int `json:"artist_id"`

	Title string `json:"title"`

	ReleaseType ReleaseType `json:"release_type"`

	CoverImageURL string `json:"cover_image_url"`

	CoverImagePublicID string `json:"cover_image_public_id"`

	Description string `json:"description"`

	ReleaseDate *time.Time `json:"release_date"`

	IsPublished bool `json:"is_published"`

	CatalogStatus CatalogStatus `json:"catalog_status"`

	CreatedAt time.Time `json:"created_at"`

	UpdatedAt time.Time `json:"updated_at"`
}

// ResolveCatalogStatus derives the externally visible lifecycle state.
//
// A release is:
//   - DRAFT when it has not passed the publication workflow.
//   - SCHEDULED when publication is approved but its release time is future.
//   - LIVE when publication is approved and its release time has arrived,
//     or when no explicit release date was supplied.
func (r Release) ResolveCatalogStatus(
	now time.Time,
) CatalogStatus {
	if !r.IsPublished {
		return CatalogStatusDraft
	}

	if r.ReleaseDate != nil &&
		r.ReleaseDate.After(now) {
		return CatalogStatusScheduled
	}

	return CatalogStatusLive
}

// WithCatalogStatus returns a copy with its derived lifecycle state populated.
func (r Release) WithCatalogStatus(
	now time.Time,
) Release {
	r.CatalogStatus = r.ResolveCatalogStatus(now)

	return r
}

// ReleaseDetails is the public representation of a release together
// with its ordered tracks.
type ReleaseDetails struct {
	Release Release `json:"release"`

	Tracks []Music `json:"tracks"`
}
