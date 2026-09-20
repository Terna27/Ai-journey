package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
)

var (
	ErrCatalogImportNotFound = errors.New(
		"catalog import not found",
	)

	ErrCatalogImportArtistNotFound = errors.New(
		"catalog import artist not found",
	)

	ErrCatalogImportStateConflict = errors.New(
		"catalog import state does not allow this operation",
	)

	ErrCatalogImportItemNotFound = errors.New(
		"catalog import item not found",
	)

	ErrCatalogImportItemStateConflict = errors.New(
		"catalog import item state does not allow this operation",
	)
)

type CreateCatalogImportInput struct {
	ArtistID int

	CreatedByUserID int

	OriginalFilename string
}

type SaveCatalogImportPreflightInput struct {
	ImportID int64

	ActorUserID int

	Status models.CatalogImportStatus

	ManifestFilename string

	// Package staging metadata is required for READY imports.
	// FAILED preflights do not retain package storage metadata.
	PackageObjectKey *string

	PackageSHA256 *string

	PackageSizeBytes *int64

	PackageStagedAt *time.Time

	TotalReleases int

	TotalTracks int

	FailedItems int

	ErrorSummary *string

	Items []SaveCatalogImportItemInput
}

type BeginCatalogImportExecutionInput struct {
	ImportID int64

	ActorUserID int
}

type BeginCatalogImportItemInput struct {
	ImportID int64

	ItemID int64
}

type CompleteCatalogImportItemInput struct {
	ImportID int64

	ItemID int64

	ReleaseID int

	ImportedTrackCount int
}

type FailCatalogImportItemInput struct {
	ImportID int64

	ItemID int64

	ErrorMessage string
}

type FinishCatalogImportExecutionInput struct {
	ImportID int64

	ActorUserID int

	ErrorSummary *string
}

type SaveCatalogImportItemInput struct {
	ManifestReleaseKey string

	ReleaseTitle string

	ReleaseType models.ReleaseType

	ManifestRow *int

	Status models.CatalogImportItemStatus

	ExpectedTrackCount int

	ValidationIssues []byte

	ErrorMessage *string
}

// CreateCatalogImport creates the durable import envelope.
//
// The import begins in CREATED state. The audit record is inserted in the
// same transaction, so an import that cannot be audited does not exist.
func (
	r *AdminCatalogRepository,
) CreateCatalogImport(
	ctx context.Context,
	input CreateCatalogImportInput,
) (models.CatalogImport, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.CatalogImport{}, err
	}
	defer tx.Rollback(ctx)

	var artistExists bool

	err = tx.QueryRow(
		ctx,
		`
			SELECT EXISTS (
				SELECT 1
				FROM artists
				WHERE id = $1
			)
		`,
		input.ArtistID,
	).Scan(&artistExists)
	if err != nil {
		return models.CatalogImport{}, err
	}

	if !artistExists {
		return models.CatalogImport{},
			ErrCatalogImportArtistNotFound
	}

	var result models.CatalogImport

	err = tx.QueryRow(
		ctx,
		`
			INSERT INTO catalog_imports (
				artist_id,
				created_by_user_id,
				status,
				original_filename
			)
			VALUES (
				$1,
				$2,
				$3,
				$4
			)
			RETURNING
				id,
				artist_id,
				created_by_user_id,
				status,
				original_filename,
				manifest_filename,
				package_object_key,
				package_sha256,
				package_size_bytes,
				package_staged_at,
				total_releases,
				total_tracks,
				imported_releases,
				imported_tracks,
				failed_items,
				error_summary,
				created_at,
				updated_at
		`,
		input.ArtistID,
		input.CreatedByUserID,
		models.CatalogImportStatusCreated,
		input.OriginalFilename,
	).Scan(
		&result.ID,
		&result.ArtistID,
		&result.CreatedByUserID,
		&result.Status,
		&result.OriginalFilename,
		&result.ManifestFilename,
		&result.PackageObjectKey,
		&result.PackageSHA256,
		&result.PackageSizeBytes,
		&result.PackageStagedAt,
		&result.TotalReleases,
		&result.TotalTracks,
		&result.ImportedReleases,
		&result.ImportedTracks,
		&result.FailedItems,
		&result.ErrorSummary,
		&result.CreatedAt,
		&result.UpdatedAt,
	)
	if err != nil {
		return models.CatalogImport{}, err
	}

	err = insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: input.CreatedByUserID,

			Action: AuditActionCatalogImportCreate,

			TargetType: AuditTargetCatalogImport,

			TargetID: strconv.FormatInt(
				result.ID,
				10,
			),

			Metadata: map[string]string{
				"artist_id": strconv.Itoa(
					input.ArtistID,
				),

				"original_filename": input.OriginalFilename,

				"status": string(
					models.CatalogImportStatusCreated,
				),
			},
		},
	)
	if err != nil {
		return models.CatalogImport{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.CatalogImport{}, err
	}

	return result, nil
}

