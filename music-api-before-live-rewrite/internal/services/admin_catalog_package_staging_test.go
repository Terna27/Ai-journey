package services

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"testing"

	"music-api/internal/models"
	"music-api/internal/repository"
)

type fakePrivateObjectStorage struct {
	putCalled bool

	openCalled bool

	deleteCalled bool

	putInput PrivateObjectPutInput

	putBody []byte

	putResult PrivateObject

	putErr error

	deleteKey string

	deleteErr error
}

func (
	f *fakePrivateObjectStorage,
) PutPrivateObject(
	_ context.Context,
	input PrivateObjectPutInput,
) (PrivateObject, error) {
	f.putCalled = true
	f.putInput = input

	if input.Body != nil {
		body, err := io.ReadAll(
			input.Body,
		)
		if err != nil {
			return PrivateObject{}, err
		}

		f.putBody = body
	}

	if f.putErr != nil {
		return PrivateObject{}, f.putErr
	}

	if f.putResult.ObjectKey == "" {
		return PrivateObject{
				ObjectKey: input.ObjectKey,
				SizeBytes: input.SizeBytes,
			},
			nil
	}

	return f.putResult, nil
}

func (
	f *fakePrivateObjectStorage,
) OpenPrivateObject(
	_ context.Context,
	objectKey string,
) (PrivateObjectReader, error) {
	f.openCalled = true

	if len(f.putBody) == 0 {
		return PrivateObjectReader{},
			ErrPrivateObjectNotFound
	}

	storedKey := f.putResult.ObjectKey
	if storedKey == "" {
		storedKey = f.putInput.ObjectKey
	}

	if objectKey != storedKey {
		return PrivateObjectReader{},
			ErrPrivateObjectNotFound
	}

	body := append(
		[]byte(nil),
		f.putBody...,
	)

	return PrivateObjectReader{
		ObjectKey: storedKey,
		SizeBytes: int64(len(body)),
		Body: io.NopCloser(
			bytes.NewReader(body),
		),
	}, nil
}

func (
	f *fakePrivateObjectStorage,
) DeletePrivateObject(
	_ context.Context,
	objectKey string,
) error {
	f.deleteCalled = true
	f.deleteKey = objectKey

	return f.deleteErr
}

func TestStageCatalogPackageValidUploadsAndPersistsReady(
	t *testing.T,
) {
	packageBytes :=
		buildCatalogStagingTestZIP(
			t,
			true,
		)

	repo := &fakeAdminCatalogImportRepository{
		getResult: models.CatalogImport{
			ID:     41,
			Status: models.CatalogImportStatusCreated,
		},

		saveResult: models.CatalogImport{
			ID:            41,
			Status:        models.CatalogImportStatusReady,
			TotalReleases: 1,
			TotalTracks:   1,
		},
	}

	storage := &fakePrivateObjectStorage{}

	service := NewAdminCatalogService(repo)

	result, err :=
		service.StageCatalogPackage(
			context.Background(),
			10,
			StageCatalogPackageInput{
				ImportID: 41,

				Reader: bytes.NewReader(
					packageBytes,
				),

				SizeBytes: int64(
					len(packageBytes),
				),
			},
			storage,
		)
	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if !result.Preflight.Valid {
		t.Fatal(
			"expected valid package preflight",
		)
	}

	if !storage.putCalled {
		t.Fatal(
			"expected private package upload",
		)
	}

	if storage.deleteCalled {
		t.Fatal(
			"successful staging must not delete package",
		)
	}

	if !bytes.Equal(
		storage.putBody,
		packageBytes,
	) {
		t.Fatal(
			"uploaded bytes differ from source package",
		)
	}

	if repo.saveInput.Status !=
		models.CatalogImportStatusReady {
		t.Fatalf(
			"expected READY persistence, got %s",
			repo.saveInput.Status,
		)
	}

	if repo.saveInput.PackageObjectKey == nil {
		t.Fatal(
			"expected persisted package object key",
		)
	}

	if repo.saveInput.PackageSHA256 == nil {
		t.Fatal(
			"expected persisted package SHA-256",
		)
	}

	expectedKey :=
		fmt.Sprintf(
			"catalog-imports/41/%s.zip",
			*repo.saveInput.PackageSHA256,
		)

	if *repo.saveInput.PackageObjectKey !=
		expectedKey {
		t.Fatalf(
			"unexpected object key: %s",
			*repo.saveInput.PackageObjectKey,
		)
	}

	if result.Import.Import.Status !=
		models.CatalogImportStatusReady {
		t.Fatalf(
			"expected returned READY import, got %s",
			result.Import.Import.Status,
		)
	}
}

