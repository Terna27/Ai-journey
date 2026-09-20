package models

import (
	"fmt"
	"strings"
)

type CatalogValidationIssue struct {
	Code string `json:"code"`

	Message string `json:"message"`

	TrackID *int `json:"track_id,omitempty"`

	TrackNumber *int `json:"track_number,omitempty"`
}

type CatalogReleaseValidation struct {
	Valid bool `json:"valid"`

	ReleaseID int `json:"release_id"`

	ReleaseType ReleaseType `json:"release_type"`

	TrackCount int `json:"track_count"`

	Issues []CatalogValidationIssue `json:"issues"`
}

// ValidateCatalogReleaseReadiness is the single source of truth for
// deciding whether a catalog release is ready for publication.
//
// It is deliberately pure: callers may use it for a preview validation
// or inside a database transaction immediately before publication.
func ValidateCatalogReleaseReadiness(
	details ReleaseDetails,
) CatalogReleaseValidation {
	result := CatalogReleaseValidation{
		ReleaseID: details.Release.ID,

		ReleaseType: details.Release.ReleaseType,

		TrackCount: len(
			details.Tracks,
		),

		Issues: make(
			[]CatalogValidationIssue,
			0,
		),
	}

	addIssue := func(
		code string,
		message string,
		trackID *int,
		trackNumber *int,
	) {
		result.Issues = append(
			result.Issues,
			CatalogValidationIssue{
				Code: code,

				Message: message,

				TrackID: trackID,

				TrackNumber: trackNumber,
			},
		)
	}

	if strings.TrimSpace(
		details.Release.Title,
	) == "" {
		addIssue(
			"RELEASE_TITLE_REQUIRED",
			"release title is required",
			nil,
			nil,
		)
	}

	if strings.TrimSpace(
		details.Release.CoverImageURL,
	) == "" ||
		strings.TrimSpace(
			details.Release.CoverImagePublicID,
		) == "" {

		addIssue(
			"RELEASE_ARTWORK_REQUIRED",
			"release artwork is required",
			nil,
			nil,
		)
	}

	switch details.Release.ReleaseType {
	case ReleaseTypeSingle:
		if len(details.Tracks) != 1 {
			addIssue(
				"SINGLE_TRACK_COUNT_INVALID",
				"a single must contain exactly one track",
				nil,
				nil,
			)
		}

	case ReleaseTypeEP:
		if len(details.Tracks) < 2 {
			addIssue(
				"EP_TRACK_COUNT_TOO_LOW",
				"an EP must contain at least two tracks",
				nil,
				nil,
			)
		}

		if len(details.Tracks) > 6 {
			addIssue(
				"EP_TRACK_COUNT_TOO_HIGH",
				"an EP must not contain more than six tracks under the current catalog policy",
				nil,
				nil,
			)
		}

	case ReleaseTypeAlbum:
		if len(details.Tracks) < 2 {
			addIssue(
				"ALBUM_TRACK_COUNT_TOO_LOW",
				"an album must contain at least two tracks",
				nil,
				nil,
			)
		}

	default:
		addIssue(
			"RELEASE_TYPE_INVALID",
			"release type is invalid",
			nil,
			nil,
		)
	}

	expectedTrackNumber := 1

	for _, track := range details.Tracks {
		trackID := track.ID

		if track.ArtistID == nil ||
			*track.ArtistID !=
				details.Release.ArtistID {

			addIssue(
				"TRACK_ARTIST_MISMATCH",
				fmt.Sprintf(
					"track %d does not belong to the release artist",
					track.ID,
				),
				&trackID,
				track.TrackNumber,
			)
		}

		if track.ReleaseID == nil ||
			*track.ReleaseID !=
				details.Release.ID {

			addIssue(
				"TRACK_RELEASE_MISMATCH",
				fmt.Sprintf(
					"track %d is not correctly assigned to this release",
					track.ID,
				),
				&trackID,
				track.TrackNumber,
			)
		}

		if track.TrackNumber == nil {
			addIssue(
				"TRACK_NUMBER_REQUIRED",
				fmt.Sprintf(
					"track %d has no track number",
					track.ID,
				),
				&trackID,
				nil,
			)

			continue
		}

		if *track.TrackNumber !=
			expectedTrackNumber {

			number := expectedTrackNumber

			addIssue(
				"TRACK_NUMBER_GAP",
				fmt.Sprintf(
					"expected track number %d but found track number %d",
					expectedTrackNumber,
					*track.TrackNumber,
				),
				&trackID,
				&number,
			)

			expectedTrackNumber =
				*track.TrackNumber + 1
		} else {
			expectedTrackNumber++
		}

		if strings.TrimSpace(
			track.SongTitle,
		) == "" {

			addIssue(
				"TRACK_TITLE_REQUIRED",
				fmt.Sprintf(
					"track %d has no title",
					track.ID,
				),
				&trackID,
				track.TrackNumber,
			)
		}

		if strings.TrimSpace(
			track.Genre,
		) == "" {

			addIssue(
				"TRACK_GENRE_REQUIRED",
				fmt.Sprintf(
					"track %d has no genre",
					track.ID,
				),
				&trackID,
				track.TrackNumber,
			)
		}

		if strings.TrimSpace(
			track.AudioURL,
		) == "" ||
			strings.TrimSpace(
				track.AudioPublicID,
			) == "" {

			addIssue(
				"TRACK_AUDIO_REQUIRED",
				fmt.Sprintf(
					"track %d has no audio master",
					track.ID,
				),
				&trackID,
				track.TrackNumber,
			)
		}
	}

	result.Valid =
		len(result.Issues) == 0

	return result
}