// GetCatalogImport returns one durable bulk-import envelope.
func (
	r *AdminCatalogRepository,
) GetCatalogImport(
	ctx context.Context,
	importID int64,
) (models.CatalogImport, error) {
	var result models.CatalogImport

	err := r.db.QueryRow(
		ctx,
		`
			SELECT
				id,
				artist_id,
				created_by_user_id,
				status,
				original_filename,
				manifest_filename,
				package_object_key,
				package_sha256,
				package_size_bytes,
				package_staged_at,
				total_releases,
				total_tracks,
				imported_releases,
				imported_tracks,
				failed_items,
				error_summary,
				created_at,
				updated_at
			FROM catalog_imports
			WHERE id = $1
		`,
		importID,
	).Scan(
		&result.ID,
		&result.ArtistID,
		&result.CreatedByUserID,
		&result.Status,
		&result.OriginalFilename,
		&result.ManifestFilename,
		&result.PackageObjectKey,
		&result.PackageSHA256,
		&result.PackageSizeBytes,
		&result.PackageStagedAt,
		&result.TotalReleases,
		&result.TotalTracks,
		&result.ImportedReleases,
		&result.ImportedTracks,
		&result.FailedItems,
		&result.ErrorSummary,
		&result.CreatedAt,
		&result.UpdatedAt,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return models.CatalogImport{},
			ErrCatalogImportNotFound
	}

	if err != nil {
		return models.CatalogImport{}, err
	}

	return result, nil
}

