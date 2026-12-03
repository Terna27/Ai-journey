package services

import (
	"context"
	"errors"
	"fmt"
	"io"
	"strings"

	"music-api/internal/models"
	"music-api/internal/repository"
)

const (
	catalogImportArtworkFolder = "music/releases/artwork"
	catalogImportAudioFolder   = "music/releases/audio"
)

var (
	ErrCatalogImportExecutorUnavailable = errors.New(
		"catalog import executor dependencies are unavailable",
	)

	ErrCatalogImportExecutionInvariant = errors.New(
		"catalog import execution invariant violated",
	)
)

// CatalogImportFatalExecutionError marks an execution failure after which the
// coordinator cannot safely continue processing additional releases.
//
// Examples include failed database compensation and execution invariants. An
// ordinary per-release media/catalog failure is not fatal when its partial
// release was compensated successfully.
type CatalogImportFatalExecutionError struct {
	Err error
}

func (e *CatalogImportFatalExecutionError) Error() string {
	if e == nil || e.Err == nil {
		return "fatal catalog import execution failure"
	}

	return e.Err.Error()
}

func (e *CatalogImportFatalExecutionError) Unwrap() error {
	if e == nil {
		return nil
	}

	return e.Err
}

func catalogImportFatal(err error) error {
	if err == nil {
		return nil
	}

	return &CatalogImportFatalExecutionError{
		Err: err,
	}
}

func isCatalogImportFatal(err error) bool {
	var fatal *CatalogImportFatalExecutionError

	return errors.As(err, &fatal)
}

// CatalogImportExecutionRepository is the narrow persistence boundary required
// by the bulk-import executor.
//
// It deliberately contains only execution-state operations. Package staging,
// preflight persistence, HTTP concerns, and unrelated admin mutations do not
// belong to this contract.
type CatalogImportExecutionRepository interface {
	GetCatalogImport(
		ctx context.Context,
		importID int64,
	) (models.CatalogImport, error)

	ListCatalogImportItems(
		ctx context.Context,
		importID int64,
	) ([]models.CatalogImportItem, error)

	BeginCatalogImportExecution(
		ctx context.Context,
		input repository.BeginCatalogImportExecutionInput,
	) (models.CatalogImport, error)

	BeginCatalogImportItem(
		ctx context.Context,
		input repository.BeginCatalogImportItemInput,
	) (models.CatalogImportItem, error)

	CompleteCatalogImportItem(
		ctx context.Context,
		input repository.CompleteCatalogImportItemInput,
	) (models.CatalogImportItem, error)

	FailCatalogImportItem(
		ctx context.Context,
		input repository.FailCatalogImportItemInput,
	) (models.CatalogImportItem, error)

	FinishCatalogImportExecution(
		ctx context.Context,
		input repository.FinishCatalogImportExecutionInput,
	) (models.CatalogImport, error)
}

// CatalogImportCatalogService is the narrow catalog-mutation boundary used by
// the executor.
//
// The executor creates catalog entities through the existing professional
// catalog service rather than bypassing validation/audit rules by talking
// directly to PostgreSQL.
type CatalogImportCatalogService interface {
	CreateRelease(
		ctx context.Context,
		actorUserID int,
		in AdminCreateReleaseInput,
	) (AdminCatalogReleaseResult, error)

	UpdateReleaseArtwork(
		ctx context.Context,
		actorUserID int,
		in AdminUpdateReleaseArtworkInput,
	) (AdminCatalogArtworkResult, error)

	CreateTrack(
		ctx context.Context,
		actorUserID int,
		in AdminCreateTrackInput,
	) (models.Music, error)

	RollbackDraftRelease(
		ctx context.Context,
		actorUserID int,
		artistID int,
		releaseID int,
	) (repository.CatalogReleaseRollbackAssets, error)
}

// CatalogImportMediaStore is the narrow managed-media boundary required by
// catalog execution.
//
// CloudinaryService satisfies this interface. Tests can use deterministic
// in-memory fakes without making network calls.
type CatalogImportMediaStore interface {
	UploadImage(
		ctx context.Context,
		file io.Reader,
		filename string,
		folder string,
	) (CloudinaryUploadResult, error)

	UploadAudio(
		ctx context.Context,
		file io.Reader,
		filename string,
		folder string,
	) (CloudinaryUploadResult, error)

	DeleteAsset(
		ctx context.Context,
		publicID string,
		resourceType string,
	) error
}

