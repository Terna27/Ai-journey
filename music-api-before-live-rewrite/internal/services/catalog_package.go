package services

import (
	"archive/zip"
	"errors"
	"fmt"
	"io"
	"path"
	"strings"

	"music-api/internal/models"
)

const (
	CatalogPackageManifestFilename = "catalog.csv"

	CatalogPackageMaxFiles = 2000

	CatalogPackageMaxUncompressedBytes uint64 = 20 * 1024 * 1024 * 1024 // 20 GiB

	CatalogPackageMaxSingleFileBytes uint64 = 2 * 1024 * 1024 * 1024 // 2 GiB

	CatalogPackageMaxCompressionRatio uint64 = 200
)

var (
	ErrCatalogPackageInvalid = errors.New(
		"catalog package is invalid",
	)

	ErrCatalogPackageManifestMissing = errors.New(
		"catalog package does not contain catalog.csv",
	)
)

var catalogArtworkExtensions = map[string]struct{}{
	".jpg":  {},
	".jpeg": {},
	".png":  {},
}

var catalogAudioExtensions = map[string]struct{}{
	".mp3":  {},
	".wav":  {},
	".flac": {},
}

type CatalogPackageIssue struct {
	Code string `json:"code"`

	Message string `json:"message"`

	Path string `json:"path,omitempty"`

	ReleaseKey string `json:"release_key,omitempty"`

	TrackNumber *int `json:"track_number,omitempty"`
}

type CatalogPackagePreflight struct {
	Valid bool `json:"valid"`

	Manifest CatalogManifestPreflight `json:"manifest"`

	TotalFiles int `json:"total_files"`

	TotalUncompressedBytes uint64 `json:"total_uncompressed_bytes"`

	Issues []CatalogPackageIssue `json:"issues"`
}

type catalogPackageEntry struct {
	name string

	file *zip.File
}