// SaveCatalogImportPreflight atomically replaces the persisted preflight
// result for an import.
//
// It locks the import row, prevents preflight from mutating imports that
// have already entered ingestion, replaces the release-item preview, updates
// aggregate counters/state, and writes the audit entry in the same
// transaction.
func (
	r *AdminCatalogRepository,
) SaveCatalogImportPreflight(
	ctx context.Context,
	input SaveCatalogImportPreflightInput,
) (models.CatalogImport, error) {
	if input.Status != models.CatalogImportStatusReady &&
		input.Status != models.CatalogImportStatusFailed {
		return models.CatalogImport{},
			fmt.Errorf(
				"invalid catalog preflight target status %q",
				input.Status,
			)
	}

	if input.Status == models.CatalogImportStatusReady {
		if input.PackageObjectKey == nil ||
			strings.TrimSpace(*input.PackageObjectKey) == "" ||
			input.PackageSHA256 == nil ||
			!validCatalogPackageSHA256(*input.PackageSHA256) ||
			input.PackageSizeBytes == nil ||
			*input.PackageSizeBytes <= 0 ||
			input.PackageStagedAt == nil {
			return models.CatalogImport{},
				errors.New(
					"READY catalog import requires complete package staging metadata",
				)
		}
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.CatalogImport{}, err
	}
	defer tx.Rollback(ctx)

	var currentStatus models.CatalogImportStatus

	err = tx.QueryRow(
		ctx,
		`
			SELECT status
			FROM catalog_imports
			WHERE id = $1
			FOR UPDATE
		`,
		input.ImportID,
	).Scan(&currentStatus)

	if errors.Is(err, pgx.ErrNoRows) {
		return models.CatalogImport{},
			ErrCatalogImportNotFound
	}

	if err != nil {
		return models.CatalogImport{}, err
	}

	switch currentStatus {
	case models.CatalogImportStatusImporting,
		models.CatalogImportStatusCompleted:
		return models.CatalogImport{},
			fmt.Errorf(
				"catalog import in %s state cannot be preflighted",
				currentStatus,
			)
	}

	_, err = tx.Exec(
		ctx,
		`
			DELETE FROM catalog_import_items
			WHERE import_id = $1
		`,
		input.ImportID,
	)
	if err != nil {
		return models.CatalogImport{}, err
	}

	for _, item := range input.Items {
		issues := item.ValidationIssues

		if len(issues) == 0 {
			issues = []byte("[]")
		}

		if !json.Valid(issues) {
			return models.CatalogImport{},
				fmt.Errorf(
					"invalid validation issue JSON for release key %q",
					item.ManifestReleaseKey,
				)
		}

		_, err = tx.Exec(
			ctx,
			`
				INSERT INTO catalog_import_items (
					import_id,
					manifest_release_key,
					release_title,
					release_type,
					manifest_row,
					status,
					expected_track_count,
					validation_issues,
					error_message
				)
				VALUES (
					$1,
					$2,
					$3,
					$4,
					$5,
					$6,
					$7,
					$8::jsonb,
					$9
				)
			`,
			input.ImportID,
			item.ManifestReleaseKey,
			item.ReleaseTitle,
			item.ReleaseType,
			item.ManifestRow,
			item.Status,
			item.ExpectedTrackCount,
			issues,
			item.ErrorMessage,
		)
		if err != nil {
			return models.CatalogImport{}, err
		}
	}

	var result models.CatalogImport

	err = tx.QueryRow(
		ctx,
		`
			UPDATE catalog_imports
			SET
				status = $2,
				manifest_filename = $3,
				package_object_key = CASE
					WHEN $2 = 'READY' THEN $4
					ELSE NULL
				END,
				package_sha256 = CASE
					WHEN $2 = 'READY' THEN $5
					ELSE NULL
				END,
				package_size_bytes = CASE
					WHEN $2 = 'READY' THEN $6
					ELSE NULL
				END,
				package_staged_at = CASE
					WHEN $2 = 'READY' THEN $7
					ELSE NULL
				END,
				total_releases = $8,
				total_tracks = $9,
				failed_items = $10,
				error_summary = $11,
				updated_at = NOW()
			WHERE id = $1
			RETURNING
				id,
				artist_id,
				created_by_user_id,
				status,
				original_filename,
				manifest_filename,
				package_object_key,
				package_sha256,
				package_size_bytes,
				package_staged_at,
				total_releases,
				total_tracks,
				imported_releases,
				imported_tracks,
				failed_items,
				error_summary,
				created_at,
				updated_at
		`,
		input.ImportID,
		input.Status,
		input.ManifestFilename,
		input.PackageObjectKey,
		input.PackageSHA256,
		input.PackageSizeBytes,
		input.PackageStagedAt,
		input.TotalReleases,
		input.TotalTracks,
		input.FailedItems,
		input.ErrorSummary,
	).Scan(
		&result.ID,
		&result.ArtistID,
		&result.CreatedByUserID,
		&result.Status,
		&result.OriginalFilename,
		&result.ManifestFilename,
		&result.PackageObjectKey,
		&result.PackageSHA256,
		&result.PackageSizeBytes,
		&result.PackageStagedAt,
		&result.TotalReleases,
		&result.TotalTracks,
		&result.ImportedReleases,
		&result.ImportedTracks,
		&result.FailedItems,
		&result.ErrorSummary,
		&result.CreatedAt,
		&result.UpdatedAt,
	)
	if err != nil {
		return models.CatalogImport{}, err
	}

	err = insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: input.ActorUserID,

			Action: AuditActionCatalogImportPreflight,

			TargetType: AuditTargetCatalogImport,

			TargetID: strconv.FormatInt(
				input.ImportID,
				10,
			),

			Metadata: map[string]string{
				"previous_status": string(
					currentStatus,
				),

				"status": string(
					input.Status,
				),

				"total_releases": strconv.Itoa(
					input.TotalReleases,
				),

				"total_tracks": strconv.Itoa(
					input.TotalTracks,
				),

				"failed_items": strconv.Itoa(
					input.FailedItems,
				),
			},
		},
	)
	if err != nil {
		return models.CatalogImport{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.CatalogImport{}, err
	}

	return result, nil
}

