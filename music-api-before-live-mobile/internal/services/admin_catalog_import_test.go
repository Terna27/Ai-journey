package services

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"music-api/internal/models"
	"music-api/internal/repository"
)

type fakeAdminCatalogImportRepository struct {
	rollbackCalled bool

	rollbackActorUserID int
	rollbackArtistID    int
	rollbackReleaseID   int

	rollbackResult repository.CatalogReleaseRollbackAssets
	rollbackErr    error
	createResult   models.CatalogImport
	createErr      error

	getResult models.CatalogImport
	getErr    error

	saveResult models.CatalogImport
	saveErr    error
	saveInput  repository.SaveCatalogImportPreflightInput

	listResult []models.CatalogImportItem
	listErr    error

	createCalled bool
	saveCalled   bool
	listCalled   bool
}

func (f *fakeAdminCatalogImportRepository) GetArtistForCatalog(
	context.Context,
	int,
) (models.Artist, error) {
	return models.Artist{}, nil
}

func (f *fakeAdminCatalogImportRepository) UpdateArtistMediaForCatalog(
	context.Context,
	int,
	int,
	repository.AdminCatalogArtistMediaUpdate,
) (
	models.Artist,
	repository.AdminCatalogPreviousArtistMedia,
	error,
) {
	return models.Artist{},
		repository.AdminCatalogPreviousArtistMedia{},
		nil
}

func (f *fakeAdminCatalogImportRepository) CreateReleaseForCatalog(
	context.Context,
	int,
	models.Release,
) (models.Release, error) {
	return models.Release{}, nil
}

func (f *fakeAdminCatalogImportRepository) UpdateReleaseArtworkForCatalog(
	context.Context,
	int,
	int,
	string,
	string,
) (models.Release, string, error) {
	return models.Release{}, "", nil
}

func (f *fakeAdminCatalogImportRepository) CreateTrackForCatalog(
	context.Context,
	int,
	int,
	int,
	models.Music,
) (models.Music, error) {
	return models.Music{}, nil
}

func (f *fakeAdminCatalogImportRepository) GetReleaseDetailsForCatalog(
	context.Context,
	int,
) (models.ReleaseDetails, error) {
	return models.ReleaseDetails{}, nil
}

func (f *fakeAdminCatalogImportRepository) PublishReleaseForCatalog(
	context.Context,
	int,
	int,
) (
	models.Release,
	models.CatalogReleaseValidation,
	error,
) {
	return models.Release{},
		models.CatalogReleaseValidation{},
		nil
}

func (f *fakeAdminCatalogImportRepository) CreateCatalogImport(
	_ context.Context,
	_ repository.CreateCatalogImportInput,
) (models.CatalogImport, error) {
	f.createCalled = true

	return f.createResult, f.createErr
}

func (f *fakeAdminCatalogImportRepository) GetCatalogImport(
	context.Context,
	int64,
) (models.CatalogImport, error) {
	return f.getResult, f.getErr
}

func (f *fakeAdminCatalogImportRepository) SaveCatalogImportPreflight(
	_ context.Context,
	input repository.SaveCatalogImportPreflightInput,
) (models.CatalogImport, error) {
	f.saveCalled = true
	f.saveInput = input

	return f.saveResult, f.saveErr
}

func (f *fakeAdminCatalogImportRepository) ListCatalogImportItems(
	context.Context,
	int64,
) ([]models.CatalogImportItem, error) {
	f.listCalled = true

	return f.listResult, f.listErr
}

func (
	r *fakeAdminCatalogImportRepository,
) RollbackDraftReleaseForCatalog(
	ctx context.Context,
	actorUserID int,
	artistID int,
	releaseID int,
) (repository.CatalogReleaseRollbackAssets, error) {
	r.rollbackCalled = true
	r.rollbackActorUserID = actorUserID
	r.rollbackArtistID = artistID
	r.rollbackReleaseID = releaseID

	if r.rollbackErr != nil {
		return repository.CatalogReleaseRollbackAssets{},
			r.rollbackErr
	}

	return r.rollbackResult, nil
}

