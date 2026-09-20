package services

import (
	"context"
	"errors"
	"strings"
	"time"

	"music-api/internal/models"
	"music-api/internal/repository"

	"github.com/jackc/pgx/v5"
)

// AdminCatalogRepository defines the persistence operations required by
// privileged catalog ingestion.
//
// This interface is intentionally separate from the normal artist-facing
// MusicRepository and ReleaseRepository. Admin catalog ingestion acts on
// behalf of another artist and therefore has different authorization and
// audit requirements.
type AdminCatalogRepository interface {
	GetArtistForCatalog(
		ctx context.Context,
		artistID int,
	) (models.Artist, error)

	UpdateArtistMediaForCatalog(
		ctx context.Context,
		actorUserID int,
		artistID int,
		update repository.AdminCatalogArtistMediaUpdate,
	) (
		models.Artist,
		repository.AdminCatalogPreviousArtistMedia,
		error,
	)

	CreateReleaseForCatalog(
		ctx context.Context,
		actorUserID int,
		release models.Release,
	) (models.Release, error)

	UpdateReleaseArtworkForCatalog(
		ctx context.Context,
		actorUserID int,
		releaseID int,
		coverImageURL string,
		coverImagePublicID string,
	) (models.Release, string, error)

	CreateTrackForCatalog(
		ctx context.Context,
		actorUserID int,
		releaseID int,
		trackNumber int,
		music models.Music,
	) (models.Music, error)

	GetReleaseDetailsForCatalog(
		ctx context.Context,
		releaseID int,
	) (models.ReleaseDetails, error)

	PublishReleaseForCatalog(
		ctx context.Context,
		actorUserID int,
		releaseID int,
	) (models.Release, models.CatalogReleaseValidation, error)

	RollbackDraftReleaseForCatalog(
		ctx context.Context,
		actorUserID int,
		artistID int,
		releaseID int,
	) (repository.CatalogReleaseRollbackAssets, error)

	CreateCatalogImport(
		ctx context.Context,
		input repository.CreateCatalogImportInput,
	) (models.CatalogImport, error)

	GetCatalogImport(
		ctx context.Context,
		importID int64,
	) (models.CatalogImport, error)

	SaveCatalogImportPreflight(
		ctx context.Context,
		input repository.SaveCatalogImportPreflightInput,
	) (models.CatalogImport, error)

	ListCatalogImportItems(
		ctx context.Context,
		importID int64,
	) ([]models.CatalogImportItem, error)
}

// AdminCatalogService owns privileged catalog-ingestion business rules.
type AdminCatalogService struct {
	repo AdminCatalogRepository
}

// NewAdminCatalogService creates the privileged catalog service.
func NewAdminCatalogService(
	repo AdminCatalogRepository,
) *AdminCatalogService {
	return &AdminCatalogService{
		repo: repo,
	}
}

// AdminCreateReleaseInput is the release metadata accepted from a
// SUPER_ADMIN.
//
// ArtistName is deliberately absent. The canonical artist name must always
// come from the artists table by ArtistID.
type AdminCreateReleaseInput struct {
	ArtistID int

	Title string

	ReleaseType models.ReleaseType

	CoverImageURL string

	CoverImagePublicID string

	Description string

	ReleaseDate *time.Time
}

// AdminCatalogReleaseResult returns the canonical artist together with the
// newly created release. This is useful to the admin UI because it confirms
// exactly which artist received the catalog entry.
type AdminCatalogReleaseResult struct {
	Artist models.PublicArtist `json:"artist"`

	Release models.Release `json:"release"`
}

