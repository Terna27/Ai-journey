package services

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"strings"
	"testing"
	"time"

	"music-api/internal/models"
)

type catalogImportPackageTestStorage struct {
	object PrivateObjectReader
	err    error
}

func (s *catalogImportPackageTestStorage) PutPrivateObject(
	context.Context,
	PrivateObjectPutInput,
) (PrivateObject, error) {
	return PrivateObject{},
		errors.New("not implemented in package verification test")
}

func (s *catalogImportPackageTestStorage) OpenPrivateObject(
	context.Context,
	string,
) (PrivateObjectReader, error) {
	if s.err != nil {
		return PrivateObjectReader{}, s.err
	}

	return s.object, nil
}

func (s *catalogImportPackageTestStorage) DeletePrivateObject(
	context.Context,
	string,
) error {
	return nil
}

func TestOpenVerifiedCatalogImportPackage(t *testing.T) {
	t.Parallel()

	validPackage := buildCatalogImportVerificationZIP(t)

	sum := sha256.Sum256(validPackage)
	digest := hex.EncodeToString(sum[:])

	objectKey := "catalog-imports/42/" + digest + ".zip"
	sizeBytes := int64(len(validPackage))
	stagedAt := time.Now().UTC()

	readyImport := func() models.CatalogImport {
		key := objectKey
		hash := digest
		size := sizeBytes

		return models.CatalogImport{
			ID:               42,
			Status:           models.CatalogImportStatusReady,
			PackageObjectKey: &key,
			PackageSHA256:    &hash,
			PackageSizeBytes: &size,
			PackageStagedAt:  &stagedAt,
		}
	}

	storageFor := func(
		key string,
		reportedSize int64,
		body []byte,
	) *catalogImportPackageTestStorage {
		return &catalogImportPackageTestStorage{
			object: PrivateObjectReader{
				ObjectKey: key,
				SizeBytes: reportedSize,
				Body: io.NopCloser(
					bytes.NewReader(body),
				),
			},
		}
	}

	t.Run("valid staged package", func(t *testing.T) {
		storage := storageFor(
			objectKey,
			sizeBytes,
			validPackage,
		)

		result, err :=
			OpenVerifiedCatalogImportPackage(
				context.Background(),
				OpenVerifiedCatalogImportPackageInput{
					Import: readyImport(),
				},
				storage,
			)
		if err != nil {
			t.Fatalf(
				"OpenVerifiedCatalogImportPackage() error = %v",
				err,
			)
		}

		if result == nil {
			t.Fatal("expected verified package")
		}

		if result.File == nil {
			t.Fatal("expected verified temporary file")
		}

		if result.SizeBytes != sizeBytes {
			t.Fatalf(
				"SizeBytes = %d, want %d",
				result.SizeBytes,
				sizeBytes,
			)
		}

		if result.SHA256 != digest {
			t.Fatalf(
				"SHA256 = %q, want %q",
				result.SHA256,
				digest,
			)
		}

		if !result.Preflight.Valid {
			t.Fatalf(
				"Preflight.Valid = false; issues = %#v",
				result.Preflight.Issues,
			)
		}

		tempPath := result.File.Name()

		if err := result.Close(); err != nil {
			t.Fatalf(
				"Close() error = %v",
				err,
			)
		}

		if _, err := os.Stat(tempPath); !errors.Is(
			err,
			os.ErrNotExist,
		) {
			t.Fatalf(
				"temporary file still exists after Close(); stat error = %v",
				err,
			)
		}
	})

	t.Run("non READY import", func(t *testing.T) {
		importRecord := readyImport()
		importRecord.Status =
			models.CatalogImportStatusImporting

		_, err :=
			OpenVerifiedCatalogImportPackage(
				context.Background(),
				OpenVerifiedCatalogImportPackageInput{
					Import: importRecord,
				},
				storageFor(
					objectKey,
					sizeBytes,
					validPackage,
				),
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportPackageMetadataInvalid,
		) {
			t.Fatalf(
				"error = %v, want metadata-invalid error",
				err,
			)
		}
	})

	t.Run("missing package metadata", func(t *testing.T) {
		importRecord := readyImport()
		importRecord.PackageSHA256 = nil

		_, err :=
			OpenVerifiedCatalogImportPackage(
				context.Background(),
				OpenVerifiedCatalogImportPackageInput{
					Import: importRecord,
				},
				storageFor(
					objectKey,
					sizeBytes,
					validPackage,
				),
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportPackageMetadataInvalid,
		) {
			t.Fatalf(
				"error = %v, want metadata-invalid error",
				err,
			)
		}
	})

	t.Run("storage object missing", func(t *testing.T) {
		storage := &catalogImportPackageTestStorage{
			err: ErrPrivateObjectNotFound,
		}

		_, err :=
			OpenVerifiedCatalogImportPackage(
				context.Background(),
				OpenVerifiedCatalogImportPackageInput{
					Import: readyImport(),
				},
				storage,
			)

		if !errors.Is(
			err,
			ErrPrivateObjectNotFound,
		) {
			t.Fatalf(
				"error = %v, want private-object-not-found",
				err,
			)
		}
	})

	t.Run("nil object body", func(t *testing.T) {
		storage := &catalogImportPackageTestStorage{
			object: PrivateObjectReader{
				ObjectKey: objectKey,
				SizeBytes: sizeBytes,
				Body:      nil,
			},
		}

		_, err :=
			OpenVerifiedCatalogImportPackage(
				context.Background(),
				OpenVerifiedCatalogImportPackageInput{
					Import: readyImport(),
				},
				storage,
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportPackageIntegrity,
		) {
			t.Fatalf(
				"error = %v, want integrity error",
				err,
			)
		}
	})

	t.Run("wrong object key", func(t *testing.T) {
		_, err :=
			OpenVerifiedCatalogImportPackage(
				context.Background(),
				OpenVerifiedCatalogImportPackageInput{
					Import: readyImport(),
				},
				storageFor(
					"catalog-imports/42/wrong.zip",
					sizeBytes,
					validPackage,
				),
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportPackageIntegrity,
		) {
			t.Fatalf(
				"error = %v, want integrity error",
				err,
			)
		}
	})

	t.Run("reported size mismatch", func(t *testing.T) {
		_, err :=
			OpenVerifiedCatalogImportPackage(
				context.Background(),
				OpenVerifiedCatalogImportPackageInput{
					Import: readyImport(),
				},
				storageFor(
					objectKey,
					sizeBytes+1,
					validPackage,
				),
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportPackageIntegrity,
		) {
			t.Fatalf(
				"error = %v, want integrity error",
				err,
			)
		}
	})

	t.Run("actual body shorter than expected", func(t *testing.T) {
		shortBody := append(
			[]byte(nil),
			validPackage[:len(validPackage)-1]...,
		)

		_, err :=
			OpenVerifiedCatalogImportPackage(
				context.Background(),
				OpenVerifiedCatalogImportPackageInput{
					Import: readyImport(),
				},
				storageFor(
					objectKey,
					sizeBytes,
					shortBody,
				),
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportPackageIntegrity,
		) {
			t.Fatalf(
				"error = %v, want integrity error",
				err,
			)
		}
	})

	t.Run("actual body larger than expected", func(t *testing.T) {
		largeBody := append(
			append(
				[]byte(nil),
				validPackage...,
			),
			0x00,
		)

		_, err :=
			OpenVerifiedCatalogImportPackage(
				context.Background(),
				OpenVerifiedCatalogImportPackageInput{
					Import: readyImport(),
				},
				storageFor(
					objectKey,
					sizeBytes,
					largeBody,
				),
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportPackageIntegrity,
		) {
			t.Fatalf(
				"error = %v, want integrity error",
				err,
			)
		}
	})

	t.Run("SHA256 mismatch", func(t *testing.T) {
		importRecord := readyImport()

		wrongHash := strings.Repeat("0", 64)
		importRecord.PackageSHA256 = &wrongHash

		_, err :=
			OpenVerifiedCatalogImportPackage(
				context.Background(),
				OpenVerifiedCatalogImportPackageInput{
					Import: importRecord,
				},
				storageFor(
					objectKey,
					sizeBytes,
					validPackage,
				),
			)

		if !errors.Is(
			err,
			ErrAdminCatalogImportPackageIntegrity,
		) {
			t.Fatalf(
				"error = %v, want integrity error",
				err,
			)
		}
	})

	t.Run("invalid ZIP with matching metadata", func(t *testing.T) {
		badPackage := []byte(
			"this is not a zip archive",
		)

		badSum := sha256.Sum256(badPackage)
		badDigest := hex.EncodeToString(
			badSum[:],
		)

		badSize := int64(len(badPackage))
		badKey :=
			"catalog-imports/42/" +
				badDigest +
				".zip"

		importRecord := readyImport()
		importRecord.PackageObjectKey = &badKey
		importRecord.PackageSHA256 = &badDigest
		importRecord.PackageSizeBytes = &badSize

		_, err :=
			OpenVerifiedCatalogImportPackage(
				context.Background(),
				OpenVerifiedCatalogImportPackageInput{
					Import: importRecord,
				},
				storageFor(
					badKey,
					badSize,
					badPackage,
				),
			)

		if err == nil {
			t.Fatal(
				"expected invalid ZIP to be rejected",
			)
		}
	})
}

