package services

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"
)

const catalogPackageContentType = "application/zip"

// CatalogPackageReader is the minimum capability required by the staging
// pipeline.
//
// Reader is required for streaming SHA-256 and private-object upload.
// ReaderAt is required by archive/zip during package preflight.
// Seeker allows the same temporary file to be rewound between operations.
//
// *os.File satisfies this interface in production and *bytes.Reader satisfies
// it in tests, so large catalog packages never need to be loaded into memory.
type CatalogPackageReader interface {
	io.Reader
	io.ReaderAt
	io.Seeker
}

// StageCatalogPackageInput describes a package already spooled to temporary
// seekable storage by the HTTP layer.
//
// Reader must contain the exact compressed ZIP bytes. The caller retains
// ownership of Reader and closes/removes the underlying temporary file.
type StageCatalogPackageInput struct {
	ImportID int64

	Reader CatalogPackageReader

	SizeBytes int64
}

// StageCatalogPackageResult contains both the pure preflight result and the
// durable import/report produced from it.
type StageCatalogPackageResult struct {
	Import AdminCatalogImportResult

	Preflight CatalogPackagePreflight
}

// StageCatalogPackage validates, privately stages, and durably records a
// catalog package.
//
// Invalid packages are persisted as FAILED reports and are never uploaded.
//
// Valid packages are:
//  1. SHA-256 hashed from their exact compressed bytes.
//  2. uploaded under a server-generated content-addressed private key.
//  3. persisted as READY with matching storage metadata.
//
// If persistence fails after upload, the uploaded object is deleted as a
// compensating action.
func (
	s *AdminCatalogService,
) StageCatalogPackage(
	ctx context.Context,
	actorUserID int,
	input StageCatalogPackageInput,
	storage PrivateObjectStorage,
) (
	StageCatalogPackageResult,
	error,
) {
	if actorUserID <= 0 {
		return StageCatalogPackageResult{},
			ErrAdminInsufficientPrivilege
	}

	if input.ImportID <= 0 {
		return StageCatalogPackageResult{},
			ErrAdminCatalogImportIDRequired
	}

	if input.Reader == nil {
		return StageCatalogPackageResult{},
			errors.New(
				"catalog package reader is required",
			)
	}

	if input.SizeBytes <= 0 {
		return StageCatalogPackageResult{},
			errors.New(
				"catalog package size must be positive",
			)
	}

	if storage == nil {
		return StageCatalogPackageResult{},
			ErrPrivateObjectStorageUnavailable
	}

	digest, err :=
		hashCatalogPackage(
			input.Reader,
			input.SizeBytes,
		)
	if err != nil {
		return StageCatalogPackageResult{},
			err
	}

	if err := rewindCatalogPackage(
		input.Reader,
	); err != nil {
		return StageCatalogPackageResult{},
			err
	}

	preflight, err :=
		PreflightCatalogPackage(
			input.Reader,
			input.SizeBytes,
		)
	if err != nil {
		return StageCatalogPackageResult{
				Preflight: preflight,
			},
			err
	}

	// Invalid packages are useful as durable review reports, but the raw ZIP
	// itself is deliberately not retained.
	if !preflight.Valid {
		persisted, persistErr :=
			s.PersistCatalogPackagePreflight(
				ctx,
				actorUserID,
				input.ImportID,
				preflight,
				nil,
			)

		return StageCatalogPackageResult{
				Import: persisted,

				Preflight: preflight,
			},
			persistErr
	}

	objectKey :=
		catalogPackageObjectKey(
			input.ImportID,
			digest,
		)

	if err := rewindCatalogPackage(
		input.Reader,
	); err != nil {
		return StageCatalogPackageResult{
				Preflight: preflight,
			},
			err
	}

	putInput := PrivateObjectPutInput{
		ObjectKey: objectKey,

		ContentType: catalogPackageContentType,

		SizeBytes: input.SizeBytes,

		Body: input.Reader,
	}

	if err := validatePrivateObjectPutInput(
		putInput,
	); err != nil {
		return StageCatalogPackageResult{
				Preflight: preflight,
			},
			err
	}

	stored, err :=
		storage.PutPrivateObject(
			ctx,
			putInput,
		)
	if err != nil {
		return StageCatalogPackageResult{
				Preflight: preflight,
			},
			fmt.Errorf(
				"stage catalog package: %w",
				err,
			)
	}

	if err := validatePrivateObject(
		stored,
		objectKey,
		input.SizeBytes,
	); err != nil {
		cleanupErr :=
			storage.DeletePrivateObject(
				context.WithoutCancel(ctx),
				objectKey,
			)

		if cleanupErr != nil {
			return StageCatalogPackageResult{
					Preflight: preflight,
				},
				errors.Join(
					err,
					fmt.Errorf(
						"cleanup invalid staged catalog package: %w",
						cleanupErr,
					),
				)
		}

		return StageCatalogPackageResult{
				Preflight: preflight,
			},
			err
	}

	staging := &CatalogPackageStaging{
		ObjectKey: stored.ObjectKey,

		SHA256: digest,

		SizeBytes: stored.SizeBytes,

		StagedAt: time.Now().UTC(),
	}

	persisted, err :=
		s.PersistCatalogPackagePreflight(
			ctx,
			actorUserID,
			input.ImportID,
			preflight,
			staging,
		)
	if err != nil {
		cleanupErr :=
			storage.DeletePrivateObject(
				context.WithoutCancel(ctx),
				stored.ObjectKey,
			)

		if cleanupErr != nil {
			return StageCatalogPackageResult{
					Preflight: preflight,
				},
				errors.Join(
					err,
					fmt.Errorf(
						"cleanup staged catalog package: %w",
						cleanupErr,
					),
				)
		}

		return StageCatalogPackageResult{
				Preflight: preflight,
			},
			err
	}

	return StageCatalogPackageResult{
			Import: persisted,

			Preflight: preflight,
		},
		nil
}

func hashCatalogPackage(
	reader io.ReadSeeker,
	expectedSizeBytes int64,
) (string, error) {
	if expectedSizeBytes <= 0 {
		return "",
			errors.New(
				"catalog package size must be positive",
			)
	}

	if err := rewindCatalogPackage(
		reader,
	); err != nil {
		return "", err
	}

	hasher := sha256.New()

	copied, err :=
		io.Copy(
			hasher,
			io.LimitReader(
				reader,
				expectedSizeBytes+1,
			),
		)
	if err != nil {
		return "",
			fmt.Errorf(
				"hash catalog package: %w",
				err,
			)
	}

	if copied != expectedSizeBytes {
		return "",
			fmt.Errorf(
				"catalog package size mismatch: expected %d bytes, read %d",
				expectedSizeBytes,
				copied,
			)
	}

	return hex.EncodeToString(
			hasher.Sum(nil),
		),
		nil
}

func rewindCatalogPackage(
	reader io.Seeker,
) error {
	if reader == nil {
		return errors.New(
			"catalog package reader is required",
		)
	}

	position, err :=
		reader.Seek(
			0,
			io.SeekStart,
		)
	if err != nil {
		return fmt.Errorf(
			"rewind catalog package: %w",
			err,
		)
	}

	if position != 0 {
		return fmt.Errorf(
			"rewind catalog package returned unexpected position %d",
			position,
		)
	}

	return nil
}

func catalogPackageObjectKey(
	importID int64,
	sha256Digest string,
) string {
	return fmt.Sprintf(
		"catalog-imports/%d/%s.zip",
		importID,
		strings.TrimSpace(
			sha256Digest,
		),
	)
}