func TestStageCatalogPackageInvalidDoesNotUpload(
	t *testing.T,
) {
	packageBytes :=
		buildCatalogStagingTestZIP(
			t,
			false,
		)

	repo := &fakeAdminCatalogImportRepository{
		getResult: models.CatalogImport{
			ID:     42,
			Status: models.CatalogImportStatusCreated,
		},

		saveResult: models.CatalogImport{
			ID:     42,
			Status: models.CatalogImportStatusFailed,
		},
	}

	storage := &fakePrivateObjectStorage{}

	service := NewAdminCatalogService(repo)

	result, err :=
		service.StageCatalogPackage(
			context.Background(),
			10,
			StageCatalogPackageInput{
				ImportID: 42,

				Reader: bytes.NewReader(
					packageBytes,
				),

				SizeBytes: int64(
					len(packageBytes),
				),
			},
			storage,
		)
	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if result.Preflight.Valid {
		t.Fatal(
			"expected invalid package",
		)
	}

	if storage.putCalled {
		t.Fatal(
			"invalid package must not be uploaded",
		)
	}

	if storage.deleteCalled {
		t.Fatal(
			"nothing should be deleted when upload never occurred",
		)
	}

	if repo.saveInput.Status !=
		models.CatalogImportStatusFailed {
		t.Fatalf(
			"expected FAILED persistence, got %s",
			repo.saveInput.Status,
		)
	}

	if repo.saveInput.PackageObjectKey != nil ||
		repo.saveInput.PackageSHA256 != nil ||
		repo.saveInput.PackageSizeBytes != nil ||
		repo.saveInput.PackageStagedAt != nil {
		t.Fatal(
			"FAILED import must not retain staging metadata",
		)
	}
}

func TestStageCatalogPackagePersistenceFailureDeletesObject(
	t *testing.T,
) {
	packageBytes :=
		buildCatalogStagingTestZIP(
			t,
			true,
		)

	persistErr :=
		errors.New(
			"database unavailable",
		)

	repo := &fakeAdminCatalogImportRepository{
		getResult: models.CatalogImport{
			ID:     43,
			Status: models.CatalogImportStatusCreated,
		},

		saveErr: persistErr,
	}

	storage := &fakePrivateObjectStorage{}

	service := NewAdminCatalogService(repo)

	_, err :=
		service.StageCatalogPackage(
			context.Background(),
			10,
			StageCatalogPackageInput{
				ImportID: 43,

				Reader: bytes.NewReader(
					packageBytes,
				),

				SizeBytes: int64(
					len(packageBytes),
				),
			},
			storage,
		)

	if !errors.Is(
		err,
		persistErr,
	) {
		t.Fatalf(
			"expected persistence error, got %v",
			err,
		)
	}

	if !storage.putCalled {
		t.Fatal(
			"expected package upload before persistence",
		)
	}

	if !storage.deleteCalled {
		t.Fatal(
			"expected compensating package deletion",
		)
	}

	if storage.deleteKey == "" {
		t.Fatal(
			"expected cleanup object key",
		)
	}

	if storage.deleteKey !=
		storage.putInput.ObjectKey {
		t.Fatalf(
			"cleanup key %q does not match uploaded key %q",
			storage.deleteKey,
			storage.putInput.ObjectKey,
		)
	}
}

