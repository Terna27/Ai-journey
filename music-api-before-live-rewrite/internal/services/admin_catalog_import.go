package services

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"music-api/internal/models"
	"music-api/internal/repository"
)

var (
	ErrAdminCatalogImportIDRequired = errors.New(
		"catalog import id is required",
	)

	ErrAdminCatalogImportFilenameRequired = errors.New(
		"catalog package filename is required",
	)

	ErrAdminCatalogImportNotFound = errors.New(
		"catalog import not found",
	)

	ErrAdminCatalogPackageStagingRequired = errors.New(
		"valid catalog package requires durable private staging metadata",
	)
)

// AdminCreateCatalogImportInput creates the durable envelope before package
// preflight begins.
type AdminCreateCatalogImportInput struct {
	ArtistID int

	OriginalFilename string
}

// AdminCatalogImportResult is the durable import together with its persisted
// release-level preview/report.
type AdminCatalogImportResult struct {
	Import models.CatalogImport `json:"import"`

	Items []models.CatalogImportItem `json:"items"`
}

// CatalogPackageStaging identifies the exact private ZIP that passed
// preflight. ObjectKey is deliberately an internal storage identifier,
// never a public URL.
type CatalogPackageStaging struct {
	ObjectKey string

	SHA256 string

	SizeBytes int64

	StagedAt time.Time
}

// CreateCatalogImport creates the durable bulk-import envelope.
//
// SUPER_ADMIN authorization is enforced by the HTTP route. The canonical
// artist still has to exist; the repository verifies that condition inside
// the same transaction that creates and audits the import.
func (
	s *AdminCatalogService,
) CreateCatalogImport(
	ctx context.Context,
	actorUserID int,
	input AdminCreateCatalogImportInput,
) (models.CatalogImport, error) {
	if actorUserID <= 0 {
		return models.CatalogImport{},
			ErrAdminInsufficientPrivilege
	}

	if input.ArtistID <= 0 {
		return models.CatalogImport{},
			ErrAdminCatalogArtistRequired
	}

	input.OriginalFilename =
		strings.TrimSpace(
			input.OriginalFilename,
		)

	if input.OriginalFilename == "" {
		return models.CatalogImport{},
			ErrAdminCatalogImportFilenameRequired
	}

	result, err := s.repo.CreateCatalogImport(
		ctx,
		repository.CreateCatalogImportInput{
			ArtistID: input.ArtistID,

			CreatedByUserID: actorUserID,

			OriginalFilename: input.OriginalFilename,
		},
	)
	if errors.Is(
		err,
		repository.ErrCatalogImportArtistNotFound,
	) {
		return models.CatalogImport{},
			ErrAdminCatalogArtistNotFound
	}

	if err != nil {
		return models.CatalogImport{}, err
	}

	return result, nil
}