// AdminCatalogImportExecutor coordinates execution of a verified professional
// catalog delivery.
//
// It owns orchestration only:
//   - package integrity and archive access remain separate boundaries;
//   - catalog mutations go through CatalogImportCatalogService;
//   - durable import state goes through CatalogImportExecutionRepository;
//   - managed media goes through CatalogImportMediaStore.
//
// The executor never publishes releases. Successfully imported releases remain
// unpublished/DRAFT until the existing explicit publication workflow is used.
type AdminCatalogImportExecutor struct {
	repo      CatalogImportExecutionRepository
	catalog   CatalogImportCatalogService
	media     CatalogImportMediaStore
	storage   PrivateObjectStorage
	dataSaver *DataSaverAudioService
}

// SetDataSaverService attaches an optional async Data Saver generator for imported tracks.
func (e *AdminCatalogImportExecutor) SetDataSaverService(svc *DataSaverAudioService) {
	if e != nil {
		e.dataSaver = svc
	}
}

func NewAdminCatalogImportExecutor(
	repo CatalogImportExecutionRepository,
	catalog CatalogImportCatalogService,
	media CatalogImportMediaStore,
	storage PrivateObjectStorage,
) *AdminCatalogImportExecutor {
	return &AdminCatalogImportExecutor{
		repo:    repo,
		catalog: catalog,
		media:   media,
		storage: storage,
	}
}

// Compile-time production wiring checks.
//
// These assertions ensure future signature changes cannot silently make the
// real infrastructure incompatible with the executor boundaries.
var _ CatalogImportExecutionRepository = (*repository.AdminCatalogRepository)(nil)
var _ CatalogImportCatalogService = (*AdminCatalogService)(nil)
var _ CatalogImportMediaStore = (*CloudinaryService)(nil)

// CatalogImportReleaseResult describes one completely imported release.
//
// A successful result means the release metadata, artwork, and every declared
// track were persisted. It does not mean the release was published.
type CatalogImportReleaseResult struct {
	Release        models.Release
	ImportedTracks int
}

