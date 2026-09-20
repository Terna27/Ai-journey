package models

import (
	"encoding/json"
	"testing"
	"time"
)

func TestReleaseResolveCatalogStatus(t *testing.T) {
	now := time.Date(
		2026,
		time.September,
		14,
		12,
		0,
		0,
		0,
		time.UTC,
	)

	future := now.Add(24 * time.Hour)
	past := now.Add(-24 * time.Hour)
	exact := now

	tests := []struct {
		name    string
		release Release
		want    CatalogStatus
	}{
		{
			name: "draft release",
			release: Release{
				IsPublished: false,
				ReleaseDate: &future,
			},
			want: CatalogStatusDraft,
		},
		{
			name: "scheduled release",
			release: Release{
				IsPublished: true,
				ReleaseDate: &future,
			},
			want: CatalogStatusScheduled,
		},
		{
			name: "live release with past date",
			release: Release{
				IsPublished: true,
				ReleaseDate: &past,
			},
			want: CatalogStatusLive,
		},
		{
			name: "live release at exact release time",
			release: Release{
				IsPublished: true,
				ReleaseDate: &exact,
			},
			want: CatalogStatusLive,
		},
		{
			name: "live release without explicit date",
			release: Release{
				IsPublished: true,
				ReleaseDate: nil,
			},
			want: CatalogStatusLive,
		},
	}

	for _, tt := range tests {
		t.Run(
			tt.name,
			func(t *testing.T) {
				got :=
					tt.release.ResolveCatalogStatus(
						now,
					)

				if got != tt.want {
					t.Fatalf(
						"ResolveCatalogStatus() = %q, want %q",
						got,
						tt.want,
					)
				}
			},
		)
	}
}

func TestReleaseMarshalJSONDerivesCatalogStatus(t *testing.T) {
	release := Release{
		ID:          123,
		IsPublished: false,
	}

	data, err := json.Marshal(release)
	if err != nil {
		t.Fatalf(
			"json.Marshal() error = %v",
			err,
		)
	}

	var payload struct {
		ID            int           `json:"id"`
		CatalogStatus CatalogStatus `json:"catalog_status"`
	}

	if err := json.Unmarshal(
		data,
		&payload,
	); err != nil {
		t.Fatalf(
			"json.Unmarshal() error = %v",
			err,
		)
	}

	if payload.ID != release.ID {
		t.Fatalf(
			"id = %d, want %d",
			payload.ID,
			release.ID,
		)
	}

	if payload.CatalogStatus != CatalogStatusDraft {
		t.Fatalf(
			"catalog_status = %q, want %q",
			payload.CatalogStatus,
			CatalogStatusDraft,
		)
	}
}
