package services

import (
	"bytes"
	"context"
	"errors"
	"io"
	"testing"
	"time"

	"music-api/internal/models"
)

func TestVerifiedCatalogImportArchive(t *testing.T) {
	t.Parallel()

	packageBytes :=
		buildCatalogImportVerificationZIP(t)

	verifiedPackage :=
		openCatalogImportArchiveTestPackage(
			t,
			packageBytes,
		)
	defer func() {
		if err := verifiedPackage.Close(); err != nil {
			t.Errorf(
				"close verified package: %v",
				err,
			)
		}
	}()

	archive, err :=
		OpenVerifiedCatalogImportArchive(
			verifiedPackage,
		)
	if err != nil {
		t.Fatalf(
			"OpenVerifiedCatalogImportArchive() error = %v",
			err,
		)
	}

	t.Run("reuses normalized manifest", func(t *testing.T) {
		manifest := archive.Manifest()

		if len(manifest.Releases) != 1 {
			t.Fatalf(
				"release count = %d, want 1",
				len(manifest.Releases),
			)
		}

		release := manifest.Releases[0]

		if release.ReleaseKey != "release-1" {
			t.Fatalf(
				"ReleaseKey = %q, want %q",
				release.ReleaseKey,
				"release-1",
			)
		}

		if release.ArtworkFilename !=
			"artwork/cover.jpg" {
			t.Fatalf(
				"ArtworkFilename = %q",
				release.ArtworkFilename,
			)
		}

		if len(release.Tracks) != 1 {
			t.Fatalf(
				"track count = %d, want 1",
				len(release.Tracks),
			)
		}

		if release.Tracks[0].AudioFilename !=
			"masters/track.wav" {
			t.Fatalf(
				"AudioFilename = %q",
				release.Tracks[0].AudioFilename,
			)
		}
	})

	t.Run("finds release by exact release key", func(t *testing.T) {
		release, err :=
			archive.Release(
				"release-1",
			)
		if err != nil {
			t.Fatalf(
				"Release() error = %v",
				err,
			)
		}

		if release.Title !=
			"Verification Release" {
			t.Fatalf(
				"Title = %q, want %q",
				release.Title,
				"Verification Release",
			)
		}

		if len(release.Tracks) != 1 {
			t.Fatalf(
				"track count = %d, want 1",
				len(release.Tracks),
			)
		}

		if release.Tracks[0].TrackNumber != 1 {
			t.Fatalf(
				"TrackNumber = %d, want 1",
				release.Tracks[0].TrackNumber,
			)
		}
	})

	t.Run("unknown release is rejected", func(t *testing.T) {
		_, err :=
			archive.Release(
				"does-not-exist",
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportReleaseNotFound,
		) {
			t.Fatalf(
				"error = %v, want release-not-found",
				err,
			)
		}
	})

	t.Run("streams artwork", func(t *testing.T) {
		reader, err :=
			archive.OpenArtwork(
				"release-1",
			)
		if err != nil {
			t.Fatalf(
				"OpenArtwork() error = %v",
				err,
			)
		}
		defer reader.Close()

		data, err := io.ReadAll(reader)
		if err != nil {
			t.Fatalf(
				"read artwork: %v",
				err,
			)
		}

		if string(data) !=
			"fake-jpeg-content" {
			t.Fatalf(
				"artwork bytes = %q",
				string(data),
			)
		}
	})

	t.Run("streams track audio", func(t *testing.T) {
		reader, err :=
			archive.OpenTrackAudio(
				"release-1",
				1,
			)
		if err != nil {
			t.Fatalf(
				"OpenTrackAudio() error = %v",
				err,
			)
		}
		defer reader.Close()

		data, err := io.ReadAll(reader)
		if err != nil {
			t.Fatalf(
				"read track audio: %v",
				err,
			)
		}

		if string(data) !=
			"fake-wave-content" {
			t.Fatalf(
				"audio bytes = %q",
				string(data),
			)
		}
	})

	t.Run("unknown track is rejected", func(t *testing.T) {
		_, err :=
			archive.OpenTrackAudio(
				"release-1",
				999,
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportArchiveEntryNotFound,
		) {
			t.Fatalf(
				"error = %v, want archive-entry-not-found",
				err,
			)
		}
	})

	t.Run("opens exact canonical entry", func(t *testing.T) {
		reader, err :=
			archive.OpenEntry(
				"masters/track.wav",
			)
		if err != nil {
			t.Fatalf(
				"OpenEntry() error = %v",
				err,
			)
		}
		defer reader.Close()

		data, err := io.ReadAll(reader)
		if err != nil {
			t.Fatalf(
				"read exact entry: %v",
				err,
			)
		}

		if string(data) !=
			"fake-wave-content" {
			t.Fatalf(
				"entry bytes = %q",
				string(data),
			)
		}
	})

	t.Run("unknown exact entry is rejected", func(t *testing.T) {
		_, err :=
			archive.OpenEntry(
				"masters/missing.wav",
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportArchiveEntryNotFound,
		) {
			t.Fatalf(
				"error = %v, want archive-entry-not-found",
				err,
			)
		}
	})

	t.Run("traversal entry path is rejected", func(t *testing.T) {
		_, err :=
			archive.OpenEntry(
				"masters/../catalog.csv",
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportArchiveInvalid,
		) {
			t.Fatalf(
				"error = %v, want archive-invalid",
				err,
			)
		}
	})

	t.Run("backslash alternate path is rejected", func(t *testing.T) {
		_, err :=
			archive.OpenEntry(
				`masters\track.wav`,
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportArchiveInvalid,
		) {
			t.Fatalf(
				"error = %v, want archive-invalid",
				err,
			)
		}
	})

	t.Run("noncanonical path is rejected", func(t *testing.T) {
		_, err :=
			archive.OpenEntry(
				"masters/./track.wav",
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportArchiveInvalid,
		) {
			t.Fatalf(
				"error = %v, want archive-invalid",
				err,
			)
		}
	})

	t.Run("case variant does not resolve", func(t *testing.T) {
		_, err :=
			archive.OpenEntry(
				"Masters/track.wav",
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportArchiveEntryNotFound,
		) {
			t.Fatalf(
				"error = %v, want exact archive-entry-not-found",
				err,
			)
		}
	})
}