// PreflightCatalogPackage validates an uploaded ZIP package without
// extracting it.
//
// The reader must support random access because archive/zip requires
// io.ReaderAt. No database or Cloudinary mutation occurs here.
func PreflightCatalogPackage(
	reader io.ReaderAt,
	size int64,
) (CatalogPackagePreflight, error) {
	result := CatalogPackagePreflight{
		Issues: []CatalogPackageIssue{},
	}

	if size <= 0 {
		return result, fmt.Errorf(
			"%w: package is empty",
			ErrCatalogPackageInvalid,
		)
	}

	archive, err := zip.NewReader(
		reader,
		size,
	)
	if err != nil {
		return result, fmt.Errorf(
			"%w: open ZIP: %v",
			ErrCatalogPackageInvalid,
			err,
		)
	}

	if len(archive.File) > CatalogPackageMaxFiles {
		result.Issues = append(
			result.Issues,
			CatalogPackageIssue{
				Code: "PACKAGE_FILE_COUNT_EXCEEDED",

				Message: fmt.Sprintf(
					"package contains %d entries; maximum is %d",
					len(archive.File),
					CatalogPackageMaxFiles,
				),
			},
		)
	}

	entries := make(
		map[string]catalogPackageEntry,
	)

	caseInsensitiveNames := make(
		map[string]string,
	)

	var manifestFile *zip.File

	for _, file := range archive.File {
		normalized, safe :=
			normalizeArchiveEntryName(
				file.Name,
			)

		if !safe {
			result.Issues = append(
				result.Issues,
				CatalogPackageIssue{
					Code: "PACKAGE_PATH_INVALID",

					Message: "archive entry must use a safe relative path",

					Path: file.Name,
				},
			)

			continue
		}

		// Directories do not represent catalog assets.
		if file.FileInfo().IsDir() {
			continue
		}

		result.TotalFiles++

		uncompressed :=
			file.UncompressedSize64

		result.TotalUncompressedBytes +=
			uncompressed

		if uncompressed >
			CatalogPackageMaxSingleFileBytes {
			result.Issues = append(
				result.Issues,
				CatalogPackageIssue{
					Code: "PACKAGE_FILE_TOO_LARGE",

					Message: fmt.Sprintf(
						"uncompressed file exceeds %d bytes",
						CatalogPackageMaxSingleFileBytes,
					),

					Path: normalized,
				},
			)
		}

		if suspiciousCatalogCompressionRatio(
			file,
		) {
			result.Issues = append(
				result.Issues,
				CatalogPackageIssue{
					Code: "PACKAGE_COMPRESSION_RATIO_EXCEEDED",

					Message: fmt.Sprintf(
						"compression ratio exceeds %d:1 safety limit",
						CatalogPackageMaxCompressionRatio,
					),

					Path: normalized,
				},
			)
		}

		if _, duplicate := entries[normalized]; duplicate {
			result.Issues = append(
				result.Issues,
				CatalogPackageIssue{
					Code: "PACKAGE_PATH_DUPLICATE",

					Message: "archive contains duplicate normalized paths",

					Path: normalized,
				},
			)

			continue
		}

		lowerName := strings.ToLower(
			normalized,
		)

		if previous, collision :=
			caseInsensitiveNames[lowerName]; collision {
			result.Issues = append(
				result.Issues,
				CatalogPackageIssue{
					Code: "PACKAGE_PATH_CASE_COLLISION",

					Message: fmt.Sprintf(
						"archive path collides case-insensitively with %q",
						previous,
					),

					Path: normalized,
				},
			)
		} else {
			caseInsensitiveNames[lowerName] =
				normalized
		}

		entries[normalized] =
			catalogPackageEntry{
				name: normalized,
				file: file,
			}

		if normalized ==
			CatalogPackageManifestFilename {
			manifestFile = file
		}
	}

	if result.TotalUncompressedBytes >
		CatalogPackageMaxUncompressedBytes {
		result.Issues = append(
			result.Issues,
			CatalogPackageIssue{
				Code: "PACKAGE_UNCOMPRESSED_SIZE_EXCEEDED",

				Message: fmt.Sprintf(
					"package expands to %d bytes; maximum is %d",
					result.TotalUncompressedBytes,
					CatalogPackageMaxUncompressedBytes,
				),
			},
		)
	}

	if manifestFile == nil {
		return result, fmt.Errorf(
			"%w",
			ErrCatalogPackageManifestMissing,
		)
	}

	manifestReader, err :=
		manifestFile.Open()
	if err != nil {
		return result, fmt.Errorf(
			"%w: open catalog.csv: %v",
			ErrCatalogPackageInvalid,
			err,
		)
	}
	defer manifestReader.Close()

	manifest, err :=
		ParseCatalogManifestCSV(
			manifestReader,
		)
	if err != nil {
		return result, fmt.Errorf(
			"%w: parse catalog.csv: %v",
			ErrCatalogPackageInvalid,
			err,
		)
	}

	result.Manifest = manifest

	validateCatalogPackageReferences(
		&result,
		entries,
	)

	result.Valid =
		result.Manifest.Valid &&
			len(result.Issues) == 0

	return result, nil
}

func normalizeArchiveEntryName(
	value string,
) (string, bool) {
	value = strings.TrimSpace(
		strings.ReplaceAll(
			value,
			"\\",
			"/",
		),
	)

	if value == "" ||
		strings.HasPrefix(value, "/") {
		return "", false
	}

	// Reject traversal from the raw archive name before path.Clean can
	// normalize it away. For example, artwork/../masters/file.wav must
	// never become masters/file.wav and then appear safe.
	for _, segment := range strings.Split(value, "/") {
		if segment == ".." {
			return "", false
		}
	}

	cleaned := path.Clean(value)

	if cleaned == "." ||
		cleaned == ".." ||
		strings.HasPrefix(
			cleaned,
			"../",
		) {
		return "", false
	}

	firstSegment := cleaned

	if slash := strings.IndexByte(
		firstSegment,
		'/',
	); slash >= 0 {
		firstSegment =
			firstSegment[:slash]
	}

	if strings.Contains(
		firstSegment,
		":",
	) {
		return "", false
	}

	return cleaned, true
}

