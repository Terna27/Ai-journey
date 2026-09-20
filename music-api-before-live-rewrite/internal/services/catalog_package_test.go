package services

import (
	"archive/zip"
	"bytes"
	"errors"
	"strings"
	"testing"
)

func TestPreflightCatalogPackageValid(
	t *testing.T,
) {
	manifest := catalogManifestTestHeader +
		`ep-001,Homecoming,EP,2026-10-20,Debut EP,artwork/homecoming.jpg,1,Intro,Afrobeats,masters/01-intro.wav,homecoming-01
ep-001,Homecoming,EP,2026-10-20,Debut EP,artwork/homecoming.jpg,2,Home,Afrobeats,masters/02-home.flac,homecoming-02
`

	data := buildCatalogTestZIP(
		t,
		map[string]string{
			"catalog.csv": manifest,

			"artwork/homecoming.jpg": "fake-jpeg",

			"masters/01-intro.wav": "fake-wav",

			"masters/02-home.flac": "fake-flac",
		},
	)

	result, err := PreflightCatalogPackage(
		bytes.NewReader(data),
		int64(len(data)),
	)
	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if !result.Valid {
		t.Fatalf(
			"expected valid package, manifest issues=%+v package issues=%+v",
			result.Manifest.Issues,
			result.Issues,
		)
	}

	if result.TotalFiles != 4 {
		t.Fatalf(
			"TotalFiles=%d, want 4",
			result.TotalFiles,
		)
	}

	if result.Manifest.TotalReleases != 1 {
		t.Fatalf(
			"TotalReleases=%d, want 1",
			result.Manifest.TotalReleases,
		)
	}

	if result.Manifest.TotalTracks != 2 {
		t.Fatalf(
			"TotalTracks=%d, want 2",
			result.Manifest.TotalTracks,
		)
	}
}

func TestPreflightCatalogPackageRejectsMissingManifest(
	t *testing.T,
) {
	data := buildCatalogTestZIP(
		t,
		map[string]string{
			"artwork/cover.jpg": "cover",
		},
	)

	_, err := PreflightCatalogPackage(
		bytes.NewReader(data),
		int64(len(data)),
	)

	if !errors.Is(
		err,
		ErrCatalogPackageManifestMissing,
	) {
		t.Fatalf(
			"error=%v, want ErrCatalogPackageManifestMissing",
			err,
		)
	}
}

func TestPreflightCatalogPackageRejectsMissingArtwork(
	t *testing.T,
) {
	manifest := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,2026-11-01,,artwork/missing.jpg,1,Night Road,Afrobeats,masters/night.wav,
`

	data := buildCatalogTestZIP(
		t,
		map[string]string{
			"catalog.csv": manifest,

			"masters/night.wav": "audio",
		},
	)

	result := requireCatalogPackageResult(
		t,
		data,
	)

	requireCatalogPackageIssue(
		t,
		result,
		"ARTWORK_FILE_MISSING",
	)
}

func TestPreflightCatalogPackageRejectsMissingAudio(
	t *testing.T,
) {
	manifest := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,2026-11-01,,artwork/night.jpg,1,Night Road,Afrobeats,masters/missing.wav,
`

	data := buildCatalogTestZIP(
		t,
		map[string]string{
			"catalog.csv": manifest,

			"artwork/night.jpg": "cover",
		},
	)

	result := requireCatalogPackageResult(
		t,
		data,
	)

	requireCatalogPackageIssue(
		t,
		result,
		"AUDIO_FILE_MISSING",
	)
}

func TestPreflightCatalogPackageRejectsUnsupportedArtwork(
	t *testing.T,
) {
	manifest := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,2026-11-01,,artwork/night.gif,1,Night Road,Afrobeats,masters/night.wav,
`

	data := buildCatalogTestZIP(
		t,
		map[string]string{
			"catalog.csv": manifest,

			"artwork/night.gif": "gif",

			"masters/night.wav": "audio",
		},
	)

	result := requireCatalogPackageResult(
		t,
		data,
	)

	requireCatalogPackageIssue(
		t,
		result,
		"ARTWORK_TYPE_UNSUPPORTED",
	)
}

func TestPreflightCatalogPackageRejectsUnsupportedAudio(
	t *testing.T,
) {
	manifest := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,2026-11-01,,artwork/night.jpg,1,Night Road,Afrobeats,masters/night.aac,
`

	data := buildCatalogTestZIP(
		t,
		map[string]string{
			"catalog.csv": manifest,

			"artwork/night.jpg": "cover",

			"masters/night.aac": "audio",
		},
	)

	result := requireCatalogPackageResult(
		t,
		data,
	)

	requireCatalogPackageIssue(
		t,
		result,
		"AUDIO_TYPE_UNSUPPORTED",
	)
}