// importCatalogRelease imports exactly one normalized manifest release.
//
// The caller must provide a verified archive. Once the release row is created,
// every later failure is compensated through RollbackDraftRelease. Assets that
// were uploaded remotely but never persisted are cleaned directly because the
// database rollback cannot discover them.
func (
	e *AdminCatalogImportExecutor,
) importCatalogRelease(
	ctx context.Context,
	actorUserID int,
	artistID int,
	archive *VerifiedCatalogImportArchive,
	manifestRelease models.CatalogManifestRelease,
) (CatalogImportReleaseResult, error) {
	if e == nil ||
		e.catalog == nil ||
		e.media == nil {
		return CatalogImportReleaseResult{},
			ErrCatalogImportExecutorUnavailable
	}

	if actorUserID <= 0 {
		return CatalogImportReleaseResult{},
			ErrAdminInsufficientPrivilege
	}

	if artistID <= 0 {
		return CatalogImportReleaseResult{},
			ErrAdminCatalogArtistRequired
	}

	if archive == nil {
		return CatalogImportReleaseResult{},
			ErrAdminCatalogImportArchiveInvalid
	}

	if manifestRelease.ReleaseKey == "" {
		return CatalogImportReleaseResult{},
			ErrAdminCatalogImportReleaseNotFound
	}

	created, err := e.catalog.CreateRelease(
		ctx,
		actorUserID,
		AdminCreateReleaseInput{
			ArtistID:    artistID,
			Title:       manifestRelease.Title,
			ReleaseType: manifestRelease.ReleaseType,
			Description: manifestRelease.Description,
			ReleaseDate: manifestRelease.ReleaseDate,
		},
	)
	if err != nil {
		return CatalogImportReleaseResult{},
			fmt.Errorf(
				"create catalog release %q: %w",
				manifestRelease.ReleaseKey,
				err,
			)
	}

	releaseID := created.Release.ID

	if releaseID <= 0 {
		return CatalogImportReleaseResult{},
			catalogImportFatal(
				fmt.Errorf(
					"%w: catalog service returned invalid release id for %q",
					ErrCatalogImportExecutionInvariant,
					manifestRelease.ReleaseKey,
				),
			)
	}

	fail := func(cause error) (CatalogImportReleaseResult, error) {
		if rollbackErr := e.compensateCatalogRelease(
			ctx,
			actorUserID,
			artistID,
			releaseID,
		); rollbackErr != nil {
			return CatalogImportReleaseResult{},
				catalogImportFatal(
					errors.Join(
						cause,
						fmt.Errorf(
							"catalog release compensation failed: %w",
							rollbackErr,
						),
					),
				)
		}

		return CatalogImportReleaseResult{}, cause
	}

	artworkEntry, err := archive.OpenMediaEntry(
		manifestRelease.ArtworkFilename,
	)
	if err != nil {
		return fail(
			fmt.Errorf(
				"open artwork for release %q: %w",
				manifestRelease.ReleaseKey,
				err,
			),
		)
	}

	preparedArtwork, prepareErr :=
		PrepareCatalogArtwork(
			manifestRelease.ArtworkFilename,
			artworkEntry.SizeBytes,
			artworkEntry.Reader,
		)

	sourceCloseErr := artworkEntry.Reader.Close()

	if prepareErr != nil {
		if sourceCloseErr != nil {
			prepareErr = errors.Join(
				prepareErr,
				fmt.Errorf(
					"close artwork source stream: %w",
					sourceCloseErr,
				),
			)
		}

		return fail(
			fmt.Errorf(
				"validate artwork for release %q: %w",
				manifestRelease.ReleaseKey,
				prepareErr,
			),
		)
	}

	if sourceCloseErr != nil {
		preparedCloseErr :=
			preparedArtwork.Close()

		cause := fmt.Errorf(
			"close artwork source stream for release %q: %w",
			manifestRelease.ReleaseKey,
			sourceCloseErr,
		)

		if preparedCloseErr != nil {
			cause = errors.Join(
				cause,
				preparedCloseErr,
			)
		}

		return fail(cause)
	}

	artworkUpload, uploadErr := e.media.UploadImage(
		ctx,
		preparedArtwork.File,
		manifestRelease.ArtworkFilename,
		catalogImportArtworkFolder,
	)

	closeErr := preparedArtwork.Close()

	if uploadErr != nil {
		if closeErr != nil {
			uploadErr = errors.Join(
				uploadErr,
				fmt.Errorf(
					"close artwork stream: %w",
					closeErr,
				),
			)
		}

		return fail(
			fmt.Errorf(
				"upload artwork for release %q: %w",
				manifestRelease.ReleaseKey,
				uploadErr,
			),
		)
	}

	if closeErr != nil {
		cleanupErr := e.media.DeleteAsset(
			context.WithoutCancel(ctx),
			artworkUpload.PublicID,
			"image",
		)

		cause := fmt.Errorf(
			"close artwork stream for release %q: %w",
			manifestRelease.ReleaseKey,
			closeErr,
		)

		if cleanupErr != nil {
			cause = errors.Join(
				cause,
				fmt.Errorf(
					"delete unpersisted artwork %q: %w",
					artworkUpload.PublicID,
					cleanupErr,
				),
			)
		}

		return fail(cause)
	}

	_, err = e.catalog.UpdateReleaseArtwork(
		ctx,
		actorUserID,
		AdminUpdateReleaseArtworkInput{
			ReleaseID:          releaseID,
			CoverImageURL:      artworkUpload.URL,
			CoverImagePublicID: artworkUpload.PublicID,
		},
	)
	if err != nil {
		cleanupErr := e.media.DeleteAsset(
			context.WithoutCancel(ctx),
			artworkUpload.PublicID,
			"image",
		)

		cause := fmt.Errorf(
			"persist artwork for release %q: %w",
			manifestRelease.ReleaseKey,
			err,
		)

		if cleanupErr != nil {
			cause = errors.Join(
				cause,
				fmt.Errorf(
					"delete unpersisted artwork %q: %w",
					artworkUpload.PublicID,
					cleanupErr,
				),
			)
		}

		return fail(cause)
	}

	importedTracks := 0
	createdTrackIDs := make([]int, 0, len(manifestRelease.Tracks))

	for _, manifestTrack := range manifestRelease.Tracks {
		audioEntry, openErr := archive.OpenMediaEntry(
			manifestTrack.AudioFilename,
		)
		if openErr != nil {
			return fail(
				fmt.Errorf(
					"open track %d audio for release %q: %w",
					manifestTrack.TrackNumber,
					manifestRelease.ReleaseKey,
					openErr,
				),
			)
		}

		validatedAudio, validationErr :=
			ValidateCatalogAudioStream(
				manifestTrack.AudioFilename,
				audioEntry.SizeBytes,
				audioEntry.Reader,
			)
		if validationErr != nil {
			closeErr := audioEntry.Reader.Close()

			cause := fmt.Errorf(
				"validate track %d audio for release %q: %w",
				manifestTrack.TrackNumber,
				manifestRelease.ReleaseKey,
				validationErr,
			)

			if closeErr != nil {
				cause = errors.Join(
					cause,
					fmt.Errorf(
						"close invalid track %d audio stream: %w",
						manifestTrack.TrackNumber,
						closeErr,
					),
				)
			}

			return fail(cause)
		}

		audioUpload, uploadErr := e.media.UploadAudio(
			ctx,
			validatedAudio.Reader,
			manifestTrack.AudioFilename,
			catalogImportAudioFolder,
		)

		closeErr := audioEntry.Reader.Close()

		if uploadErr != nil {
			if closeErr != nil {
				uploadErr = errors.Join(
					uploadErr,
					fmt.Errorf(
						"close track %d audio stream: %w",
						manifestTrack.TrackNumber,
						closeErr,
					),
				)
			}

			return fail(
				fmt.Errorf(
					"upload track %d audio for release %q: %w",
					manifestTrack.TrackNumber,
					manifestRelease.ReleaseKey,
					uploadErr,
				),
			)
		}

		if closeErr != nil {
			cleanupErr := e.media.DeleteAsset(
				context.WithoutCancel(ctx),
				audioUpload.PublicID,
				"video",
			)

			cause := fmt.Errorf(
				"close track %d audio stream for release %q: %w",
				manifestTrack.TrackNumber,
				manifestRelease.ReleaseKey,
				closeErr,
			)

			if cleanupErr != nil {
				cause = errors.Join(
					cause,
					fmt.Errorf(
						"delete unpersisted audio %q: %w",
						audioUpload.PublicID,
						cleanupErr,
					),
				)
			}

			return fail(cause)
		}

		createdTrack, err := e.catalog.CreateTrack(
			ctx,
			actorUserID,
			AdminCreateTrackInput{
				ReleaseID:     releaseID,
				SongTitle:     manifestTrack.Title,
				Genre:         manifestTrack.Genre,
				TrackNumber:   manifestTrack.TrackNumber,
				AudioURL:      audioUpload.URL,
				AudioPublicID: audioUpload.PublicID,
				AudioKey:      manifestTrack.AudioKey,
			},
		)
		if err != nil {
			cleanupErr := e.media.DeleteAsset(
				context.WithoutCancel(ctx),
				audioUpload.PublicID,
				"video",
			)

			cause := fmt.Errorf(
				"persist track %d for release %q: %w",
				manifestTrack.TrackNumber,
				manifestRelease.ReleaseKey,
				err,
			)

			if cleanupErr != nil {
				cause = errors.Join(
					cause,
					fmt.Errorf(
						"delete unpersisted audio %q: %w",
						audioUpload.PublicID,
						cleanupErr,
					),
				)
			}

			return fail(cause)
		}

		createdTrackIDs = append(createdTrackIDs, createdTrack.ID)
		importedTracks++
	}

	if e.dataSaver != nil {
		for _, trackID := range createdTrackIDs {
			e.dataSaver.ScheduleTrack(trackID)
		}
	}

	return CatalogImportReleaseResult{
		Release:        created.Release,
		ImportedTracks: importedTracks,
	}, nil
}

