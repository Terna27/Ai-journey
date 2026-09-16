package services

import (
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"path"
	"strconv"
	"strings"
	"time"

	"music-api/internal/models"
)

const CatalogManifestVersion = "1"

var (
	ErrCatalogManifestEmpty = errors.New(
		"catalog manifest contains no data rows",
	)

	ErrCatalogManifestInvalidHeader = errors.New(
		"catalog manifest header is invalid",
	)
)

var catalogManifestHeaders = []string{
	"release_key",
	"release_title",
	"release_type",
	"release_date",
	"description",
	"artwork_filename",
	"track_number",
	"track_title",
	"genre",
	"audio_filename",
	"audio_key",
}

// CatalogManifestIssue is one machine-readable preflight problem.
//
// Row is the physical CSV row, including the header as row 1.
type CatalogManifestIssue struct {
	Code string `json:"code"`

	Message string `json:"message"`

	Row *int `json:"row,omitempty"`

	ReleaseKey string `json:"release_key,omitempty"`

	Field string `json:"field,omitempty"`
}

// CatalogManifestPreflight is the normalized result of parsing and
// validating one professional CSV catalog manifest.
type CatalogManifestPreflight struct {
	Valid bool `json:"valid"`

	Manifest models.CatalogManifest `json:"manifest"`

	TotalReleases int `json:"total_releases"`

	TotalTracks int `json:"total_tracks"`

	Issues []CatalogManifestIssue `json:"issues"`
}

type catalogManifestRow struct {
	rowNumber int

	releaseKey      string
	releaseTitle    string
	releaseType     string
	releaseDate     string
	description     string
	artworkFilename string

	trackNumber   string
	trackTitle    string
	genre         string
	audioFilename string
	audioKey      string
}

type catalogReleaseAccumulator struct {
	release models.CatalogManifestRelease

	firstRow int

	releaseDateText string

	trackNumbers map[int]int
}

// ParseCatalogManifestCSV parses and preflights the professional CSV
// delivery manifest.
//
// It deliberately performs no database, HTTP, filesystem, ZIP, or
// Cloudinary mutations. Invalid deliveries therefore cannot create
// partial catalog state.
func ParseCatalogManifestCSV(
	reader io.Reader,
) (CatalogManifestPreflight, error) {
	result := emptyCatalogManifestPreflight()

	csvReader := csv.NewReader(reader)
	csvReader.TrimLeadingSpace = true
	csvReader.FieldsPerRecord = -1

	header, err := csvReader.Read()
	if err != nil {
		if errors.Is(err, io.EOF) {
			return result, ErrCatalogManifestEmpty
		}

		return result, fmt.Errorf(
			"read catalog manifest header: %w",
			err,
		)
	}

	if err := validateCatalogManifestHeader(
		header,
	); err != nil {
		return result, err
	}

	rows := make([]catalogManifestRow, 0)

	rowNumber := 1

	for {
		record, err := csvReader.Read()

		if errors.Is(err, io.EOF) {
			break
		}

		rowNumber++

		if err != nil {
			return result, fmt.Errorf(
				"read catalog manifest row %d: %w",
				rowNumber,
				err,
			)
		}

		if catalogManifestRecordBlank(record) {
			continue
		}

		if len(record) != len(catalogManifestHeaders) {
			return result, fmt.Errorf(
				"catalog manifest row %d has %d columns; expected %d",
				rowNumber,
				len(record),
				len(catalogManifestHeaders),
			)
		}

		rows = append(
			rows,
			catalogManifestRow{
				rowNumber: rowNumber,

				releaseKey: strings.TrimSpace(
					record[0],
				),

				releaseTitle: strings.TrimSpace(
					record[1],
				),

				releaseType: strings.ToUpper(
					strings.TrimSpace(record[2]),
				),

				releaseDate: strings.TrimSpace(
					record[3],
				),

				description: strings.TrimSpace(
					record[4],
				),

				artworkFilename: normalizeCatalogPackagePath(
					record[5],
				),

				trackNumber: strings.TrimSpace(
					record[6],
				),

				trackTitle: strings.TrimSpace(
					record[7],
				),

				genre: strings.TrimSpace(
					record[8],
				),

				audioFilename: normalizeCatalogPackagePath(
					record[9],
				),

				audioKey: strings.TrimSpace(
					record[10],
				),
			},
		)
	}

	if len(rows) == 0 {
		return result, ErrCatalogManifestEmpty
	}

	return preflightCatalogManifestRows(rows), nil
}

func emptyCatalogManifestPreflight() CatalogManifestPreflight {
	return CatalogManifestPreflight{
		Manifest: models.CatalogManifest{
			Version:  CatalogManifestVersion,
			Releases: []models.CatalogManifestRelease{},
		},

		Issues: []CatalogManifestIssue{},
	}
}