var (
	// ErrAdminCatalogArtistRequired means no canonical artist was selected.
	ErrAdminCatalogArtistRequired = errors.New(
		"artist_id is required",
	)

	// ErrAdminCatalogArtistNotFound intentionally avoids leaking unrelated
	// database details through the admin HTTP surface.
	ErrAdminCatalogArtistNotFound = errors.New(
		"artist not found",
	)

	ErrAdminCatalogReleaseTitleRequired = errors.New(
		"release title is required",
	)

	ErrAdminCatalogInvalidReleaseType = errors.New(
		"release_type must be SINGLE, EP, or ALBUM",
	)

	ErrAdminCatalogReleaseNotFound = errors.New(
		"release not found",
	)

	ErrAdminCatalogArtworkRequired = errors.New(
		"release artwork is required",
	)

	ErrAdminCatalogReleaseNotReady = errors.New(
		"release is not ready for publication",
	)

	ErrAdminCatalogReleaseAlreadyPublished = errors.New(
		"release is already published",
	)

	ErrAdminCatalogReleaseLocked = errors.New(
		"scheduled or live releases cannot be modified directly",
	)
)

// CreateRelease creates release metadata on behalf of an existing canonical
// artist.
//
// Authorization that the caller is SUPER_ADMIN is enforced by HTTP
// middleware. The actorUserID is still required here because every catalog
// mutation must be audit attributable.
func (s *AdminCatalogService) CreateRelease(
	ctx context.Context,
	actorUserID int,
	in AdminCreateReleaseInput,
) (AdminCatalogReleaseResult, error) {
	if actorUserID <= 0 {
		return AdminCatalogReleaseResult{},
			ErrAdminInsufficientPrivilege
	}

	if in.ArtistID <= 0 {
		return AdminCatalogReleaseResult{},
			ErrAdminCatalogArtistRequired
	}

	title := strings.TrimSpace(in.Title)

	if title == "" {
		return AdminCatalogReleaseResult{},
			ErrAdminCatalogReleaseTitleRequired
	}

	if !adminCatalogValidReleaseType(
		in.ReleaseType,
	) {
		return AdminCatalogReleaseResult{},
			ErrAdminCatalogInvalidReleaseType
	}

	artist, err := s.repo.GetArtistForCatalog(
		ctx,
		in.ArtistID,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return AdminCatalogReleaseResult{},
				ErrAdminCatalogArtistNotFound
		}

		return AdminCatalogReleaseResult{}, err
	}

	release := models.Release{
		ArtistID: artist.ID,

		Title: title,

		ReleaseType: in.ReleaseType,

		CoverImageURL: strings.TrimSpace(
			in.CoverImageURL,
		),

		CoverImagePublicID: strings.TrimSpace(
			in.CoverImagePublicID,
		),

		Description: strings.TrimSpace(
			in.Description,
		),

		ReleaseDate: in.ReleaseDate,

		IsPublished: false,
	}

	created, err := s.repo.CreateReleaseForCatalog(
		ctx,
		actorUserID,
		release,
	)
	if err != nil {
		return AdminCatalogReleaseResult{}, err
	}

	return AdminCatalogReleaseResult{
		Artist: adminCatalogPublicArtist(
			artist,
		),
		Release: created,
	}, nil
}

// AdminUpdateReleaseArtworkInput contains a newly uploaded managed artwork
// asset. The URL and public ID must come from the platform Cloudinary service;
// callers cannot submit arbitrary remote artwork URLs.
type AdminUpdateReleaseArtworkInput struct {
	ReleaseID int

	CoverImageURL string

	CoverImagePublicID string
}

// AdminCatalogArtworkResult includes the previous management ID so the HTTP
// layer can remove the replaced Cloudinary object only after the PostgreSQL
// transaction commits. It is never serialized to API clients.
type AdminCatalogArtworkResult struct {
	Release models.Release `json:"release"`

	PreviousPublicID string `json:"-"`
}