// ListCatalogImportItems returns the persisted release-level preview/report
// for one import in deterministic manifest order.
func (
	r *AdminCatalogRepository,
) ListCatalogImportItems(
	ctx context.Context,
	importID int64,
) ([]models.CatalogImportItem, error) {
	rows, err := r.db.Query(
		ctx,
		`
			SELECT
				id,
				import_id,
				manifest_release_key,
				release_title,
				release_type,
				manifest_row,
				status,
				expected_track_count,
				release_id,
				validation_issues,
				error_message,
				created_at,
				updated_at
			FROM catalog_import_items
			WHERE import_id = $1
			ORDER BY
				manifest_row ASC NULLS LAST,
				id ASC
		`,
		importID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := []models.CatalogImportItem{}

	for rows.Next() {
		var item models.CatalogImportItem

		err := rows.Scan(
			&item.ID,
			&item.ImportID,
			&item.ManifestReleaseKey,
			&item.ReleaseTitle,
			&item.ReleaseType,
			&item.ManifestRow,
			&item.Status,
			&item.ExpectedTrackCount,
			&item.ReleaseID,
			&item.ValidationIssues,
			&item.ErrorMessage,
			&item.CreatedAt,
			&item.UpdatedAt,
		)
		if err != nil {
			return nil, err
		}

		items = append(
			items,
			item,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return items, nil
}

// BeginCatalogImportExecution atomically claims one READY import.
//
// The READY -> IMPORTING transition is the concurrency boundary for bulk
// execution. Once committed, another worker cannot claim the same import.
func (
	r *AdminCatalogRepository,
) BeginCatalogImportExecution(
	ctx context.Context,
	input BeginCatalogImportExecutionInput,
) (models.CatalogImport, error) {
	if input.ImportID <= 0 {
		return models.CatalogImport{},
			ErrCatalogImportNotFound
	}

	if input.ActorUserID <= 0 {
		return models.CatalogImport{},
			ErrCatalogImportStateConflict
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.CatalogImport{}, err
	}
	defer tx.Rollback(ctx)

	var currentStatus models.CatalogImportStatus

	err = tx.QueryRow(
		ctx,
		`
			SELECT status
			FROM catalog_imports
			WHERE id = $1
			FOR UPDATE
		`,
		input.ImportID,
	).Scan(
		&currentStatus,
	)

	if errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return models.CatalogImport{},
			ErrCatalogImportNotFound
	}

	if err != nil {
		return models.CatalogImport{}, err
	}

	if currentStatus !=
		models.CatalogImportStatusReady {
		return models.CatalogImport{},
			fmt.Errorf(
				"%w: expected READY, got %s",
				ErrCatalogImportStateConflict,
				currentStatus,
			)
	}

	var nonValidItems int

	err = tx.QueryRow(
		ctx,
		`
			SELECT COUNT(*)
			FROM catalog_import_items
			WHERE import_id = $1
			  AND status <> 'VALID'
		`,
		input.ImportID,
	).Scan(
		&nonValidItems,
	)
	if err != nil {
		return models.CatalogImport{}, err
	}

	if nonValidItems != 0 {
		return models.CatalogImport{},
			fmt.Errorf(
				"%w: READY import contains %d non-VALID items",
				ErrCatalogImportStateConflict,
				nonValidItems,
			)
	}

	var itemCount int

	err = tx.QueryRow(
		ctx,
		`
			SELECT COUNT(*)
			FROM catalog_import_items
			WHERE import_id = $1
		`,
		input.ImportID,
	).Scan(
		&itemCount,
	)
	if err != nil {
		return models.CatalogImport{}, err
	}

	if itemCount == 0 {
		return models.CatalogImport{},
			fmt.Errorf(
				"%w: READY import has no items",
				ErrCatalogImportStateConflict,
			)
	}

	var result models.CatalogImport

	err = tx.QueryRow(
		ctx,
		`
			UPDATE catalog_imports
			SET
				status = 'IMPORTING',
				imported_releases = 0,
				imported_tracks = 0,
				failed_items = 0,
				error_summary = NULL,
				updated_at = NOW()
			WHERE id = $1
			RETURNING
				id,
				artist_id,
				created_by_user_id,
				status,
				original_filename,
				manifest_filename,
				package_object_key,
				package_sha256,
				package_size_bytes,
				package_staged_at,
				total_releases,
				total_tracks,
				imported_releases,
				imported_tracks,
				failed_items,
				error_summary,
				created_at,
				updated_at
		`,
		input.ImportID,
	).Scan(
		&result.ID,
		&result.ArtistID,
		&result.CreatedByUserID,
		&result.Status,
		&result.OriginalFilename,
		&result.ManifestFilename,
		&result.PackageObjectKey,
		&result.PackageSHA256,
		&result.PackageSizeBytes,
		&result.PackageStagedAt,
		&result.TotalReleases,
		&result.TotalTracks,
		&result.ImportedReleases,
		&result.ImportedTracks,
		&result.FailedItems,
		&result.ErrorSummary,
		&result.CreatedAt,
		&result.UpdatedAt,
	)
	if err != nil {
		return models.CatalogImport{}, err
	}

	err = insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: input.ActorUserID,

			Action: AuditActionCatalogImportExecutionBegin,

			TargetType: AuditTargetCatalogImport,

			TargetID: strconv.FormatInt(
				input.ImportID,
				10,
			),

			Metadata: map[string]string{
				"previous_status": string(currentStatus),

				"status": string(models.CatalogImportStatusImporting),

				"total_releases": strconv.Itoa(result.TotalReleases),

				"total_tracks": strconv.Itoa(result.TotalTracks),
			},
		},
	)
	if err != nil {
		return models.CatalogImport{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.CatalogImport{}, err
	}

	return result, nil
}

// BeginCatalogImportItem claims one VALID release item for processing.
func (
	r *AdminCatalogRepository,
) BeginCatalogImportItem(
	ctx context.Context,
	input BeginCatalogImportItemInput,
) (models.CatalogImportItem, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.CatalogImportItem{}, err
	}
	defer tx.Rollback(ctx)

	var importStatus models.CatalogImportStatus

	err = tx.QueryRow(
		ctx,
		`
			SELECT status
			FROM catalog_imports
			WHERE id = $1
			FOR UPDATE
		`,
		input.ImportID,
	).Scan(
		&importStatus,
	)

	if errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return models.CatalogImportItem{},
			ErrCatalogImportNotFound
	}

	if err != nil {
		return models.CatalogImportItem{}, err
	}

	if importStatus !=
		models.CatalogImportStatusImporting {
		return models.CatalogImportItem{},
			fmt.Errorf(
				"%w: expected IMPORTING, got %s",
				ErrCatalogImportStateConflict,
				importStatus,
			)
	}

	var currentStatus models.CatalogImportItemStatus

	err = tx.QueryRow(
		ctx,
		`
			SELECT status
			FROM catalog_import_items
			WHERE id = $1
			  AND import_id = $2
			FOR UPDATE
		`,
		input.ItemID,
		input.ImportID,
	).Scan(
		&currentStatus,
	)

	if errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return models.CatalogImportItem{},
			ErrCatalogImportItemNotFound
	}

	if err != nil {
		return models.CatalogImportItem{}, err
	}

	if currentStatus !=
		models.CatalogImportItemStatusValid {
		return models.CatalogImportItem{},
			fmt.Errorf(
				"%w: expected VALID, got %s",
				ErrCatalogImportItemStateConflict,
				currentStatus,
			)
	}

	var result models.CatalogImportItem

	err = tx.QueryRow(
		ctx,
		`
			UPDATE catalog_import_items
			SET
				status = 'IMPORTING',
				release_id = NULL,
				error_message = NULL,
				updated_at = NOW()
			WHERE id = $1
			  AND import_id = $2
			RETURNING
				id,
				import_id,
				manifest_release_key,
				release_title,
				release_type,
				manifest_row,
				status,
				expected_track_count,
				release_id,
				validation_issues,
				error_message,
				created_at,
				updated_at
		`,
		input.ItemID,
		input.ImportID,
	).Scan(
		&result.ID,
		&result.ImportID,
		&result.ManifestReleaseKey,
		&result.ReleaseTitle,
		&result.ReleaseType,
		&result.ManifestRow,
		&result.Status,
		&result.ExpectedTrackCount,
		&result.ReleaseID,
		&result.ValidationIssues,
		&result.ErrorMessage,
		&result.CreatedAt,
		&result.UpdatedAt,
	)
	if err != nil {
		return models.CatalogImportItem{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.CatalogImportItem{}, err
	}

	return result, nil
}