func TestStageCatalogPackageInvalidStorageMetadataCleansUp(
	t *testing.T,
) {
	packageBytes :=
		buildCatalogStagingTestZIP(
			t,
			true,
		)

	repo := &fakeAdminCatalogImportRepository{
		getResult: models.CatalogImport{
			ID:     44,
			Status: models.CatalogImportStatusCreated,
		},
	}

	storage := &fakePrivateObjectStorage{
		putResult: PrivateObject{
			ObjectKey: "wrong/object.zip",
			SizeBytes: int64(
				len(packageBytes),
			),
		},
	}

	service := NewAdminCatalogService(repo)

	_, err :=
		service.StageCatalogPackage(
			context.Background(),
			10,
			StageCatalogPackageInput{
				ImportID: 44,

				Reader: bytes.NewReader(
					packageBytes,
				),

				SizeBytes: int64(
					len(packageBytes),
				),
			},
			storage,
		)

	if err == nil {
		t.Fatal(
			"expected invalid storage metadata error",
		)
	}

	if !storage.deleteCalled {
		t.Fatal(
			"invalid upload metadata must trigger cleanup",
		)
	}

	if repo.saveCalled {
		t.Fatal(
			"invalid stored object must not reach READY persistence",
		)
	}
}

func TestHashCatalogPackageRejectsSizeMismatch(
	t *testing.T,
) {
	data := []byte(
		"catalog-package",
	)

	_, err :=
		hashCatalogPackage(
			bytes.NewReader(data),
			int64(len(data)-1),
		)

	if err == nil {
		t.Fatal(
			"expected size mismatch",
		)
	}
}

func buildCatalogStagingTestZIP(
	t *testing.T,
	valid bool,
) []byte {
	t.Helper()

	var buffer bytes.Buffer

	writer := zip.NewWriter(
		&buffer,
	)

	manifest :=
		"release_key,release_title,release_type,release_date,description,artwork_filename,track_number,track_title,genre,audio_filename,audio_key\n" +
			"single-one,Single One,SINGLE,,Test release,artwork/single-one.jpg,1,Single One,Afrobeats,masters/single-one.wav,\n"

	if !valid {
		manifest =
			"release_key,release_title,release_type,release_date,description,artwork_filename,track_number,track_title,genre,audio_filename,audio_key\n" +
				"single-one,Single One,SINGLE,,Test release,artwork/missing.jpg,1,Single One,Afrobeats,masters/missing.wav,\n"
	}

	writeCatalogStagingZIPFile(
		t,
		writer,
		CatalogPackageManifestFilename,
		[]byte(manifest),
	)

	if valid {
		writeCatalogStagingZIPFile(
			t,
			writer,
			"artwork/single-one.jpg",
			[]byte("fake-jpeg"),
		)

		writeCatalogStagingZIPFile(
			t,
			writer,
			"masters/single-one.wav",
			[]byte("fake-wave"),
		)
	}

	if err := writer.Close(); err != nil {
		t.Fatalf(
			"close ZIP: %v",
			err,
		)
	}

	return buffer.Bytes()
}

func writeCatalogStagingZIPFile(
	t *testing.T,
	writer *zip.Writer,
	name string,
	data []byte,
) {
	t.Helper()

	entry, err :=
		writer.Create(
			name,
		)
	if err != nil {
		t.Fatalf(
			"create ZIP entry %q: %v",
			name,
			err,
		)
	}

	if _, err := entry.Write(data); err != nil {
		t.Fatalf(
			"write ZIP entry %q: %v",
			name,
			err,
		)
	}
}

// Compile-time checks for the fake boundaries used by these tests.
var _ PrivateObjectStorage = (*fakePrivateObjectStorage)(nil)

var _ AdminCatalogRepository = (*fakeAdminCatalogImportRepository)(nil)

var _ = repository.SaveCatalogImportPreflightInput{}