func validateCatalogManifestHeader(
	header []string,
) error {
	if len(header) != len(catalogManifestHeaders) {
		return fmt.Errorf(
			"%w: expected %d columns, got %d",
			ErrCatalogManifestInvalidHeader,
			len(catalogManifestHeaders),
			len(header),
		)
	}

	for index, expected := range catalogManifestHeaders {
		actual := strings.TrimSpace(
			strings.TrimPrefix(
				header[index],
				"\uFEFF",
			),
		)

		if actual != expected {
			return fmt.Errorf(
				"%w: column %d must be %q, got %q",
				ErrCatalogManifestInvalidHeader,
				index+1,
				expected,
				actual,
			)
		}
	}

	return nil
}

func catalogManifestRecordBlank(
	record []string,
) bool {
	for _, value := range record {
		if strings.TrimSpace(value) != "" {
			return false
		}
	}

	return true
}

func normalizeCatalogPackagePath(
	value string,
) string {
	value = strings.TrimSpace(value)

	if value == "" {
		return ""
	}

	value = strings.ReplaceAll(
		value,
		"\\",
		"/",
	)

	return path.Clean(value)
}

// safeCatalogPackagePath accepts only normalized relative package paths.
// It rejects absolute paths, traversal, "." and empty paths.
//
// ZIP extraction will enforce this again. Preflight performs the first
// boundary check so unsafe references never enter normalized manifests.
func safeCatalogPackagePath(
	value string,
) bool {
	value = strings.TrimSpace(
		strings.ReplaceAll(
			value,
			"\\",
			"/",
		),
	)

	if value == "" {
		return false
	}

	if strings.HasPrefix(value, "/") {
		return false
	}

	cleaned := path.Clean(value)

	if cleaned == "." ||
		cleaned == ".." ||
		strings.HasPrefix(cleaned, "../") {
		return false
	}

	// Reject drive-like and scheme-like values such as C:/file or
	// https://host/file. Manifest media references must point inside
	// the uploaded catalog package.
	firstSegment := cleaned

	if slash := strings.IndexByte(
		firstSegment,
		'/',
	); slash >= 0 {
		firstSegment = firstSegment[:slash]
	}

	if strings.Contains(firstSegment, ":") {
		return false
	}

	return true
}