func TestPreflightCatalogPackageEnforcesProfessionalDirectories(
	t *testing.T,
) {
	manifest := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,2026-11-01,,cover.jpg,1,Night Road,Afrobeats,night.wav,
`

	data := buildCatalogTestZIP(
		t,
		map[string]string{
			"catalog.csv": manifest,

			"cover.jpg": "cover",

			"night.wav": "audio",
		},
	)

	result := requireCatalogPackageResult(
		t,
		data,
	)

	requireCatalogPackageIssue(
		t,
		result,
		"ARTWORK_LOCATION_INVALID",
	)

	requireCatalogPackageIssue(
		t,
		result,
		"AUDIO_LOCATION_INVALID",
	)
}

func TestPreflightCatalogPackageRejectsTraversalEntry(
	t *testing.T,
) {
	manifest := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,2026-11-01,,artwork/night.jpg,1,Night Road,Afrobeats,masters/night.wav,
`

	data := buildCatalogTestZIP(
		t,
		map[string]string{
			"catalog.csv": manifest,

			"artwork/night.jpg": "cover",

			"masters/night.wav": "audio",

			"../escape.txt": "escape",
		},
	)

	result := requireCatalogPackageResult(
		t,
		data,
	)

	requireCatalogPackageIssue(
		t,
		result,
		"PACKAGE_PATH_INVALID",
	)
}

func TestPreflightCatalogPackageRejectsEmbeddedTraversalEntry(
	t *testing.T,
) {
	manifest := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,2026-11-01,,artwork/night.jpg,1,Night Road,Afrobeats,masters/night.wav,
`

	data := buildCatalogTestZIP(
		t,
		map[string]string{
			"catalog.csv": manifest,

			"artwork/night.jpg": "cover",

			"masters/night.wav": "audio",

			"artwork/../escape.txt": "escape",
		},
	)

	result := requireCatalogPackageResult(
		t,
		data,
	)

	requireCatalogPackageIssue(
		t,
		result,
		"PACKAGE_PATH_INVALID",
	)
}

func TestPreflightCatalogPackageRejectsCaseCollision(
	t *testing.T,
) {
	manifest := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,2026-11-01,,artwork/night.jpg,1,Night Road,Afrobeats,masters/night.wav,
`

	data := buildCatalogTestZIP(
		t,
		map[string]string{
			"catalog.csv": manifest,

			"artwork/night.jpg": "cover",

			"masters/night.wav": "audio",

			"MASTERS/NIGHT.WAV": "other",
		},
	)

	result := requireCatalogPackageResult(
		t,
		data,
	)

	requireCatalogPackageIssue(
		t,
		result,
		"PACKAGE_PATH_CASE_COLLISION",
	)
}

func TestPreflightCatalogPackageRejectsManifestProblems(
	t *testing.T,
) {
	manifest := catalogManifestTestHeader +
		`single-001,Night Road,SINGLE,bad-date,,artwork/night.jpg,1,,Afrobeats,masters/night.wav,
`

	data := buildCatalogTestZIP(
		t,
		map[string]string{
			"catalog.csv": manifest,

			"artwork/night.jpg": "cover",

			"masters/night.wav": "audio",
		},
	)

	result := requireCatalogPackageResult(
		t,
		data,
	)

	if result.Manifest.Valid {
		t.Fatal(
			"expected embedded manifest preflight to fail",
		)
	}

	requireCatalogManifestIssue(
		t,
		result.Manifest,
		"RELEASE_DATE_INVALID",
	)

	requireCatalogManifestIssue(
		t,
		result.Manifest,
		"TRACK_TITLE_REQUIRED",
	)
}

func TestNormalizeArchiveEntryNameRejectsUnsafeNames(
	t *testing.T,
) {
	values := []string{
		"",
		".",
		"..",
		"../secret",
		"artwork/../secret",
		"masters/../../secret",
		"safe/../safe-again/file.wav",
		`artwork\..\secret`,
		"/absolute/file",
		`C:\secret\file`,
		"https://example.com/file",
	}

	for _, value := range values {
		t.Run(
			strings.ReplaceAll(
				value,
				"/",
				"_",
			),
			func(t *testing.T) {
				if _, safe :=
					normalizeArchiveEntryName(
						value,
					); safe {
					t.Fatalf(
						"%q unexpectedly accepted",
						value,
					)
				}
			},
		)
	}
}

func buildCatalogTestZIP(
	t *testing.T,
	files map[string]string,
) []byte {
	t.Helper()

	var buffer bytes.Buffer

	writer := zip.NewWriter(
		&buffer,
	)

	for filename, content := range files {
		entry, err := writer.Create(
			filename,
		)
		if err != nil {
			t.Fatalf(
				"create ZIP entry %q: %v",
				filename,
				err,
			)
		}

		if _, err := entry.Write(
			[]byte(content),
		); err != nil {
			t.Fatalf(
				"write ZIP entry %q: %v",
				filename,
				err,
			)
		}
	}

	if err := writer.Close(); err != nil {
		t.Fatalf(
			"close ZIP: %v",
			err,
		)
	}

	return buffer.Bytes()
}

func requireCatalogPackageResult(
	t *testing.T,
	data []byte,
) CatalogPackagePreflight {
	t.Helper()

	result, err := PreflightCatalogPackage(
		bytes.NewReader(data),
		int64(len(data)),
	)
	if err != nil {
		t.Fatalf(
			"unexpected package error: %v",
			err,
		)
	}

	if result.Valid {
		t.Fatal(
			"package unexpectedly valid",
		)
	}

	return result
}

func requireCatalogPackageIssue(
	t *testing.T,
	result CatalogPackagePreflight,
	code string,
) {
	t.Helper()

	for _, issue := range result.Issues {
		if issue.Code == code {
			return
		}
	}

	t.Fatalf(
		"missing package issue %q; issues=%+v",
		code,
		result.Issues,
	)
}