// PersistCatalogPackagePreflight converts the pure ZIP/manifest preflight
// result into a durable admin review report.
//
// This operation does NOT create releases, tracks, or Cloudinary assets.
// READY means only that the delivery passed preflight and can later enter
// the explicit execution stage.
func (
	s *AdminCatalogService,
) PersistCatalogPackagePreflight(
	ctx context.Context,
	actorUserID int,
	importID int64,
	preflight CatalogPackagePreflight,
	staging *CatalogPackageStaging,
) (AdminCatalogImportResult, error) {
	if actorUserID <= 0 {
		return AdminCatalogImportResult{},
			ErrAdminInsufficientPrivilege
	}

	if importID <= 0 {
		return AdminCatalogImportResult{},
			ErrAdminCatalogImportIDRequired
	}

	if preflight.Valid &&
		!validCatalogPackageStaging(staging) {
		return AdminCatalogImportResult{},
			ErrAdminCatalogPackageStagingRequired
	}

	existing, err :=
		s.repo.GetCatalogImport(
			ctx,
			importID,
		)

	if errors.Is(
		err,
		repository.ErrCatalogImportNotFound,
	) {
		return AdminCatalogImportResult{},
			ErrAdminCatalogImportNotFound
	}

	if err != nil {
		return AdminCatalogImportResult{}, err
	}

	// Once execution has begun, preflight must never rewrite the durable
	// preview underneath an ingestion operation.
	switch existing.Status {
	case models.CatalogImportStatusImporting,
		models.CatalogImportStatusCompleted:
		return AdminCatalogImportResult{},
			fmt.Errorf(
				"catalog import in %s state cannot be preflighted",
				existing.Status,
			)
	}

	releaseIssues :=
		catalogPreflightReleaseIssues(
			preflight,
		)

	items := make(
		[]repository.SaveCatalogImportItemInput,
		0,
		len(preflight.Manifest.Manifest.Releases),
	)

	failedItems := 0

	for _, release := range preflight.Manifest.Manifest.Releases {
		issues :=
			releaseIssues[release.ReleaseKey]

		// Keep the persisted JSON contract stable. A missing issue list
		// represents an empty array, never JSON null.
		if issues == nil {
			issues = []catalogPersistedIssue{}
		}

		status :=
			models.CatalogImportItemStatusValid

		var errorMessage *string

		if len(issues) > 0 {
			status =
				models.CatalogImportItemStatusInvalid

			failedItems++

			summary :=
				catalogImportIssueSummary(
					issues,
				)

			if summary != "" {
				errorMessage = &summary
			}
		}

		encodedIssues, err :=
			json.Marshal(issues)
		if err != nil {
			return AdminCatalogImportResult{},
				fmt.Errorf(
					"encode validation issues for release %q: %w",
					release.ReleaseKey,
					err,
				)
		}

		items = append(
			items,
			repository.SaveCatalogImportItemInput{
				ManifestReleaseKey: release.ReleaseKey,

				ReleaseTitle: release.Title,

				ReleaseType: release.ReleaseType,

				Status: status,

				ExpectedTrackCount: len(
					release.Tracks,
				),

				ValidationIssues: encodedIssues,

				ErrorMessage: errorMessage,
			},
		)
	}

	targetStatus :=
		models.CatalogImportStatusReady

	if !preflight.Valid {
		targetStatus =
			models.CatalogImportStatusFailed
	}

	globalIssues :=
		catalogPreflightGlobalIssues(
			preflight,
		)

	var errorSummary *string

	if !preflight.Valid {
		summary :=
			catalogImportBuildErrorSummary(
				globalIssues,
				failedItems,
			)

		errorSummary = &summary
	}

	var packageObjectKey *string
	var packageSHA256 *string
	var packageSizeBytes *int64
	var packageStagedAt *time.Time

	if targetStatus == models.CatalogImportStatusReady {
		objectKey := strings.TrimSpace(
			staging.ObjectKey,
		)

		sha256 := strings.TrimSpace(
			staging.SHA256,
		)

		sizeBytes := staging.SizeBytes
		stagedAt := staging.StagedAt

		packageObjectKey = &objectKey
		packageSHA256 = &sha256
		packageSizeBytes = &sizeBytes
		packageStagedAt = &stagedAt
	}

	updated, err :=
		s.repo.SaveCatalogImportPreflight(
			ctx,
			repository.SaveCatalogImportPreflightInput{
				ImportID: importID,

				ActorUserID: actorUserID,

				Status: targetStatus,

				ManifestFilename: CatalogPackageManifestFilename,

				PackageObjectKey: packageObjectKey,

				PackageSHA256: packageSHA256,

				PackageSizeBytes: packageSizeBytes,

				PackageStagedAt: packageStagedAt,

				TotalReleases: preflight.Manifest.TotalReleases,

				TotalTracks: preflight.Manifest.TotalTracks,

				FailedItems: failedItems,

				ErrorSummary: errorSummary,

				Items: items,
			},
		)

	if errors.Is(
		err,
		repository.ErrCatalogImportNotFound,
	) {
		return AdminCatalogImportResult{},
			ErrAdminCatalogImportNotFound
	}

	if err != nil {
		return AdminCatalogImportResult{}, err
	}

	persistedItems, err :=
		s.repo.ListCatalogImportItems(
			ctx,
			importID,
		)
	if err != nil {
		return AdminCatalogImportResult{}, err
	}

	return AdminCatalogImportResult{
		Import: updated,

		Items: persistedItems,
	}, nil
}