// CompleteCatalogImportItem records one successfully created DRAFT release.
//
// Aggregate counters are updated in the same transaction as the item state.
func (
	r *AdminCatalogRepository,
) CompleteCatalogImportItem(
	ctx context.Context,
	input CompleteCatalogImportItemInput,
) (models.CatalogImportItem, error) {
	if input.ReleaseID <= 0 ||
		input.ImportedTrackCount < 0 {
		return models.CatalogImportItem{},
			ErrCatalogImportItemStateConflict
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.CatalogImportItem{}, err
	}
	defer tx.Rollback(ctx)

	var importStatus models.CatalogImportStatus

	err = tx.QueryRow(
		ctx,
		`
			SELECT status
			FROM catalog_imports
			WHERE id = $1
			FOR UPDATE
		`,
		input.ImportID,
	).Scan(
		&importStatus,
	)

	if errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return models.CatalogImportItem{},
			ErrCatalogImportNotFound
	}

	if err != nil {
		return models.CatalogImportItem{}, err
	}

	if importStatus !=
		models.CatalogImportStatusImporting {
		return models.CatalogImportItem{},
			ErrCatalogImportStateConflict
	}

	var currentStatus models.CatalogImportItemStatus
	var expectedTrackCount int

	err = tx.QueryRow(
		ctx,
		`
			SELECT
				status,
				expected_track_count
			FROM catalog_import_items
			WHERE id = $1
			  AND import_id = $2
			FOR UPDATE
		`,
		input.ItemID,
		input.ImportID,
	).Scan(
		&currentStatus,
		&expectedTrackCount,
	)

	if errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return models.CatalogImportItem{},
			ErrCatalogImportItemNotFound
	}

	if err != nil {
		return models.CatalogImportItem{}, err
	}

	if currentStatus !=
		models.CatalogImportItemStatusImporting {
		return models.CatalogImportItem{},
			ErrCatalogImportItemStateConflict
	}

	if input.ImportedTrackCount !=
		expectedTrackCount {
		return models.CatalogImportItem{},
			fmt.Errorf(
				"%w: imported %d tracks, expected %d",
				ErrCatalogImportItemStateConflict,
				input.ImportedTrackCount,
				expectedTrackCount,
			)
	}

	var result models.CatalogImportItem

	err = tx.QueryRow(
		ctx,
		`
			UPDATE catalog_import_items
			SET
				status = 'IMPORTED',
				release_id = $3,
				error_message = NULL,
				updated_at = NOW()
			WHERE id = $1
			  AND import_id = $2
			RETURNING
				id,
				import_id,
				manifest_release_key,
				release_title,
				release_type,
				manifest_row,
				status,
				expected_track_count,
				release_id,
				validation_issues,
				error_message,
				created_at,
				updated_at
		`,
		input.ItemID,
		input.ImportID,
		input.ReleaseID,
	).Scan(
		&result.ID,
		&result.ImportID,
		&result.ManifestReleaseKey,
		&result.ReleaseTitle,
		&result.ReleaseType,
		&result.ManifestRow,
		&result.Status,
		&result.ExpectedTrackCount,
		&result.ReleaseID,
		&result.ValidationIssues,
		&result.ErrorMessage,
		&result.CreatedAt,
		&result.UpdatedAt,
	)
	if err != nil {
		return models.CatalogImportItem{}, err
	}

	commandTag, err := tx.Exec(
		ctx,
		`
			UPDATE catalog_imports
			SET
				imported_releases =
					imported_releases + 1,
				imported_tracks =
					imported_tracks + $2,
				updated_at = NOW()
			WHERE id = $1
			  AND status = 'IMPORTING'
			  AND imported_releases + 1
					<= total_releases
			  AND imported_tracks + $2
					<= total_tracks
		`,
		input.ImportID,
		input.ImportedTrackCount,
	)
	if err != nil {
		return models.CatalogImportItem{}, err
	}

	if commandTag.RowsAffected() != 1 {
		return models.CatalogImportItem{},
			ErrCatalogImportStateConflict
	}

	if err := tx.Commit(ctx); err != nil {
		return models.CatalogImportItem{}, err
	}

	return result, nil
}