func preflightCatalogManifestRows(
	rows []catalogManifestRow,
) CatalogManifestPreflight {
	result := emptyCatalogManifestPreflight()

	releases := make(
		map[string]*catalogReleaseAccumulator,
	)

	releaseOrder := make(
		[]string,
		0,
	)

	globalAudioFiles := make(
		map[string]int,
	)

	addIssue := func(
		code string,
		message string,
		row int,
		releaseKey string,
		field string,
	) {
		rowCopy := row

		result.Issues = append(
			result.Issues,
			CatalogManifestIssue{
				Code:       code,
				Message:    message,
				Row:        &rowCopy,
				ReleaseKey: releaseKey,
				Field:      field,
			},
		)
	}

	for _, row := range rows {
		if row.releaseKey == "" {
			addIssue(
				"RELEASE_KEY_REQUIRED",
				"release_key is required",
				row.rowNumber,
				"",
				"release_key",
			)

			continue
		}

		if row.releaseTitle == "" {
			addIssue(
				"RELEASE_TITLE_REQUIRED",
				"release_title is required",
				row.rowNumber,
				row.releaseKey,
				"release_title",
			)
		}

		releaseType, releaseTypeValid :=
			parseCatalogManifestReleaseType(
				row.releaseType,
			)

		if !releaseTypeValid {
			addIssue(
				"RELEASE_TYPE_INVALID",
				"release_type must be SINGLE, EP, or ALBUM",
				row.rowNumber,
				row.releaseKey,
				"release_type",
			)
		}

		releaseDate, releaseDateValid :=
			parseCatalogManifestReleaseDate(
				row.releaseDate,
			)

		if !releaseDateValid {
			addIssue(
				"RELEASE_DATE_INVALID",
				"release_date must use YYYY-MM-DD format",
				row.rowNumber,
				row.releaseKey,
				"release_date",
			)
		}

		if row.artworkFilename == "" {
			addIssue(
				"ARTWORK_FILENAME_REQUIRED",
				"artwork_filename is required",
				row.rowNumber,
				row.releaseKey,
				"artwork_filename",
			)
		} else if !safeCatalogPackagePath(
			row.artworkFilename,
		) {
			addIssue(
				"ARTWORK_PATH_INVALID",
				"artwork_filename must be a safe relative package path",
				row.rowNumber,
				row.releaseKey,
				"artwork_filename",
			)
		}

		accumulator, exists :=
			releases[row.releaseKey]

		if !exists {
			accumulator = &catalogReleaseAccumulator{
				release: models.CatalogManifestRelease{
					ReleaseKey: row.releaseKey,

					Title: row.releaseTitle,

					ReleaseType: releaseType,

					Description: row.description,

					ReleaseDate: releaseDate,

					ArtworkFilename: row.artworkFilename,

					Tracks: []models.CatalogManifestTrack{},
				},

				firstRow: row.rowNumber,

				releaseDateText: row.releaseDate,

				trackNumbers: make(
					map[int]int,
				),
			}

			releases[row.releaseKey] =
				accumulator

			releaseOrder = append(
				releaseOrder,
				row.releaseKey,
			)
		} else {
			validateCatalogReleaseConsistency(
				accumulator,
				row,
				addIssue,
			)
		}

		trackNumber, trackNumberValid :=
			parseCatalogManifestTrackNumber(
				row.trackNumber,
			)

		if !trackNumberValid {
			addIssue(
				"TRACK_NUMBER_INVALID",
				"track_number must be a positive integer",
				row.rowNumber,
				row.releaseKey,
				"track_number",
			)
		} else {
			if previousRow, duplicate :=
				accumulator.trackNumbers[trackNumber]; duplicate {
				addIssue(
					"TRACK_NUMBER_DUPLICATE",
					fmt.Sprintf(
						"track_number %d duplicates row %d",
						trackNumber,
						previousRow,
					),
					row.rowNumber,
					row.releaseKey,
					"track_number",
				)
			} else {
				accumulator.trackNumbers[trackNumber] =
					row.rowNumber
			}
		}

		if row.trackTitle == "" {
			addIssue(
				"TRACK_TITLE_REQUIRED",
				"track_title is required",
				row.rowNumber,
				row.releaseKey,
				"track_title",
			)
		}

		if row.genre == "" {
			addIssue(
				"GENRE_REQUIRED",
				"genre is required",
				row.rowNumber,
				row.releaseKey,
				"genre",
			)
		}

		if row.audioFilename == "" {
			addIssue(
				"AUDIO_FILENAME_REQUIRED",
				"audio_filename is required",
				row.rowNumber,
				row.releaseKey,
				"audio_filename",
			)
		} else {
			if !safeCatalogPackagePath(
				row.audioFilename,
			) {
				addIssue(
					"AUDIO_PATH_INVALID",
					"audio_filename must be a safe relative package path",
					row.rowNumber,
					row.releaseKey,
					"audio_filename",
				)
			}

			audioLookupKey := strings.ToLower(
				row.audioFilename,
			)

			if previousRow, duplicate :=
				globalAudioFiles[audioLookupKey]; duplicate {
				addIssue(
					"AUDIO_FILENAME_DUPLICATE",
					fmt.Sprintf(
						"audio_filename is already referenced by row %d",
						previousRow,
					),
					row.rowNumber,
					row.releaseKey,
					"audio_filename",
				)
			} else {
				globalAudioFiles[audioLookupKey] =
					row.rowNumber
			}
		}

		accumulator.release.Tracks = append(
			accumulator.release.Tracks,
			models.CatalogManifestTrack{
				TrackNumber: trackNumber,

				Title: row.trackTitle,

				Genre: row.genre,

				AudioFilename: row.audioFilename,

				AudioKey: row.audioKey,
			},
		)
	}

	for _, releaseKey := range releaseOrder {
		accumulator := releases[releaseKey]

		validateCatalogManifestTrackSequence(
			accumulator,
			addIssue,
		)

		validateCatalogManifestTrackCount(
			accumulator,
			addIssue,
		)

		result.Manifest.Releases = append(
			result.Manifest.Releases,
			accumulator.release,
		)

		result.TotalTracks += len(
			accumulator.release.Tracks,
		)
	}

	result.TotalReleases = len(
		result.Manifest.Releases,
	)

	result.Valid = len(result.Issues) == 0

	return result
}

func parseCatalogManifestReleaseType(
	value string,
) (models.ReleaseType, bool) {
	switch models.ReleaseType(value) {
	case models.ReleaseTypeSingle:
		return models.ReleaseTypeSingle, true

	case models.ReleaseTypeEP:
		return models.ReleaseTypeEP, true

	case models.ReleaseTypeAlbum:
		return models.ReleaseTypeAlbum, true

	default:
		return models.ReleaseType(value), false
	}
}