// compensateCatalogRelease removes the database representation first and only
// then removes managed remote assets returned by the committed rollback.
//
// This ordering prevents PostgreSQL rows from pointing at Cloudinary objects
// that have already been destroyed.
func (
	e *AdminCatalogImportExecutor,
) compensateCatalogRelease(
	ctx context.Context,
	actorUserID int,
	artistID int,
	releaseID int,
) error {
	assets, err := e.catalog.RollbackDraftRelease(
		context.WithoutCancel(ctx),
		actorUserID,
		artistID,
		releaseID,
	)
	if err != nil {
		return err
	}

	cleanupCtx := context.WithoutCancel(ctx)

	var cleanupErrs []error

	if assets.CoverImagePublicID != "" {
		if err := e.media.DeleteAsset(
			cleanupCtx,
			assets.CoverImagePublicID,
			"image",
		); err != nil {
			cleanupErrs = append(
				cleanupErrs,
				fmt.Errorf(
					"delete rolled-back artwork %q: %w",
					assets.CoverImagePublicID,
					err,
				),
			)
		}
	}

	for _, publicID := range assets.AudioPublicIDs {
		if publicID == "" {
			continue
		}

		if err := e.media.DeleteAsset(
			cleanupCtx,
			publicID,
			"video",
		); err != nil {
			cleanupErrs = append(
				cleanupErrs,
				fmt.Errorf(
					"delete rolled-back audio %q: %w",
					publicID,
					err,
				),
			)
		}
	}

	return errors.Join(cleanupErrs...)
}

