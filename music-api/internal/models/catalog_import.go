package models

import (
	"encoding/json"
	"time"
)

// CatalogImportStatus represents the persisted lifecycle of a professional
// catalog delivery.
//
// COMPLETED means ingestion completed successfully. It does not mean the
// resulting releases are published. Imported releases enter the normal
// catalog workflow as DRAFT releases.
type CatalogImportStatus string

const (
	CatalogImportStatusCreated CatalogImportStatus = "CREATED"

	CatalogImportStatusUploaded  CatalogImportStatus = "UPLOADED"
	CatalogImportStatusPreflight CatalogImportStatus = "PREFLIGHT"
	CatalogImportStatusReady     CatalogImportStatus = "READY"
	CatalogImportStatusImporting CatalogImportStatus = "IMPORTING"
	CatalogImportStatusCompleted CatalogImportStatus = "COMPLETED"
	CatalogImportStatusFailed    CatalogImportStatus = "FAILED"
)

// CatalogImportItemStatus represents the processing state of one release
// declared by a bulk catalog manifest.
type CatalogImportItemStatus string

const (
	CatalogImportItemStatusPending   CatalogImportItemStatus = "PENDING"
	CatalogImportItemStatusValid     CatalogImportItemStatus = "VALID"
	CatalogImportItemStatusInvalid   CatalogImportItemStatus = "INVALID"
	CatalogImportItemStatusImporting CatalogImportItemStatus = "IMPORTING"
	CatalogImportItemStatusImported  CatalogImportItemStatus = "IMPORTED"
	CatalogImportItemStatusFailed    CatalogImportItemStatus = "FAILED"
)

// CatalogImport is one professional catalog delivery submitted for a
// canonical artist.
type CatalogImport struct {
	ID int64 `json:"id"`

	ArtistID int `json:"artist_id"`

	CreatedByUserID int `json:"created_by_user_id"`

	Status CatalogImportStatus `json:"status"`

	OriginalFilename string `json:"original_filename"`

	ManifestFilename *string `json:"manifest_filename,omitempty"`

	// PackageObjectKey identifies the private staged ZIP in object storage.
	// It is an internal management identifier and must not be exposed as a
	// public download URL.
	PackageObjectKey *string `json:"-"`

	PackageSHA256 *string `json:"package_sha256,omitempty"`

	PackageSizeBytes *int64 `json:"package_size_bytes,omitempty"`

	PackageStagedAt *time.Time `json:"package_staged_at,omitempty"`

	TotalReleases int `json:"total_releases"`

	TotalTracks int `json:"total_tracks"`

	ImportedReleases int `json:"imported_releases"`

	ImportedTracks int `json:"imported_tracks"`

	FailedItems int `json:"failed_items"`

	ErrorSummary *string `json:"error_summary,omitempty"`

	CreatedAt time.Time `json:"created_at"`

	UpdatedAt time.Time `json:"updated_at"`
}

// CatalogImportItem is one release represented inside a catalog delivery.
// validation_issues is intentionally structured JSON so preflight can return
// multiple machine-readable problems without flattening them into text.
type CatalogImportItem struct {
	ID int64 `json:"id"`

	ImportID int64 `json:"import_id"`

	ManifestReleaseKey string `json:"manifest_release_key"`

	ReleaseTitle string `json:"release_title"`

	ReleaseType ReleaseType `json:"release_type"`

	ManifestRow *int `json:"manifest_row,omitempty"`

	Status CatalogImportItemStatus `json:"status"`

	ExpectedTrackCount int `json:"expected_track_count"`

	ReleaseID *int `json:"release_id,omitempty"`

	ValidationIssues json.RawMessage `json:"validation_issues"`

	ErrorMessage *string `json:"error_message,omitempty"`

	CreatedAt time.Time `json:"created_at"`

	UpdatedAt time.Time `json:"updated_at"`
}

// CatalogManifest describes the normalized manifest after the uploaded CSV
// has been parsed. It is independent of HTTP/multipart handling so future
// distributor feeds and artist imports can use the same ingestion engine.
type CatalogManifest struct {
	Version string `json:"version"`

	Releases []CatalogManifestRelease `json:"releases"`
}

// CatalogManifestRelease groups the rows belonging to one release.
type CatalogManifestRelease struct {
	ReleaseKey string `json:"release_key"`

	Title string `json:"title"`

	ReleaseType ReleaseType `json:"release_type"`

	Description string `json:"description,omitempty"`

	ReleaseDate *time.Time `json:"release_date,omitempty"`

	ArtworkFilename string `json:"artwork_filename"`

	Tracks []CatalogManifestTrack `json:"tracks"`
}

// CatalogManifestTrack describes one audio master referenced by the
// professional delivery manifest.
type CatalogManifestTrack struct {
	TrackNumber int `json:"track_number"`

	Title string `json:"title"`

	Genre string `json:"genre"`

	AudioFilename string `json:"audio_filename"`

	AudioKey string `json:"audio_key,omitempty"`
}