// FailCatalogImportItem records one release-level execution failure.
func (
	r *AdminCatalogRepository,
) FailCatalogImportItem(
	ctx context.Context,
	input FailCatalogImportItemInput,
) (models.CatalogImportItem, error) {
	message := strings.TrimSpace(
		input.ErrorMessage,
	)

	if message == "" {
		message = "catalog release import failed"
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.CatalogImportItem{}, err
	}
	defer tx.Rollback(ctx)

	var importStatus models.CatalogImportStatus

	err = tx.QueryRow(
		ctx,
		`
			SELECT status
			FROM catalog_imports
			WHERE id = $1
			FOR UPDATE
		`,
		input.ImportID,
	).Scan(
		&importStatus,
	)

	if errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return models.CatalogImportItem{},
			ErrCatalogImportNotFound
	}

	if err != nil {
		return models.CatalogImportItem{}, err
	}

	if importStatus !=
		models.CatalogImportStatusImporting {
		return models.CatalogImportItem{},
			ErrCatalogImportStateConflict
	}

	var currentStatus models.CatalogImportItemStatus

	err = tx.QueryRow(
		ctx,
		`
			SELECT status
			FROM catalog_import_items
			WHERE id = $1
			  AND import_id = $2
			FOR UPDATE
		`,
		input.ItemID,
		input.ImportID,
	).Scan(
		&currentStatus,
	)

	if errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return models.CatalogImportItem{},
			ErrCatalogImportItemNotFound
	}

	if err != nil {
		return models.CatalogImportItem{}, err
	}

	if currentStatus !=
		models.CatalogImportItemStatusImporting {
		return models.CatalogImportItem{},
			ErrCatalogImportItemStateConflict
	}

	var result models.CatalogImportItem

	err = tx.QueryRow(
		ctx,
		`
			UPDATE catalog_import_items
			SET
				status = 'FAILED',
				release_id = NULL,
				error_message = $3,
				updated_at = NOW()
			WHERE id = $1
			  AND import_id = $2
			RETURNING
				id,
				import_id,
				manifest_release_key,
				release_title,
				release_type,
				manifest_row,
				status,
				expected_track_count,
				release_id,
				validation_issues,
				error_message,
				created_at,
				updated_at
		`,
		input.ItemID,
		input.ImportID,
		message,
	).Scan(
		&result.ID,
		&result.ImportID,
		&result.ManifestReleaseKey,
		&result.ReleaseTitle,
		&result.ReleaseType,
		&result.ManifestRow,
		&result.Status,
		&result.ExpectedTrackCount,
		&result.ReleaseID,
		&result.ValidationIssues,
		&result.ErrorMessage,
		&result.CreatedAt,
		&result.UpdatedAt,
	)
	if err != nil {
		return models.CatalogImportItem{}, err
	}

	commandTag, err := tx.Exec(
		ctx,
		`
			UPDATE catalog_imports
			SET
				failed_items = failed_items + 1,
				updated_at = NOW()
			WHERE id = $1
			  AND status = 'IMPORTING'
			  AND failed_items + 1
					<= total_releases
		`,
		input.ImportID,
	)
	if err != nil {
		return models.CatalogImportItem{}, err
	}

	if commandTag.RowsAffected() != 1 {
		return models.CatalogImportItem{},
			ErrCatalogImportStateConflict
	}

	if err := tx.Commit(ctx); err != nil {
		return models.CatalogImportItem{}, err
	}

	return result, nil
}