func suspiciousCatalogCompressionRatio(
	file *zip.File,
) bool {
	if file.UncompressedSize64 == 0 {
		return false
	}

	if file.CompressedSize64 == 0 {
		return true
	}

	return file.UncompressedSize64/
		file.CompressedSize64 >
		CatalogPackageMaxCompressionRatio
}

func validateCatalogPackageReferences(
	result *CatalogPackagePreflight,
	entries map[string]catalogPackageEntry,
) {
	for _, release := range result.Manifest.Manifest.Releases {
		validateCatalogArtworkReference(
			result,
			entries,
			release,
		)

		for _, track := range release.Tracks {
			validateCatalogAudioReference(
				result,
				entries,
				release.ReleaseKey,
				track,
			)
		}
	}
}

func validateCatalogArtworkReference(
	result *CatalogPackagePreflight,
	entries map[string]catalogPackageEntry,
	release models.CatalogManifestRelease,
) {
	filename := normalizeCatalogPackagePath(
		release.ArtworkFilename,
	)

	if filename == "" ||
		!safeCatalogPackagePath(filename) {
		// The manifest validator already reports this problem.
		return
	}

	if !strings.HasPrefix(
		strings.ToLower(filename),
		"artwork/",
	) {
		result.Issues = append(
			result.Issues,
			CatalogPackageIssue{
				Code: "ARTWORK_LOCATION_INVALID",

				Message: "artwork files must be stored under artwork/",

				Path: filename,

				ReleaseKey: release.ReleaseKey,
			},
		)
	}

	if !catalogPackageHasExtension(
		filename,
		catalogArtworkExtensions,
	) {
		result.Issues = append(
			result.Issues,
			CatalogPackageIssue{
				Code: "ARTWORK_TYPE_UNSUPPORTED",

				Message: "artwork must use .jpg, .jpeg, or .png",

				Path: filename,

				ReleaseKey: release.ReleaseKey,
			},
		)
	}

	if _, exists := entries[filename]; !exists {
		result.Issues = append(
			result.Issues,
			CatalogPackageIssue{
				Code: "ARTWORK_FILE_MISSING",

				Message: "referenced artwork file does not exist in the package",

				Path: filename,

				ReleaseKey: release.ReleaseKey,
			},
		)
	}
}

func validateCatalogAudioReference(
	result *CatalogPackagePreflight,
	entries map[string]catalogPackageEntry,
	releaseKey string,
	track models.CatalogManifestTrack,
) {
	filename := normalizeCatalogPackagePath(
		track.AudioFilename,
	)

	if filename == "" ||
		!safeCatalogPackagePath(filename) {
		// The manifest validator already reports this problem.
		return
	}

	trackNumber := track.TrackNumber

	if !strings.HasPrefix(
		strings.ToLower(filename),
		"masters/",
	) {
		result.Issues = append(
			result.Issues,
			CatalogPackageIssue{
				Code: "AUDIO_LOCATION_INVALID",

				Message: "audio masters must be stored under masters/",

				Path: filename,

				ReleaseKey: releaseKey,

				TrackNumber: &trackNumber,
			},
		)
	}

	if !catalogPackageHasExtension(
		filename,
		catalogAudioExtensions,
	) {
		result.Issues = append(
			result.Issues,
			CatalogPackageIssue{
				Code: "AUDIO_TYPE_UNSUPPORTED",

				Message: "audio master must use .mp3, .wav, or .flac",

				Path: filename,

				ReleaseKey: releaseKey,

				TrackNumber: &trackNumber,
			},
		)
	}

	if _, exists := entries[filename]; !exists {
		result.Issues = append(
			result.Issues,
			CatalogPackageIssue{
				Code: "AUDIO_FILE_MISSING",

				Message: "referenced audio master does not exist in the package",

				Path: filename,

				ReleaseKey: releaseKey,

				TrackNumber: &trackNumber,
			},
		)
	}
}

func catalogPackageHasExtension(
	filename string,
	allowed map[string]struct{},
) bool {
	extension := strings.ToLower(
		path.Ext(filename),
	)

	_, ok := allowed[extension]

	return ok
}