// ExecuteCatalogImportInput identifies one READY import and the privileged
// actor executing it.
type ExecuteCatalogImportInput struct {
	ImportID    int64
	ActorUserID int
}

// ExecuteCatalogImport executes every persisted release item represented by a
// verified professional catalog delivery.
//
// Safety ordering:
//  1. load the READY import;
//  2. verify the staged package and rebuild the verified archive;
//  3. verify exact persisted-item <-> manifest-release correspondence;
//  4. atomically claim READY -> IMPORTING;
//  5. execute each release;
//  6. cleanly compensated release failures become FAILED items and processing
//     continues;
//  7. state-machine, invariant, or failed-compensation errors abort execution;
//  8. after all items are terminal, finish the durable import.
//
// This method never publishes releases.
func (
	e *AdminCatalogImportExecutor,
) ExecuteCatalogImport(
	ctx context.Context,
	input ExecuteCatalogImportInput,
) (models.CatalogImport, error) {
	if e == nil ||
		e.repo == nil ||
		e.catalog == nil ||
		e.media == nil ||
		e.storage == nil {
		return models.CatalogImport{},
			ErrCatalogImportExecutorUnavailable
	}

	if input.ImportID <= 0 {
		return models.CatalogImport{},
			fmt.Errorf(
				"%w: import id must be positive",
				ErrCatalogImportExecutionInvariant,
			)
	}

	if input.ActorUserID <= 0 {
		return models.CatalogImport{},
			ErrAdminInsufficientPrivilege
	}

	catalogImport, err := e.repo.GetCatalogImport(
		ctx,
		input.ImportID,
	)
	if err != nil {
		return models.CatalogImport{},
			fmt.Errorf(
				"load catalog import %d: %w",
				input.ImportID,
				err,
			)
	}

	if catalogImport.Status !=
		models.CatalogImportStatusReady {
		return models.CatalogImport{},
			fmt.Errorf(
				"%w: import %d must be READY, got %s",
				repository.ErrCatalogImportStateConflict,
				input.ImportID,
				catalogImport.Status,
			)
	}

	verifiedPackage, err :=
		OpenVerifiedCatalogImportPackage(
			ctx,
			OpenVerifiedCatalogImportPackageInput{
				Import: catalogImport,
			},
			e.storage,
		)
	if err != nil {
		return models.CatalogImport{},
			fmt.Errorf(
				"verify catalog import %d package: %w",
				input.ImportID,
				err,
			)
	}
	defer verifiedPackage.Close()

	archive, err :=
		OpenVerifiedCatalogImportArchive(
			verifiedPackage,
		)
	if err != nil {
		return models.CatalogImport{},
			fmt.Errorf(
				"open catalog import %d archive: %w",
				input.ImportID,
				err,
			)
	}

	items, err := e.repo.ListCatalogImportItems(
		ctx,
		input.ImportID,
	)
	if err != nil {
		return models.CatalogImport{},
			fmt.Errorf(
				"list catalog import %d items: %w",
				input.ImportID,
				err,
			)
	}

	manifest := archive.Manifest()

	if err := validateCatalogImportExecutionMapping(
		catalogImport,
		items,
		manifest,
	); err != nil {
		return models.CatalogImport{}, err
	}

	_, err = e.repo.BeginCatalogImportExecution(
		ctx,
		repository.BeginCatalogImportExecutionInput{
			ImportID:    input.ImportID,
			ActorUserID: input.ActorUserID,
		},
	)
	if err != nil {
		return models.CatalogImport{},
			fmt.Errorf(
				"begin catalog import %d execution: %w",
				input.ImportID,
				err,
			)
	}

	var itemFailures []string

	for _, item := range items {
		manifestRelease, releaseErr :=
			archive.Release(
				item.ManifestReleaseKey,
			)
		if releaseErr != nil {
			return models.CatalogImport{},
				catalogImportFatal(
					fmt.Errorf(
						"%w: release %q disappeared from verified archive: %v",
						ErrCatalogImportExecutionInvariant,
						item.ManifestReleaseKey,
						releaseErr,
					),
				)
		}

		_, err = e.repo.BeginCatalogImportItem(
			ctx,
			repository.BeginCatalogImportItemInput{
				ImportID: input.ImportID,
				ItemID:   item.ID,
			},
		)
		if err != nil {
			return models.CatalogImport{},
				fmt.Errorf(
					"begin catalog import %d item %d: %w",
					input.ImportID,
					item.ID,
					err,
				)
		}

		result, releaseErr :=
			e.importCatalogRelease(
				ctx,
				input.ActorUserID,
				catalogImport.ArtistID,
				archive,
				manifestRelease,
			)

		if releaseErr != nil {
			if isCatalogImportFatal(releaseErr) {
				return models.CatalogImport{},
					releaseErr
			}

			message := catalogImportExecutionErrorMessage(
				releaseErr,
			)

			_, failErr :=
				e.repo.FailCatalogImportItem(
					ctx,
					repository.FailCatalogImportItemInput{
						ImportID:     input.ImportID,
						ItemID:       item.ID,
						ErrorMessage: message,
					},
				)
			if failErr != nil {
				return models.CatalogImport{},
					errors.Join(
						releaseErr,
						fmt.Errorf(
							"persist failure for catalog import %d item %d: %w",
							input.ImportID,
							item.ID,
							failErr,
						),
					)
			}

			itemFailures = append(
				itemFailures,
				fmt.Sprintf(
					"%s: %s",
					item.ManifestReleaseKey,
					message,
				),
			)

			continue
		}

		if result.Release.ID <= 0 ||
			result.ImportedTracks !=
				item.ExpectedTrackCount {
			invariantErr := fmt.Errorf(
				"%w: item %d expected %d imported tracks, got %d",
				ErrCatalogImportExecutionInvariant,
				item.ID,
				item.ExpectedTrackCount,
				result.ImportedTracks,
			)

			compensationErr :=
				e.compensateCatalogRelease(
					ctx,
					input.ActorUserID,
					catalogImport.ArtistID,
					result.Release.ID,
				)

			if compensationErr != nil {
				return models.CatalogImport{},
					catalogImportFatal(
						errors.Join(
							invariantErr,
							fmt.Errorf(
								"catalog release compensation failed: %w",
								compensationErr,
							),
						),
					)
			}

			return models.CatalogImport{},
				catalogImportFatal(invariantErr)
		}

		_, err =
			e.repo.CompleteCatalogImportItem(
				ctx,
				repository.CompleteCatalogImportItemInput{
					ImportID:           input.ImportID,
					ItemID:             item.ID,
					ReleaseID:          result.Release.ID,
					ImportedTrackCount: result.ImportedTracks,
				},
			)
		if err != nil {
			compensationErr :=
				e.compensateCatalogRelease(
					ctx,
					input.ActorUserID,
					catalogImport.ArtistID,
					result.Release.ID,
				)

			if compensationErr != nil {
				return models.CatalogImport{},
					catalogImportFatal(
						errors.Join(
							fmt.Errorf(
								"complete catalog import %d item %d: %w",
								input.ImportID,
								item.ID,
								err,
							),
							fmt.Errorf(
								"catalog release compensation failed: %w",
								compensationErr,
							),
						),
					)
			}

			return models.CatalogImport{},
				catalogImportFatal(
					fmt.Errorf(
						"complete catalog import %d item %d after compensated release: %w",
						input.ImportID,
						item.ID,
						err,
					),
				)
		}
	}

	var errorSummary *string

	if len(itemFailures) > 0 {
		summary := strings.Join(
			itemFailures,
			"; ",
		)

		errorSummary = &summary
	}

	finished, err :=
		e.repo.FinishCatalogImportExecution(
			ctx,
			repository.FinishCatalogImportExecutionInput{
				ImportID:     input.ImportID,
				ActorUserID:  input.ActorUserID,
				ErrorSummary: errorSummary,
			},
		)
	if err != nil {
		return models.CatalogImport{},
			fmt.Errorf(
				"finish catalog import %d execution: %w",
				input.ImportID,
				err,
			)
	}

	return finished, nil
}