func parseCatalogManifestReleaseDate(
	value string,
) (*time.Time, bool) {
	if value == "" {
		return nil, true
	}

	parsed, err := time.Parse(
		"2006-01-02",
		value,
	)

	if err != nil {
		return nil, false
	}

	return &parsed, true
}

func parseCatalogManifestTrackNumber(
	value string,
) (int, bool) {
	parsed, err := strconv.Atoi(value)

	if err != nil || parsed <= 0 {
		return 0, false
	}

	return parsed, true
}

func validateCatalogReleaseConsistency(
	accumulator *catalogReleaseAccumulator,
	row catalogManifestRow,
	addIssue func(
		string,
		string,
		int,
		string,
		string,
	),
) {
	if row.releaseTitle != accumulator.release.Title {
		addIssue(
			"RELEASE_TITLE_INCONSISTENT",
			fmt.Sprintf(
				"release_title must match row %d for release_key %q",
				accumulator.firstRow,
				row.releaseKey,
			),
			row.rowNumber,
			row.releaseKey,
			"release_title",
		)
	}

	if models.ReleaseType(row.releaseType) !=
		accumulator.release.ReleaseType {
		addIssue(
			"RELEASE_TYPE_INCONSISTENT",
			fmt.Sprintf(
				"release_type must match row %d for release_key %q",
				accumulator.firstRow,
				row.releaseKey,
			),
			row.rowNumber,
			row.releaseKey,
			"release_type",
		)
	}

	if row.releaseDate != accumulator.releaseDateText {
		addIssue(
			"RELEASE_DATE_INCONSISTENT",
			fmt.Sprintf(
				"release_date must match row %d for release_key %q",
				accumulator.firstRow,
				row.releaseKey,
			),
			row.rowNumber,
			row.releaseKey,
			"release_date",
		)
	}

	if row.description !=
		accumulator.release.Description {
		addIssue(
			"RELEASE_DESCRIPTION_INCONSISTENT",
			fmt.Sprintf(
				"description must match row %d for release_key %q",
				accumulator.firstRow,
				row.releaseKey,
			),
			row.rowNumber,
			row.releaseKey,
			"description",
		)
	}

	if row.artworkFilename !=
		accumulator.release.ArtworkFilename {
		addIssue(
			"ARTWORK_FILENAME_INCONSISTENT",
			fmt.Sprintf(
				"artwork_filename must match row %d for release_key %q",
				accumulator.firstRow,
				row.releaseKey,
			),
			row.rowNumber,
			row.releaseKey,
			"artwork_filename",
		)
	}
}

func validateCatalogManifestTrackSequence(
	accumulator *catalogReleaseAccumulator,
	addIssue func(
		string,
		string,
		int,
		string,
		string,
	),
) {
	trackCount := len(
		accumulator.release.Tracks,
	)

	if trackCount == 0 {
		return
	}

	for expected := 1; expected <= trackCount; expected++ {
		if _, exists :=
			accumulator.trackNumbers[expected]; !exists {
			addIssue(
				"TRACK_SEQUENCE_INVALID",
				fmt.Sprintf(
					"track numbers for release %q must be contiguous starting at 1; missing %d",
					accumulator.release.ReleaseKey,
					expected,
				),
				accumulator.firstRow,
				accumulator.release.ReleaseKey,
				"track_number",
			)
		}
	}
}

func validateCatalogManifestTrackCount(
	accumulator *catalogReleaseAccumulator,
	addIssue func(
		string,
		string,
		int,
		string,
		string,
	),
) {
	count := len(
		accumulator.release.Tracks,
	)

	switch accumulator.release.ReleaseType {
	case models.ReleaseTypeSingle:
		if count != 1 {
			addIssue(
				"SINGLE_TRACK_COUNT_INVALID",
				"a single must contain exactly one track",
				accumulator.firstRow,
				accumulator.release.ReleaseKey,
				"release_type",
			)
		}

	case models.ReleaseTypeEP:
		if count < 2 {
			addIssue(
				"EP_TRACK_COUNT_TOO_LOW",
				"an EP must contain at least two tracks",
				accumulator.firstRow,
				accumulator.release.ReleaseKey,
				"release_type",
			)
		}

		if count > 6 {
			addIssue(
				"EP_TRACK_COUNT_TOO_HIGH",
				"an EP must not contain more than six tracks under the current catalog policy",
				accumulator.firstRow,
				accumulator.release.ReleaseKey,
				"release_type",
			)
		}

	case models.ReleaseTypeAlbum:
		if count < 2 {
			addIssue(
				"ALBUM_TRACK_COUNT_TOO_LOW",
				"an album must contain at least two tracks",
				accumulator.firstRow,
				accumulator.release.ReleaseKey,
				"release_type",
			)
		}
	}
}