// FinishCatalogImportExecution closes an IMPORTING job after every release
// item has reached a terminal state.
//
// Any FAILED item makes the overall delivery FAILED. Otherwise it becomes
// COMPLETED. COMPLETED still means imported as DRAFT, not published.
func (
	r *AdminCatalogRepository,
) FinishCatalogImportExecution(
	ctx context.Context,
	input FinishCatalogImportExecutionInput,
) (models.CatalogImport, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.CatalogImport{}, err
	}
	defer tx.Rollback(ctx)

	var currentStatus models.CatalogImportStatus

	err = tx.QueryRow(
		ctx,
		`
			SELECT status
			FROM catalog_imports
			WHERE id = $1
			FOR UPDATE
		`,
		input.ImportID,
	).Scan(
		&currentStatus,
	)

	if errors.Is(
		err,
		pgx.ErrNoRows,
	) {
		return models.CatalogImport{},
			ErrCatalogImportNotFound
	}

	if err != nil {
		return models.CatalogImport{}, err
	}

	if currentStatus !=
		models.CatalogImportStatusImporting {
		return models.CatalogImport{},
			fmt.Errorf(
				"%w: expected IMPORTING, got %s",
				ErrCatalogImportStateConflict,
				currentStatus,
			)
	}

	var pendingItems int
	var failedItems int
	var importedItems int
	var importedTracks int

	err = tx.QueryRow(
		ctx,
		`
			SELECT
				COUNT(*) FILTER (
					WHERE status NOT IN (
						'IMPORTED',
						'FAILED'
					)
				),
				COUNT(*) FILTER (
					WHERE status = 'FAILED'
				),
				COUNT(*) FILTER (
					WHERE status = 'IMPORTED'
				),
				COALESCE(
					SUM(expected_track_count)
						FILTER (
							WHERE status = 'IMPORTED'
						),
					0
				)
			FROM catalog_import_items
			WHERE import_id = $1
		`,
		input.ImportID,
	).Scan(
		&pendingItems,
		&failedItems,
		&importedItems,
		&importedTracks,
	)
	if err != nil {
		return models.CatalogImport{}, err
	}

	if pendingItems != 0 {
		return models.CatalogImport{},
			fmt.Errorf(
				"%w: %d items are not terminal",
				ErrCatalogImportStateConflict,
				pendingItems,
			)
	}

	finalStatus :=
		models.CatalogImportStatusCompleted

	if failedItems > 0 {
		finalStatus =
			models.CatalogImportStatusFailed
	}

	var errorSummary *string

	if finalStatus ==
		models.CatalogImportStatusFailed {
		if input.ErrorSummary != nil {
			value := strings.TrimSpace(
				*input.ErrorSummary,
			)

			if value != "" {
				errorSummary = &value
			}
		}

		if errorSummary == nil {
			value := fmt.Sprintf(
				"%d release item(s) failed during import",
				failedItems,
			)

			errorSummary = &value
		}
	}

	var result models.CatalogImport

	err = tx.QueryRow(
		ctx,
		`
			UPDATE catalog_imports
			SET
				status = $2,
				imported_releases = $3,
				imported_tracks = $4,
				failed_items = $5,
				error_summary = $6,
				updated_at = NOW()
			WHERE id = $1
			RETURNING
				id,
				artist_id,
				created_by_user_id,
				status,
				original_filename,
				manifest_filename,
				package_object_key,
				package_sha256,
				package_size_bytes,
				package_staged_at,
				total_releases,
				total_tracks,
				imported_releases,
				imported_tracks,
				failed_items,
				error_summary,
				created_at,
				updated_at
		`,
		input.ImportID,
		finalStatus,
		importedItems,
		importedTracks,
		failedItems,
		errorSummary,
	).Scan(
		&result.ID,
		&result.ArtistID,
		&result.CreatedByUserID,
		&result.Status,
		&result.OriginalFilename,
		&result.ManifestFilename,
		&result.PackageObjectKey,
		&result.PackageSHA256,
		&result.PackageSizeBytes,
		&result.PackageStagedAt,
		&result.TotalReleases,
		&result.TotalTracks,
		&result.ImportedReleases,
		&result.ImportedTracks,
		&result.FailedItems,
		&result.ErrorSummary,
		&result.CreatedAt,
		&result.UpdatedAt,
	)
	if err != nil {
		return models.CatalogImport{}, err
	}

	err = insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: input.ActorUserID,

			Action: AuditActionCatalogImportExecutionEnd,

			TargetType: AuditTargetCatalogImport,

			TargetID: strconv.FormatInt(
				input.ImportID,
				10,
			),

			Metadata: map[string]string{
				"previous_status": string(currentStatus),

				"status": string(finalStatus),

				"imported_releases": strconv.Itoa(importedItems),

				"imported_tracks": strconv.Itoa(importedTracks),

				"failed_items": strconv.Itoa(failedItems),
			},
		},
	)
	if err != nil {
		return models.CatalogImport{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.CatalogImport{}, err
	}

	return result, nil
}

func validCatalogPackageSHA256(
	value string,
) bool {
	value = strings.TrimSpace(value)

	if len(value) != 64 {
		return false
	}

	for _, char := range value {
		switch {
		case char >= '0' && char <= '9':
		case char >= 'a' && char <= 'f':
		default:
			return false
		}
	}

	return true
}