func validCatalogPackageStaging(
	staging *CatalogPackageStaging,
) bool {
	if staging == nil {
		return false
	}

	if strings.TrimSpace(staging.ObjectKey) == "" {
		return false
	}

	sha256 := strings.TrimSpace(
		staging.SHA256,
	)

	if len(sha256) != 64 {
		return false
	}

	for _, char := range sha256 {
		switch {
		case char >= '0' && char <= '9':
		case char >= 'a' && char <= 'f':
		default:
			return false
		}
	}

	if staging.SizeBytes <= 0 {
		return false
	}

	if staging.StagedAt.IsZero() {
		return false
	}

	return true
}

// catalogPersistedIssue is the common JSON representation stored on an
// import item. It can represent either a manifest issue or a package issue.
type catalogPersistedIssue struct {
	Source string `json:"source"`

	Code string `json:"code"`

	Message string `json:"message"`

	Row *int `json:"row,omitempty"`

	Field string `json:"field,omitempty"`

	Path string `json:"path,omitempty"`

	ReleaseKey string `json:"release_key,omitempty"`

	TrackNumber *int `json:"track_number,omitempty"`
}

func catalogPreflightReleaseIssues(
	preflight CatalogPackagePreflight,
) map[string][]catalogPersistedIssue {
	result :=
		make(
			map[string][]catalogPersistedIssue,
		)

	for _, issue := range preflight.Manifest.Issues {
		if strings.TrimSpace(
			issue.ReleaseKey,
		) == "" {
			continue
		}

		result[issue.ReleaseKey] =
			append(
				result[issue.ReleaseKey],
				catalogPersistedIssue{
					Source: "MANIFEST",

					Code: issue.Code,

					Message: issue.Message,

					Row: issue.Row,

					Field: issue.Field,

					ReleaseKey: issue.ReleaseKey,
				},
			)
	}

	for _, issue := range preflight.Issues {
		if strings.TrimSpace(
			issue.ReleaseKey,
		) == "" {
			continue
		}

		result[issue.ReleaseKey] =
			append(
				result[issue.ReleaseKey],
				catalogPersistedIssue{
					Source: "PACKAGE",

					Code: issue.Code,

					Message: issue.Message,

					Path: issue.Path,

					ReleaseKey: issue.ReleaseKey,

					TrackNumber: issue.TrackNumber,
				},
			)
	}

	return result
}

func catalogPreflightGlobalIssues(
	preflight CatalogPackagePreflight,
) []catalogPersistedIssue {
	result :=
		[]catalogPersistedIssue{}

	for _, issue := range preflight.Manifest.Issues {
		if strings.TrimSpace(
			issue.ReleaseKey,
		) != "" {
			continue
		}

		result = append(
			result,
			catalogPersistedIssue{
				Source: "MANIFEST",

				Code: issue.Code,

				Message: issue.Message,

				Row: issue.Row,

				Field: issue.Field,
			},
		)
	}

	for _, issue := range preflight.Issues {
		if strings.TrimSpace(
			issue.ReleaseKey,
		) != "" {
			continue
		}

		result = append(
			result,
			catalogPersistedIssue{
				Source: "PACKAGE",

				Code: issue.Code,

				Message: issue.Message,

				Path: issue.Path,

				TrackNumber: issue.TrackNumber,
			},
		)
	}

	return result
}

func catalogImportIssueSummary(
	issues []catalogPersistedIssue,
) string {
	if len(issues) == 0 {
		return ""
	}

	if len(issues) == 1 {
		return issues[0].Message
	}

	return fmt.Sprintf(
		"%d validation issues require attention",
		len(issues),
	)
}

func catalogImportBuildErrorSummary(
	globalIssues []catalogPersistedIssue,
	failedItems int,
) string {
	switch {
	case len(globalIssues) > 0 &&
		failedItems > 0:
		return fmt.Sprintf(
			"%d package-level issue(s) and %d release(s) require attention",
			len(globalIssues),
			failedItems,
		)

	case len(globalIssues) > 0:
		return fmt.Sprintf(
			"%d package-level issue(s) require attention",
			len(globalIssues),
		)

	case failedItems > 0:
		return fmt.Sprintf(
			"%d release(s) require attention",
			failedItems,
		)

	default:
		return "catalog package failed preflight"
	}
}