func validateCatalogImportExecutionMapping(
	catalogImport models.CatalogImport,
	items []models.CatalogImportItem,
	manifest models.CatalogManifest,
) error {
	if len(items) == 0 ||
		len(manifest.Releases) == 0 {
		return fmt.Errorf(
			"%w: import %d has no executable releases",
			ErrCatalogImportExecutionInvariant,
			catalogImport.ID,
		)
	}

	if len(items) != len(manifest.Releases) {
		return fmt.Errorf(
			"%w: import %d has %d persisted items but %d manifest releases",
			ErrCatalogImportExecutionInvariant,
			catalogImport.ID,
			len(items),
			len(manifest.Releases),
		)
	}

	releases := make(
		map[string]models.CatalogManifestRelease,
		len(manifest.Releases),
	)

	for _, release := range manifest.Releases {
		if release.ReleaseKey == "" {
			return fmt.Errorf(
				"%w: manifest contains empty release key",
				ErrCatalogImportExecutionInvariant,
			)
		}

		if _, exists := releases[release.ReleaseKey]; exists {
			return fmt.Errorf(
				"%w: duplicate manifest release key %q",
				ErrCatalogImportExecutionInvariant,
				release.ReleaseKey,
			)
		}

		releases[release.ReleaseKey] = release
	}

	seenItems := make(map[string]struct{}, len(items))

	totalTracks := 0

	for _, item := range items {
		if item.ID <= 0 ||
			item.ImportID != catalogImport.ID ||
			item.Status !=
				models.CatalogImportItemStatusValid {
			return fmt.Errorf(
				"%w: persisted item %d is not executable",
				ErrCatalogImportExecutionInvariant,
				item.ID,
			)
		}

		if _, exists :=
			seenItems[item.ManifestReleaseKey]; exists {
			return fmt.Errorf(
				"%w: duplicate persisted release key %q",
				ErrCatalogImportExecutionInvariant,
				item.ManifestReleaseKey,
			)
		}

		seenItems[item.ManifestReleaseKey] =
			struct{}{}

		release, exists :=
			releases[item.ManifestReleaseKey]
		if !exists {
			return fmt.Errorf(
				"%w: persisted release key %q is absent from manifest",
				ErrCatalogImportExecutionInvariant,
				item.ManifestReleaseKey,
			)
		}

		if item.ReleaseTitle != release.Title ||
			item.ReleaseType != release.ReleaseType ||
			item.ExpectedTrackCount !=
				len(release.Tracks) {
			return fmt.Errorf(
				"%w: persisted metadata for release %q does not match verified manifest",
				ErrCatalogImportExecutionInvariant,
				item.ManifestReleaseKey,
			)
		}

		totalTracks += len(release.Tracks)
	}

	if catalogImport.TotalReleases != len(items) {
		return fmt.Errorf(
			"%w: import %d expected %d releases but execution found %d",
			ErrCatalogImportExecutionInvariant,
			catalogImport.ID,
			catalogImport.TotalReleases,
			len(items),
		)
	}

	if catalogImport.TotalTracks != totalTracks {
		return fmt.Errorf(
			"%w: import %d expected %d tracks but execution found %d",
			ErrCatalogImportExecutionInvariant,
			catalogImport.ID,
			catalogImport.TotalTracks,
			totalTracks,
		)
	}

	return nil
}

func catalogImportExecutionErrorMessage(
	err error,
) string {
	if err == nil {
		return "catalog release import failed"
	}

	message := strings.TrimSpace(err.Error())

	const maxLength = 2000

	if len(message) > maxLength {
		message = message[:maxLength]
	}

	if message == "" {
		return "catalog release import failed"
	}

	return message
}
