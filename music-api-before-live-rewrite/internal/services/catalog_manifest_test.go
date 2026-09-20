package services

import (
	"errors"
	"strings"
	"testing"
)

const catalogManifestTestHeader = `release_key,release_title,release_type,release_date,description,artwork_filename,track_number,track_title,genre,audio_filename,audio_key
`

func TestParseCatalogManifestCSVValidEP(
	t *testing.T,
) {
	csvData := catalogManifestTestHeader +
		`ep-001,Homecoming,EP,2026-10-20,Debut EP,artwork/homecoming.jpg,1,Intro,Afrobeats,masters/01-intro.wav,homecoming-01
ep-001,Homecoming,EP,2026-10-20,Debut EP,artwork/homecoming.jpg,2,Home,Afrobeats,masters/02-home.wav,homecoming-02
`

	result, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if !result.Valid {
		t.Fatalf(
			"expected valid manifest, issues=%+v",
			result.Issues,
		)
	}

	if result.TotalReleases != 1 {
		t.Fatalf(
			"TotalReleases=%d, want 1",
			result.TotalReleases,
		)
	}

	if result.TotalTracks != 2 {
		t.Fatalf(
			"TotalTracks=%d, want 2",
			result.TotalTracks,
		)
	}

	if len(result.Manifest.Releases) != 1 {
		t.Fatalf(
			"releases=%d, want 1",
			len(result.Manifest.Releases),
		)
	}

	if len(
		result.Manifest.Releases[0].Tracks,
	) != 2 {
		t.Fatalf(
			"tracks=%d, want 2",
			len(
				result.Manifest.Releases[0].Tracks,
			),
		)
	}
}

func TestParseCatalogManifestCSVValidMultipleReleases(
	t *testing.T,
) {
	csvData := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,2026-11-01,,artwork/night.jpg,1,Night Road,Afrobeats,masters/night.wav,night-road
ep-001,Homecoming,EP,2026-10-20,Debut EP,artwork/home.jpg,1,Intro,Afrobeats,masters/intro.wav,intro
ep-001,Homecoming,EP,2026-10-20,Debut EP,artwork/home.jpg,2,Home,Afrobeats,masters/home.wav,home
`

	result, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if !result.Valid {
		t.Fatalf(
			"expected valid manifest, issues=%+v",
			result.Issues,
		)
	}

	if result.TotalReleases != 2 {
		t.Fatalf(
			"TotalReleases=%d, want 2",
			result.TotalReleases,
		)
	}

	if result.TotalTracks != 3 {
		t.Fatalf(
			"TotalTracks=%d, want 3",
			result.TotalTracks,
		)
	}
}

func TestParseCatalogManifestCSVRejectsBadHeader(
	t *testing.T,
) {
	csvData := `wrong,release_title
x,y
`

	_, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)

	if !errors.Is(
		err,
		ErrCatalogManifestInvalidHeader,
	) {
		t.Fatalf(
			"error=%v, want ErrCatalogManifestInvalidHeader",
			err,
		)
	}
}

func TestParseCatalogManifestCSVRejectsEmpty(
	t *testing.T,
) {
	_, err := ParseCatalogManifestCSV(
		strings.NewReader(
			catalogManifestTestHeader,
		),
	)

	if !errors.Is(
		err,
		ErrCatalogManifestEmpty,
	) {
		t.Fatalf(
			"error=%v, want ErrCatalogManifestEmpty",
			err,
		)
	}
}

func TestParseCatalogManifestCSVRejectsDuplicateTrackNumber(
	t *testing.T,
) {
	csvData := catalogManifestTestHeader +
		`ep-001,Homecoming,EP,2026-10-20,,artwork/home.jpg,1,Intro,Afrobeats,masters/intro.wav,
ep-001,Homecoming,EP,2026-10-20,,artwork/home.jpg,1,Home,Afrobeats,masters/home.wav,
`

	result, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	requireCatalogManifestIssue(
		t,
		result,
		"TRACK_NUMBER_DUPLICATE",
	)
}

func TestParseCatalogManifestCSVRejectsTrackGap(
	t *testing.T,
) {
	csvData := catalogManifestTestHeader +
		`ep-001,Homecoming,EP,2026-10-20,,artwork/home.jpg,1,Intro,Afrobeats,masters/intro.wav,
ep-001,Homecoming,EP,2026-10-20,,artwork/home.jpg,3,Home,Afrobeats,masters/home.wav,
`

	result, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	requireCatalogManifestIssue(
		t,
		result,
		"TRACK_SEQUENCE_INVALID",
	)
}

func TestParseCatalogManifestCSVRejectsSingleWithTwoTracks(
	t *testing.T,
) {
	csvData := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,2026-11-01,,artwork/night.jpg,1,Part One,Afrobeats,masters/one.wav,
single-001,Night Road,SINGLE,2026-11-01,,artwork/night.jpg,2,Part Two,Afrobeats,masters/two.wav,
`

	result, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	requireCatalogManifestIssue(
		t,
		result,
		"SINGLE_TRACK_COUNT_INVALID",
	)
}