func TestAdminCatalogCreateImportRejectsInvalidInput(
	t *testing.T,
) {
	t.Run("actor required", func(t *testing.T) {
		repo := &fakeAdminCatalogImportRepository{}
		service := NewAdminCatalogService(repo)

		_, err := service.CreateCatalogImport(
			context.Background(),
			0,
			AdminCreateCatalogImportInput{
				ArtistID:         4,
				OriginalFilename: "catalog.zip",
			},
		)

		if !errors.Is(err, ErrAdminInsufficientPrivilege) {
			t.Fatalf(
				"expected ErrAdminInsufficientPrivilege, got %v",
				err,
			)
		}

		if repo.createCalled {
			t.Fatal("repository must not be called")
		}
	})

	t.Run("artist required", func(t *testing.T) {
		repo := &fakeAdminCatalogImportRepository{}
		service := NewAdminCatalogService(repo)

		_, err := service.CreateCatalogImport(
			context.Background(),
			10,
			AdminCreateCatalogImportInput{
				OriginalFilename: "catalog.zip",
			},
		)

		if !errors.Is(err, ErrAdminCatalogArtistRequired) {
			t.Fatalf(
				"expected ErrAdminCatalogArtistRequired, got %v",
				err,
			)
		}

		if repo.createCalled {
			t.Fatal("repository must not be called")
		}
	})

	t.Run("filename required", func(t *testing.T) {
		repo := &fakeAdminCatalogImportRepository{}
		service := NewAdminCatalogService(repo)

		_, err := service.CreateCatalogImport(
			context.Background(),
			10,
			AdminCreateCatalogImportInput{
				ArtistID:         4,
				OriginalFilename: "   ",
			},
		)

		if !errors.Is(
			err,
			ErrAdminCatalogImportFilenameRequired,
		) {
			t.Fatalf(
				"expected filename-required error, got %v",
				err,
			)
		}

		if repo.createCalled {
			t.Fatal("repository must not be called")
		}
	})
}

func TestAdminCatalogCreateImportTranslatesMissingArtist(
	t *testing.T,
) {
	repo := &fakeAdminCatalogImportRepository{
		createErr: repository.ErrCatalogImportArtistNotFound,
	}

	service := NewAdminCatalogService(repo)

	_, err := service.CreateCatalogImport(
		context.Background(),
		10,
		AdminCreateCatalogImportInput{
			ArtistID:         999999,
			OriginalFilename: "catalog.zip",
		},
	)

	if !errors.Is(err, ErrAdminCatalogArtistNotFound) {
		t.Fatalf(
			"expected ErrAdminCatalogArtistNotFound, got %v",
			err,
		)
	}
}