func TestOpenVerifiedCatalogImportArchiveRejectsInvalidPackage(
	t *testing.T,
) {
	t.Parallel()

	t.Run("nil package", func(t *testing.T) {
		_, err :=
			OpenVerifiedCatalogImportArchive(
				nil,
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportArchiveInvalid,
		) {
			t.Fatalf(
				"error = %v, want archive-invalid",
				err,
			)
		}
	})

	t.Run("invalid preflight", func(t *testing.T) {
		pkg := &VerifiedCatalogImportPackage{
			SizeBytes: 1,
			Preflight: CatalogPackagePreflight{
				Valid: false,
			},
		}

		_, err :=
			OpenVerifiedCatalogImportArchive(
				pkg,
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportArchiveInvalid,
		) {
			t.Fatalf(
				"error = %v, want archive-invalid",
				err,
			)
		}
	})
}

func openCatalogImportArchiveTestPackage(
	t *testing.T,
	packageBytes []byte,
) *VerifiedCatalogImportPackage {
	t.Helper()

	importRecord, storage :=
		catalogImportArchiveTestInput(
			t,
			packageBytes,
		)

	pkg, err :=
		OpenVerifiedCatalogImportPackage(
			context.Background(),
			OpenVerifiedCatalogImportPackageInput{
				Import: importRecord,
			},
			storage,
		)
	if err != nil {
		t.Fatalf(
			"open verified package: %v",
			err,
		)
	}

	return pkg
}

func catalogImportArchiveTestInput(
	t *testing.T,
	packageBytes []byte,
) (
	models.CatalogImport,
	*catalogImportPackageTestStorage,
) {
	t.Helper()

	// Reuse the production staging hash helper so this fixture exercises the
	// same package-integrity representation as the execution path.
	reader := bytes.NewReader(
		packageBytes,
	)

	sizeBytes := int64(
		len(packageBytes),
	)

	digest, err :=
		hashCatalogPackage(
			reader,
			sizeBytes,
		)
	if err != nil {
		t.Fatalf(
			"hash test package: %v",
			err,
		)
	}

	objectKey :=
		"catalog-imports/42/" +
			digest +
			".zip"

	stagedAt := testCatalogImportStagedAt()

	importRecord := models.CatalogImport{
		ID:               42,
		Status:           models.CatalogImportStatusReady,
		PackageObjectKey: &objectKey,
		PackageSHA256:    &digest,
		PackageSizeBytes: &sizeBytes,
		PackageStagedAt:  &stagedAt,
	}

	storage :=
		&catalogImportPackageTestStorage{
			object: PrivateObjectReader{
				ObjectKey: objectKey,
				SizeBytes: sizeBytes,
				Body: io.NopCloser(
					bytes.NewReader(
						packageBytes,
					),
				),
			},
		}

	return importRecord, storage
}

func testCatalogImportStagedAt() time.Time {
	return time.Date(
		2026,
		time.September,
		16,
		12,
		0,
		0,
		0,
		time.UTC,
	)
}