// UpdateReleaseArtwork attaches or replaces managed cover artwork for an
// existing release.
//
// The repository persists the new asset references and audit event atomically.
// External Cloudinary cleanup is coordinated by the HTTP layer because
// Cloudinary cannot participate in the PostgreSQL transaction.
func (s *AdminCatalogService) UpdateReleaseArtwork(
	ctx context.Context,
	actorUserID int,
	in AdminUpdateReleaseArtworkInput,
) (AdminCatalogArtworkResult, error) {
	if actorUserID <= 0 {
		return AdminCatalogArtworkResult{},
			ErrAdminInsufficientPrivilege
	}

	if in.ReleaseID <= 0 {
		return AdminCatalogArtworkResult{},
			ErrAdminCatalogReleaseNotFound
	}

	coverImageURL := strings.TrimSpace(
		in.CoverImageURL,
	)

	coverImagePublicID := strings.TrimSpace(
		in.CoverImagePublicID,
	)

	if coverImageURL == "" ||
		coverImagePublicID == "" {
		return AdminCatalogArtworkResult{},
			ErrAdminCatalogArtworkRequired
	}

	release, previousPublicID, err :=
		s.repo.UpdateReleaseArtworkForCatalog(
			ctx,
			actorUserID,
			in.ReleaseID,
			coverImageURL,
			coverImagePublicID,
		)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return AdminCatalogArtworkResult{},
				ErrAdminCatalogReleaseNotFound
		}

		if errors.Is(
			err,
			repository.ErrReleasePublishedLocked,
		) {
			return AdminCatalogArtworkResult{},
				ErrAdminCatalogReleaseLocked
		}

		return AdminCatalogArtworkResult{}, err
	}

	return AdminCatalogArtworkResult{
		Release: release,

		PreviousPublicID: strings.TrimSpace(
			previousPublicID,
		),
	}, nil
}

// AdminUpdateArtistMediaInput contains managed Cloudinary assets uploaded by
// the SUPER_ADMIN catalog handler.
//
// Nil assets are left unchanged. Arbitrary external URLs are never accepted
// from API clients; URL/PublicID pairs originate from the platform's
// Cloudinary service.
type AdminUpdateArtistMediaInput struct {
	ArtistID int

	ProfileImage *ArtistMediaAsset

	HeroVideo *ArtistMediaAsset

	HeroVideoPoster *ArtistMediaAsset
}

// AdminCatalogPreviousArtistMedia is intentionally not serialized. The HTTP
// layer uses these management IDs only for post-commit Cloudinary cleanup.
type AdminCatalogPreviousArtistMedia struct {
	ProfileImagePublicID    string
	HeroVideoPublicID       string
	HeroVideoPosterPublicID string
}

// AdminCatalogArtistMediaResult returns only public artist presentation data
// to the API client while retaining old Cloudinary management IDs internally.
type AdminCatalogArtistMediaResult struct {
	Artist models.PublicArtist `json:"artist"`

	Previous AdminCatalogPreviousArtistMedia `json:"-"`
}

var ErrAdminCatalogArtistMediaRequired = errors.New(
	"at least one artist media asset is required",
)

