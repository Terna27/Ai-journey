package services

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"

	"music-api/internal/models"
)

var (
	ErrAdminCatalogImportPackageMetadataInvalid = errors.New(
		"catalog import package metadata is invalid",
	)

	ErrAdminCatalogImportPackageIntegrity = errors.New(
		"catalog import package integrity verification failed",
	)
)

// OpenVerifiedCatalogImportPackageInput identifies the durable READY import
// whose private package must be reopened before execution.
type OpenVerifiedCatalogImportPackageInput struct {
	Import models.CatalogImport
}

// VerifiedCatalogImportPackage owns the private temporary file containing the
// exact verified ZIP bytes.
//
// Callers must Close it when execution is finished. Close removes the
// temporary file as well as closing the descriptor.
type VerifiedCatalogImportPackage struct {
	File *os.File

	SizeBytes int64

	SHA256 string

	Preflight CatalogPackagePreflight

	tempPath string
}

// Close releases and removes the private temporary package.
func (
	p *VerifiedCatalogImportPackage,
) Close() error {
	if p == nil {
		return nil
	}

	var closeErr error

	if p.File != nil {
		closeErr = p.File.Close()
		p.File = nil
	}

	var removeErr error

	if strings.TrimSpace(p.tempPath) != "" {
		removeErr = os.Remove(
			p.tempPath,
		)

		if errors.Is(
			removeErr,
			os.ErrNotExist,
		) {
			removeErr = nil
		}

		p.tempPath = ""
	}

	return errors.Join(
		closeErr,
		removeErr,
	)
}

// OpenVerifiedCatalogImportPackage reopens the private staged ZIP and proves
// that the bytes still match the immutable metadata recorded at staging.
//
// No catalog mutation should begin before this function succeeds.
func OpenVerifiedCatalogImportPackage(
	ctx context.Context,
	input OpenVerifiedCatalogImportPackageInput,
	storage PrivateObjectStorage,
) (
	*VerifiedCatalogImportPackage,
	error,
) {
	if storage == nil {
		return nil,
			ErrPrivateObjectStorageUnavailable
	}

	importRecord := input.Import

	if importRecord.ID <= 0 {
		return nil,
			ErrAdminCatalogImportIDRequired
	}

	if importRecord.Status !=
		models.CatalogImportStatusReady {
		return nil,
			fmt.Errorf(
				"%w: expected READY import, got %s",
				ErrAdminCatalogImportPackageMetadataInvalid,
				importRecord.Status,
			)
	}

	if importRecord.PackageObjectKey == nil ||
		strings.TrimSpace(
			*importRecord.PackageObjectKey,
		) == "" ||
		importRecord.PackageSHA256 == nil ||
		strings.TrimSpace(
			*importRecord.PackageSHA256,
		) == "" ||
		importRecord.PackageSizeBytes == nil ||
		*importRecord.PackageSizeBytes <= 0 {

		return nil,
			ErrAdminCatalogImportPackageMetadataInvalid
	}

	objectKey := strings.TrimSpace(
		*importRecord.PackageObjectKey,
	)

	expectedSHA256 := strings.TrimSpace(
		*importRecord.PackageSHA256,
	)

	expectedSize :=
		*importRecord.PackageSizeBytes

	if len(expectedSHA256) != 64 {
		return nil,
			ErrAdminCatalogImportPackageMetadataInvalid
	}

	reader, err :=
		storage.OpenPrivateObject(
			ctx,
			objectKey,
		)
	if err != nil {
		return nil,
			fmt.Errorf(
				"open staged catalog package: %w",
				err,
			)
	}

	if reader.Body == nil {
		return nil,
			fmt.Errorf(
				"%w: private storage returned nil object body",
				ErrAdminCatalogImportPackageIntegrity,
			)
	}

	defer reader.Body.Close()

	if strings.TrimSpace(
		reader.ObjectKey,
	) != objectKey {
		return nil,
			fmt.Errorf(
				"%w: object key mismatch",
				ErrAdminCatalogImportPackageIntegrity,
			)
	}

	if reader.SizeBytes != expectedSize {
		return nil,
			fmt.Errorf(
				"%w: object size mismatch: expected %d bytes, storage reports %d",
				ErrAdminCatalogImportPackageIntegrity,
				expectedSize,
				reader.SizeBytes,
			)
	}

	tempFile, err :=
		os.CreateTemp(
			"",
			"music-catalog-execution-*.zip",
		)
	if err != nil {
		return nil,
			fmt.Errorf(
				"create catalog execution temporary file: %w",
				err,
			)
	}

	tempPath := tempFile.Name()

	cleanup := func() {
		_ = tempFile.Close()
		_ = os.Remove(tempPath)
	}

	if err := tempFile.Chmod(
		0600,
	); err != nil {
		cleanup()

		return nil,
			fmt.Errorf(
				"secure catalog execution temporary file: %w",
				err,
			)
	}

	copied, err :=
		io.Copy(
			tempFile,
			io.LimitReader(
				reader.Body,
				expectedSize+1,
			),
		)
	if err != nil {
		cleanup()

		return nil,
			fmt.Errorf(
				"copy staged catalog package: %w",
				err,
			)
	}

	if copied != expectedSize {
		cleanup()

		return nil,
			fmt.Errorf(
				"%w: expected %d package bytes, read %d",
				ErrAdminCatalogImportPackageIntegrity,
				expectedSize,
				copied,
			)
	}

	if err := tempFile.Sync(); err != nil {
		cleanup()

		return nil,
			fmt.Errorf(
				"sync catalog execution temporary file: %w",
				err,
			)
	}

	actualSHA256, err :=
		hashCatalogPackage(
			tempFile,
			expectedSize,
		)
	if err != nil {
		cleanup()

		return nil, err
	}

	if actualSHA256 != expectedSHA256 {
		cleanup()

		return nil,
			fmt.Errorf(
				"%w: SHA-256 mismatch",
				ErrAdminCatalogImportPackageIntegrity,
			)
	}

	if err := rewindCatalogPackage(
		tempFile,
	); err != nil {
		cleanup()

		return nil, err
	}

	preflight, err :=
		PreflightCatalogPackage(
			tempFile,
			expectedSize,
		)
	if err != nil {
		cleanup()

		return nil,
			fmt.Errorf(
				"re-run catalog package preflight: %w",
				err,
			)
	}

	if !preflight.Valid {
		cleanup()

		return nil,
			fmt.Errorf(
				"%w: staged package no longer passes preflight",
				ErrAdminCatalogImportPackageIntegrity,
			)
	}

	if err := rewindCatalogPackage(
		tempFile,
	); err != nil {
		cleanup()

		return nil, err
	}

	return &VerifiedCatalogImportPackage{
			File: tempFile,

			SizeBytes: expectedSize,

			SHA256: actualSHA256,

			Preflight: preflight,

			tempPath: tempPath,
		},
		nil
}