func buildCatalogImportVerificationZIP(
	t *testing.T,
) []byte {
	t.Helper()

	var buffer bytes.Buffer

	writer := zip.NewWriter(
		&buffer,
	)

	files := map[string]string{
		"catalog.csv": "release_key,release_title,release_type,release_date,description,artwork_filename,track_number,track_title,genre,audio_filename,audio_key\n" +
			"release-1,Verification Release,SINGLE,2026-09-16,Verification package,artwork/cover.jpg,1,Verification Track,Afrobeats,masters/track.wav,verification-track\n",

		"artwork/cover.jpg": "fake-jpeg-content",

		"masters/track.wav": "fake-wave-content",
	}

	order := []string{
		"catalog.csv",
		"artwork/cover.jpg",
		"masters/track.wav",
	}

	for _, name := range order {
		entry, err := writer.Create(name)
		if err != nil {
			t.Fatalf(
				"create ZIP entry %q: %v",
				name,
				err,
			)
		}

		if _, err := io.WriteString(
			entry,
			files[name],
		); err != nil {
			t.Fatalf(
				"write ZIP entry %q: %v",
				name,
				err,
			)
		}
	}

	if err := writer.Close(); err != nil {
		t.Fatalf(
			"close ZIP writer: %v",
			err,
		)
	}

	return buffer.Bytes()
}