// UpdateArtistMedia replaces one or more managed presentation assets for an
// existing canonical artist.
//
// PostgreSQL persistence and the privileged audit event are atomic. External
// Cloudinary cleanup occurs only after this method succeeds.
func (s *AdminCatalogService) UpdateArtistMedia(
	ctx context.Context,
	actorUserID int,
	in AdminUpdateArtistMediaInput,
) (AdminCatalogArtistMediaResult, error) {
	if actorUserID <= 0 {
		return AdminCatalogArtistMediaResult{},
			ErrAdminInsufficientPrivilege
	}

	if in.ArtistID <= 0 {
		return AdminCatalogArtistMediaResult{},
			ErrAdminCatalogArtistRequired
	}

	if in.ProfileImage == nil &&
		in.HeroVideo == nil &&
		in.HeroVideoPoster == nil {
		return AdminCatalogArtistMediaResult{},
			ErrAdminCatalogArtistMediaRequired
	}

	validateAsset := func(
		asset *ArtistMediaAsset,
	) error {
		if asset == nil {
			return nil
		}

		return validateArtistMediaAsset(*asset)
	}

	if err := validateAsset(in.ProfileImage); err != nil {
		return AdminCatalogArtistMediaResult{}, err
	}

	if err := validateAsset(in.HeroVideo); err != nil {
		return AdminCatalogArtistMediaResult{}, err
	}

	if err := validateAsset(in.HeroVideoPoster); err != nil {
		return AdminCatalogArtistMediaResult{}, err
	}

	var update repository.AdminCatalogArtistMediaUpdate

	if in.ProfileImage != nil {
		url := strings.TrimSpace(in.ProfileImage.URL)
		publicID := strings.TrimSpace(
			in.ProfileImage.PublicID,
		)

		update.ProfileImageURL = &url
		update.ProfileImagePublicID = &publicID
	}

	if in.HeroVideo != nil {
		url := strings.TrimSpace(in.HeroVideo.URL)
		publicID := strings.TrimSpace(
			in.HeroVideo.PublicID,
		)

		update.HeroVideoURL = &url
		update.HeroVideoPublicID = &publicID
	}

	if in.HeroVideoPoster != nil {
		url := strings.TrimSpace(
			in.HeroVideoPoster.URL,
		)
		publicID := strings.TrimSpace(
			in.HeroVideoPoster.PublicID,
		)

		update.HeroVideoPosterURL = &url
		update.HeroVideoPosterPublicID = &publicID
	}

	artist, previous, err :=
		s.repo.UpdateArtistMediaForCatalog(
			ctx,
			actorUserID,
			in.ArtistID,
			update,
		)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return AdminCatalogArtistMediaResult{},
				ErrAdminCatalogArtistNotFound
		}

		return AdminCatalogArtistMediaResult{}, err
	}

	return AdminCatalogArtistMediaResult{
		Artist: adminCatalogPublicArtist(artist),

		Previous: AdminCatalogPreviousArtistMedia{
			ProfileImagePublicID: strings.TrimSpace(
				previous.ProfileImagePublicID,
			),

			HeroVideoPublicID: strings.TrimSpace(
				previous.HeroVideoPublicID,
			),

			HeroVideoPosterPublicID: strings.TrimSpace(
				previous.HeroVideoPosterPublicID,
			),
		},
	}, nil
}

func adminCatalogValidReleaseType(
	releaseType models.ReleaseType,
) bool {
	switch releaseType {
	case models.ReleaseTypeSingle,
		models.ReleaseTypeEP,
		models.ReleaseTypeAlbum:
		return true

	default:
		return false
	}
}

// adminCatalogPublicArtist deliberately projects only public presentation
// fields. Authentication data and Cloudinary management IDs never cross the
// catalog API boundary.
func adminCatalogPublicArtist(
	artist models.Artist,
) models.PublicArtist {
	return models.PublicArtist{
		ID: artist.ID,

		Name: artist.Name,

		Bio: artist.Bio,

		ProfileImageURL: artist.ProfileImageURL,

		HeroVideoURL: artist.HeroVideoURL,

		HeroVideoPosterURL: artist.HeroVideoPosterURL,

		CreatedAt: artist.CreatedAt,
	}
}

// RollbackDraftRelease compensates a partially-created catalog release.
//
// This operation is intentionally exposed through the catalog service rather
// than allowing the bulk-import coordinator to mutate repository state
// directly. PostgreSQL compensation commits first; remote media cleanup is
// performed later by the execution layer using the returned asset IDs.
func (
	s *AdminCatalogService,
) RollbackDraftRelease(
	ctx context.Context,
	actorUserID int,
	artistID int,
	releaseID int,
) (repository.CatalogReleaseRollbackAssets, error) {
	if actorUserID <= 0 {
		return repository.CatalogReleaseRollbackAssets{},
			ErrAdminInsufficientPrivilege
	}

	if artistID <= 0 {
		return repository.CatalogReleaseRollbackAssets{},
			ErrAdminCatalogArtistRequired
	}

	if releaseID <= 0 {
		return repository.CatalogReleaseRollbackAssets{},
			ErrAdminCatalogReleaseNotFound
	}

	assets, err :=
		s.repo.RollbackDraftReleaseForCatalog(
			ctx,
			actorUserID,
			artistID,
			releaseID,
		)
	if err != nil {
		return repository.CatalogReleaseRollbackAssets{}, err
	}

	return assets, nil
}