func TestParseCatalogManifestCSVRejectsEPWithOneTrack(
	t *testing.T,
) {
	csvData := catalogManifestTestHeader +
		`ep-001,Homecoming,EP,2026-10-20,,artwork/home.jpg,1,Intro,Afrobeats,masters/intro.wav,
`

	result, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	requireCatalogManifestIssue(
		t,
		result,
		"EP_TRACK_COUNT_TOO_LOW",
	)
}

func TestParseCatalogManifestCSVRejectsAlbumWithOneTrack(
	t *testing.T,
) {
	csvData := catalogManifestTestHeader +
		`album-001,Homecoming,ALBUM,2026-10-20,,artwork/home.jpg,1,Intro,Afrobeats,masters/intro.wav,
`

	result, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	requireCatalogManifestIssue(
		t,
		result,
		"ALBUM_TRACK_COUNT_TOO_LOW",
	)
}

func TestParseCatalogManifestCSVRejectsInconsistentReleaseMetadata(
	t *testing.T,
) {
	csvData := catalogManifestTestHeader +
		`ep-001,Homecoming,EP,2026-10-20,Original,artwork/home.jpg,1,Intro,Afrobeats,masters/intro.wav,
ep-001,Changed Title,ALBUM,2026-10-21,Changed,artwork/other.jpg,2,Home,Afrobeats,masters/home.wav,
`

	result, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	for _, code := range []string{
		"RELEASE_TITLE_INCONSISTENT",
		"RELEASE_TYPE_INCONSISTENT",
		"RELEASE_DATE_INCONSISTENT",
		"RELEASE_DESCRIPTION_INCONSISTENT",
		"ARTWORK_FILENAME_INCONSISTENT",
	} {
		requireCatalogManifestIssue(
			t,
			result,
			code,
		)
	}
}

func TestParseCatalogManifestCSVRejectsDuplicateAudioReference(
	t *testing.T,
) {
	csvData := catalogManifestTestHeader +
		`single-001,First,SINGLE,2026-11-01,,artwork/first.jpg,1,First,Afrobeats,masters/shared.wav,
single-002,Second,SINGLE,2026-11-02,,artwork/second.jpg,1,Second,Afrobeats,MASTERS/shared.wav,
`

	result, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	requireCatalogManifestIssue(
		t,
		result,
		"AUDIO_FILENAME_DUPLICATE",
	)
}

func TestParseCatalogManifestCSVRejectsUnsafePaths(
	t *testing.T,
) {
	csvData := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,2026-11-01,,../secret.jpg,1,Night Road,Afrobeats,/tmp/master.wav,
`

	result, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	requireCatalogManifestIssue(
		t,
		result,
		"ARTWORK_PATH_INVALID",
	)

	requireCatalogManifestIssue(
		t,
		result,
		"AUDIO_PATH_INVALID",
	)
}

func TestParseCatalogManifestCSVRejectsInvalidDate(
	t *testing.T,
) {
	csvData := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,20-10-2026,,artwork/night.jpg,1,Night Road,Afrobeats,masters/night.wav,
`

	result, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	requireCatalogManifestIssue(
		t,
		result,
		"RELEASE_DATE_INVALID",
	)
}

func TestParseCatalogManifestCSVRejectsRequiredTrackMetadata(
	t *testing.T,
) {
	csvData := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,2026-11-01,,artwork/night.jpg,0,,,,
`

	result, err := ParseCatalogManifestCSV(
		strings.NewReader(csvData),
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	for _, code := range []string{
		"TRACK_NUMBER_INVALID",
		"TRACK_TITLE_REQUIRED",
		"GENRE_REQUIRED",
		"AUDIO_FILENAME_REQUIRED",
	} {
		requireCatalogManifestIssue(
			t,
			result,
			code,
		)
	}
}

func requireCatalogManifestIssue(
	t *testing.T,
	result CatalogManifestPreflight,
	code string,
) {
	t.Helper()

	if result.Valid {
		t.Fatalf(
			"manifest unexpectedly valid; wanted issue %s",
			code,
		)
	}

	for _, issue := range result.Issues {
		if issue.Code == code {
			return
		}
	}

	t.Fatalf(
		"missing issue %s; issues=%+v",
		code,
		result.Issues,
	)
}