func TestAdminCatalogPersistValidPreflightReady(
	t *testing.T,
) {
	repo := &fakeAdminCatalogImportRepository{
		getResult: models.CatalogImport{
			ID:     41,
			Status: models.CatalogImportStatusCreated,
		},

		saveResult: models.CatalogImport{
			ID:            41,
			Status:        models.CatalogImportStatusReady,
			TotalReleases: 2,
			TotalTracks:   3,
		},

		listResult: []models.CatalogImportItem{
			{
				ID:                 1,
				ImportID:           41,
				ManifestReleaseKey: "single-one",
				Status:             models.CatalogImportItemStatusValid,
				ExpectedTrackCount: 1,
				ValidationIssues:   json.RawMessage("[]"),
			},
			{
				ID:                 2,
				ImportID:           41,
				ManifestReleaseKey: "ep-one",
				Status:             models.CatalogImportItemStatusValid,
				ExpectedTrackCount: 2,
				ValidationIssues:   json.RawMessage("[]"),
			},
		},
	}

	service := NewAdminCatalogService(repo)

	preflight := CatalogPackagePreflight{
		Valid: true,

		Manifest: CatalogManifestPreflight{
			Valid:         true,
			TotalReleases: 2,
			TotalTracks:   3,

			Manifest: models.CatalogManifest{
				Version: CatalogManifestVersion,

				Releases: []models.CatalogManifestRelease{
					{
						ReleaseKey:  "single-one",
						Title:       "Single One",
						ReleaseType: models.ReleaseTypeSingle,
						Tracks: []models.CatalogManifestTrack{
							{
								TrackNumber:   1,
								Title:         "Single One",
								Genre:         "Afrobeats",
								AudioFilename: "masters/single-one.wav",
							},
						},
					},
					{
						ReleaseKey:  "ep-one",
						Title:       "EP One",
						ReleaseType: models.ReleaseTypeEP,
						Tracks: []models.CatalogManifestTrack{
							{
								TrackNumber:   1,
								Title:         "Track One",
								Genre:         "Afrobeats",
								AudioFilename: "masters/ep-one-01.wav",
							},
							{
								TrackNumber:   2,
								Title:         "Track Two",
								Genre:         "Afrobeats",
								AudioFilename: "masters/ep-one-02.wav",
							},
						},
					},
				},
			},
		},
	}

	result, err := service.PersistCatalogPackagePreflight(
		context.Background(),
		10,
		41,
		preflight,
		&CatalogPackageStaging{
			ObjectKey: "catalog-imports/41/package.zip",
			SHA256:    "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
			SizeBytes: 4096,
			StagedAt: time.Date(
				2026,
				time.September,
				16,
				19,
				0,
				0,
				0,
				time.UTC,
			),
		},
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if !repo.saveCalled {
		t.Fatal("expected preflight persistence")
	}

	if !repo.listCalled {
		t.Fatal("expected persisted item lookup")
	}

	if repo.saveInput.Status != models.CatalogImportStatusReady {
		t.Fatalf(
			"expected READY, got %s",
			repo.saveInput.Status,
		)
	}

	if repo.saveInput.TotalReleases != 2 {
		t.Fatalf(
			"expected 2 releases, got %d",
			repo.saveInput.TotalReleases,
		)
	}

	if repo.saveInput.TotalTracks != 3 {
		t.Fatalf(
			"expected 3 tracks, got %d",
			repo.saveInput.TotalTracks,
		)
	}

	if repo.saveInput.FailedItems != 0 {
		t.Fatalf(
			"expected zero failed items, got %d",
			repo.saveInput.FailedItems,
		)
	}

	if repo.saveInput.ErrorSummary != nil {
		t.Fatalf(
			"expected no error summary, got %q",
			*repo.saveInput.ErrorSummary,
		)
	}

	if repo.saveInput.PackageObjectKey == nil ||
		*repo.saveInput.PackageObjectKey !=
			"catalog-imports/41/package.zip" {
		t.Fatalf(
			"unexpected package object key: %v",
			repo.saveInput.PackageObjectKey,
		)
	}

	if repo.saveInput.PackageSHA256 == nil ||
		*repo.saveInput.PackageSHA256 !=
			"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" {
		t.Fatalf(
			"unexpected package SHA-256: %v",
			repo.saveInput.PackageSHA256,
		)
	}

	if repo.saveInput.PackageSizeBytes == nil ||
		*repo.saveInput.PackageSizeBytes != 4096 {
		t.Fatalf(
			"unexpected package size: %v",
			repo.saveInput.PackageSizeBytes,
		)
	}

	if repo.saveInput.PackageStagedAt == nil {
		t.Fatal("expected package staged timestamp")
	}

	if len(repo.saveInput.Items) != 2 {
		t.Fatalf(
			"expected 2 items, got %d",
			len(repo.saveInput.Items),
		)
	}

	for _, item := range repo.saveInput.Items {
		if item.Status != models.CatalogImportItemStatusValid {
			t.Fatalf(
				"expected VALID item, got %s",
				item.Status,
			)
		}

		if string(item.ValidationIssues) != "[]" {
			t.Fatalf(
				"expected empty issues, got %s",
				item.ValidationIssues,
			)
		}
	}

	if result.Import.Status != models.CatalogImportStatusReady {
		t.Fatalf(
			"expected returned READY import, got %s",
			result.Import.Status,
		)
	}
}

func TestAdminCatalogPersistValidPreflightRequiresStaging(
	t *testing.T,
) {
	repo := &fakeAdminCatalogImportRepository{}

	service := NewAdminCatalogService(repo)

	_, err := service.PersistCatalogPackagePreflight(
		context.Background(),
		10,
		41,
		CatalogPackagePreflight{
			Valid: true,
		},
		nil,
	)

	if !errors.Is(
		err,
		ErrAdminCatalogPackageStagingRequired,
	) {
		t.Fatalf(
			"expected ErrAdminCatalogPackageStagingRequired, got %v",
			err,
		)
	}

	if repo.saveCalled {
		t.Fatal(
			"repository must not persist READY without staging",
		)
	}
}

func TestAdminCatalogPersistReleaseSpecificFailure(
	t *testing.T,
) {
	trackNumber := 2

	repo := &fakeAdminCatalogImportRepository{
		getResult: models.CatalogImport{
			ID:     42,
			Status: models.CatalogImportStatusCreated,
		},

		saveResult: models.CatalogImport{
			ID:            42,
			Status:        models.CatalogImportStatusFailed,
			TotalReleases: 2,
			TotalTracks:   3,
			FailedItems:   1,
		},
	}

	service := NewAdminCatalogService(repo)

	preflight := CatalogPackagePreflight{
		Valid: false,

		Manifest: CatalogManifestPreflight{
			Valid:         true,
			TotalReleases: 2,
			TotalTracks:   3,

			Manifest: models.CatalogManifest{
				Version: CatalogManifestVersion,

				Releases: []models.CatalogManifestRelease{
					{
						ReleaseKey:  "good-single",
						Title:       "Good Single",
						ReleaseType: models.ReleaseTypeSingle,
						Tracks: []models.CatalogManifestTrack{
							{
								TrackNumber:   1,
								Title:         "Good Single",
								Genre:         "Pop",
								AudioFilename: "masters/good.wav",
							},
						},
					},
					{
						ReleaseKey:  "broken-ep",
						Title:       "Broken EP",
						ReleaseType: models.ReleaseTypeEP,
						Tracks: []models.CatalogManifestTrack{
							{
								TrackNumber:   1,
								Title:         "One",
								Genre:         "Pop",
								AudioFilename: "masters/one.wav",
							},
							{
								TrackNumber:   2,
								Title:         "Two",
								Genre:         "Pop",
								AudioFilename: "masters/missing.wav",
							},
						},
					},
				},
			},
		},

		Issues: []CatalogPackageIssue{
			{
				Code:        "AUDIO_FILE_MISSING",
				Message:     "referenced audio master does not exist in the package",
				Path:        "masters/missing.wav",
				ReleaseKey:  "broken-ep",
				TrackNumber: &trackNumber,
			},
		},
	}

	_, err := service.PersistCatalogPackagePreflight(
		context.Background(),
		10,
		42,
		preflight,
		nil,
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if repo.saveInput.Status != models.CatalogImportStatusFailed {
		t.Fatalf(
			"expected FAILED, got %s",
			repo.saveInput.Status,
		)
	}

	if repo.saveInput.FailedItems != 1 {
		t.Fatalf(
			"expected 1 failed release, got %d",
			repo.saveInput.FailedItems,
		)
	}

	if len(repo.saveInput.Items) != 2 {
		t.Fatalf(
			"expected 2 items, got %d",
			len(repo.saveInput.Items),
		)
	}

	var good repository.SaveCatalogImportItemInput
	var broken repository.SaveCatalogImportItemInput

	for _, item := range repo.saveInput.Items {
		switch item.ManifestReleaseKey {
		case "good-single":
			good = item

		case "broken-ep":
			broken = item
		}
	}

	if good.Status != models.CatalogImportItemStatusValid {
		t.Fatalf(
			"unaffected release should remain VALID, got %s",
			good.Status,
		)
	}

	if broken.Status != models.CatalogImportItemStatusInvalid {
		t.Fatalf(
			"affected release should be INVALID, got %s",
			broken.Status,
		)
	}

	var issues []catalogPersistedIssue

	if err := json.Unmarshal(
		broken.ValidationIssues,
		&issues,
	); err != nil {
		t.Fatalf(
			"decode persisted issues: %v",
			err,
		)
	}

	if len(issues) != 1 {
		t.Fatalf(
			"expected 1 structured issue, got %d",
			len(issues),
		)
	}

	if issues[0].Source != "PACKAGE" {
		t.Fatalf(
			"expected PACKAGE source, got %q",
			issues[0].Source,
		)
	}

	if issues[0].Code != "AUDIO_FILE_MISSING" {
		t.Fatalf(
			"unexpected issue code %q",
			issues[0].Code,
		)
	}

	if issues[0].TrackNumber == nil ||
		*issues[0].TrackNumber != 2 {
		t.Fatalf(
			"expected track number 2, got %v",
			issues[0].TrackNumber,
		)
	}
}

func TestAdminCatalogPersistGlobalPackageFailureDoesNotBlameRelease(
	t *testing.T,
) {
	repo := &fakeAdminCatalogImportRepository{
		getResult: models.CatalogImport{
			ID:     43,
			Status: models.CatalogImportStatusCreated,
		},

		saveResult: models.CatalogImport{
			ID:            43,
			Status:        models.CatalogImportStatusFailed,
			TotalReleases: 1,
			TotalTracks:   1,
		},
	}

	service := NewAdminCatalogService(repo)

	preflight := CatalogPackagePreflight{
		Valid: false,

		Manifest: CatalogManifestPreflight{
			Valid:         true,
			TotalReleases: 1,
			TotalTracks:   1,

			Manifest: models.CatalogManifest{
				Version: CatalogManifestVersion,

				Releases: []models.CatalogManifestRelease{
					{
						ReleaseKey:  "single",
						Title:       "Single",
						ReleaseType: models.ReleaseTypeSingle,
						Tracks: []models.CatalogManifestTrack{
							{
								TrackNumber:   1,
								Title:         "Single",
								Genre:         "Pop",
								AudioFilename: "masters/single.wav",
							},
						},
					},
				},
			},
		},

		Issues: []CatalogPackageIssue{
			{
				Code:    "PACKAGE_PATH_INVALID",
				Message: "archive entry must use a safe relative path",
				Path:    "../secret.txt",
			},
		},
	}

	_, err := service.PersistCatalogPackagePreflight(
		context.Background(),
		10,
		43,
		preflight,
		nil,
	)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if repo.saveInput.Status != models.CatalogImportStatusFailed {
		t.Fatalf(
			"expected FAILED, got %s",
			repo.saveInput.Status,
		)
	}

	if repo.saveInput.FailedItems != 0 {
		t.Fatalf(
			"global issue must not mark a release invalid; got %d failed items",
			repo.saveInput.FailedItems,
		)
	}

	if len(repo.saveInput.Items) != 1 {
		t.Fatalf(
			"expected one release item, got %d",
			len(repo.saveInput.Items),
		)
	}

	item := repo.saveInput.Items[0]

	if item.Status != models.CatalogImportItemStatusValid {
		t.Fatalf(
			"release should remain VALID, got %s",
			item.Status,
		)
	}

	if string(item.ValidationIssues) != "[]" {
		t.Fatalf(
			"release should have no attributed issues, got %s",
			item.ValidationIssues,
		)
	}

	if repo.saveInput.ErrorSummary == nil {
		t.Fatal(
			"expected package-level error summary",
		)
	}
}

func TestAdminCatalogPersistPreflightRejectsExecutionStates(
	t *testing.T,
) {
	states := []models.CatalogImportStatus{
		models.CatalogImportStatusImporting,
		models.CatalogImportStatusCompleted,
	}

	for _, state := range states {
		t.Run(string(state), func(t *testing.T) {
			repo := &fakeAdminCatalogImportRepository{
				getResult: models.CatalogImport{
					ID:     44,
					Status: state,
				},
			}

			service := NewAdminCatalogService(repo)

			_, err :=
				service.PersistCatalogPackagePreflight(
					context.Background(),
					10,
					44,
					CatalogPackagePreflight{
						Valid: false,
					},
					nil,
				)

			if err == nil {
				t.Fatalf(
					"expected %s to reject re-preflight",
					state,
				)
			}

			if repo.saveCalled {
				t.Fatal(
					"repository save must not run",
				)
			}
		})
	}
}

func TestAdminCatalogPersistPreflightTranslatesMissingImport(
	t *testing.T,
) {
	repo := &fakeAdminCatalogImportRepository{
		getErr: repository.ErrCatalogImportNotFound,
	}

	service := NewAdminCatalogService(repo)

	_, err :=
		service.PersistCatalogPackagePreflight(
			context.Background(),
			10,
			999,
			CatalogPackagePreflight{},
			nil,
		)

	if !errors.Is(
		err,
		ErrAdminCatalogImportNotFound,
	) {
		t.Fatalf(
			"expected ErrAdminCatalogImportNotFound, got %v",
			err,
		)
	}
}

func TestAdminCatalogRollbackDraftRelease(t *testing.T) {
	t.Run("success forwards identity and returns assets", func(t *testing.T) {
		repo := &fakeAdminCatalogImportRepository{
			rollbackResult: repository.CatalogReleaseRollbackAssets{
				CoverImagePublicID: "music/releases/artwork/cover-123",
				AudioPublicIDs: []string{
					"music/releases/audio/track-1",
					"music/releases/audio/track-2",
				},
			},
		}

		service := NewAdminCatalogService(repo)

		assets, err := service.RollbackDraftRelease(
			context.Background(),
			91,
			4,
			301,
		)
		if err != nil {
			t.Fatalf("unexpected rollback error: %v", err)
		}

		if !repo.rollbackCalled {
			t.Fatal("expected repository rollback call")
		}

		if repo.rollbackActorUserID != 91 {
			t.Fatalf(
				"expected actor user id 91, got %d",
				repo.rollbackActorUserID,
			)
		}

		if repo.rollbackArtistID != 4 {
			t.Fatalf(
				"expected artist id 4, got %d",
				repo.rollbackArtistID,
			)
		}

		if repo.rollbackReleaseID != 301 {
			t.Fatalf(
				"expected release id 301, got %d",
				repo.rollbackReleaseID,
			)
		}

		if assets.CoverImagePublicID !=
			"music/releases/artwork/cover-123" {
			t.Fatalf(
				"unexpected cover public id %q",
				assets.CoverImagePublicID,
			)
		}

		if len(assets.AudioPublicIDs) != 2 {
			t.Fatalf(
				"expected 2 audio assets, got %d",
				len(assets.AudioPublicIDs),
			)
		}

		if assets.AudioPublicIDs[0] !=
			"music/releases/audio/track-1" ||
			assets.AudioPublicIDs[1] !=
				"music/releases/audio/track-2" {
			t.Fatalf(
				"unexpected audio assets: %#v",
				assets.AudioPublicIDs,
			)
		}
	})

	t.Run("actor required", func(t *testing.T) {
		repo := &fakeAdminCatalogImportRepository{}
		service := NewAdminCatalogService(repo)

		_, err := service.RollbackDraftRelease(
			context.Background(),
			0,
			4,
			301,
		)

		if !errors.Is(err, ErrAdminInsufficientPrivilege) {
			t.Fatalf(
				"expected ErrAdminInsufficientPrivilege, got %v",
				err,
			)
		}

		if repo.rollbackCalled {
			t.Fatal(
				"repository must not be called for invalid actor",
			)
		}
	})

	t.Run("artist required", func(t *testing.T) {
		repo := &fakeAdminCatalogImportRepository{}
		service := NewAdminCatalogService(repo)

		_, err := service.RollbackDraftRelease(
			context.Background(),
			91,
			0,
			301,
		)

		if !errors.Is(err, ErrAdminCatalogArtistRequired) {
			t.Fatalf(
				"expected ErrAdminCatalogArtistRequired, got %v",
				err,
			)
		}

		if repo.rollbackCalled {
			t.Fatal(
				"repository must not be called for invalid artist",
			)
		}
	})

	t.Run("release required", func(t *testing.T) {
		repo := &fakeAdminCatalogImportRepository{}
		service := NewAdminCatalogService(repo)

		_, err := service.RollbackDraftRelease(
			context.Background(),
			91,
			4,
			0,
		)

		if !errors.Is(err, ErrAdminCatalogReleaseNotFound) {
			t.Fatalf(
				"expected ErrAdminCatalogReleaseNotFound, got %v",
				err,
			)
		}

		if repo.rollbackCalled {
			t.Fatal(
				"repository must not be called for invalid release",
			)
		}
	})

	t.Run("repository error propagates", func(t *testing.T) {
		repositoryErr := errors.New(
			"catalog rollback database failure",
		)

		repo := &fakeAdminCatalogImportRepository{
			rollbackErr: repositoryErr,
		}

		service := NewAdminCatalogService(repo)

		_, err := service.RollbackDraftRelease(
			context.Background(),
			91,
			4,
			301,
		)

		if !errors.Is(err, repositoryErr) {
			t.Fatalf(
				"expected repository error, got %v",
				err,
			)
		}

		if !repo.rollbackCalled {
			t.Fatal(
				"expected repository rollback attempt",
			)
		}
	})
}
