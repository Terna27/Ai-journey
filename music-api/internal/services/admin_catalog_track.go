package services

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"music-api/internal/models"
	"music-api/internal/repository"
)

var (
	ErrAdminCatalogTrackTitleRequired = errors.New(
		"song title is required",
	)

	ErrAdminCatalogTrackGenreRequired = errors.New(
		"genre is required",
	)

	ErrAdminCatalogTrackNumberInvalid = errors.New(
		"track number must be greater than zero",
	)

	ErrAdminCatalogTrackAudioRequired = errors.New(
		"audio master is required",
	)

	ErrAdminCatalogTrackNumberConflict = errors.New(
		"track number is already used by another track in this release",
	)
)

type AdminCreateTrackInput struct {
	ReleaseID int

	SongTitle   string
	Genre       string
	TrackNumber int

	AudioURL      string
	AudioPublicID string
	AudioKey      string
}

func (s *AdminCatalogService) CreateTrack(
	ctx context.Context,
	actorUserID int,
	in AdminCreateTrackInput,
) (models.Music, error) {
	if actorUserID <= 0 {
		return models.Music{},
			ErrAdminInsufficientPrivilege
	}

	if in.ReleaseID <= 0 {
		return models.Music{},
			ErrAdminCatalogReleaseNotFound
	}

	in.SongTitle = strings.TrimSpace(
		in.SongTitle,
	)

	if in.SongTitle == "" {
		return models.Music{},
			ErrAdminCatalogTrackTitleRequired
	}

	in.Genre = strings.TrimSpace(
		in.Genre,
	)

	if in.Genre == "" {
		return models.Music{},
			ErrAdminCatalogTrackGenreRequired
	}

	if in.TrackNumber <= 0 {
		return models.Music{},
			ErrAdminCatalogTrackNumberInvalid
	}

	in.AudioURL = strings.TrimSpace(
		in.AudioURL,
	)

	in.AudioPublicID = strings.TrimSpace(
		in.AudioPublicID,
	)

	if in.AudioURL == "" ||
		in.AudioPublicID == "" {

		return models.Music{},
			ErrAdminCatalogTrackAudioRequired
	}

	music := models.Music{
		SongTitle:     in.SongTitle,
		Genre:         in.Genre,
		AudioURL:      in.AudioURL,
		AudioPublicID: in.AudioPublicID,
		AudioKey: strings.TrimSpace(
			in.AudioKey,
		),
	}

	created, err := s.repo.CreateTrackForCatalog(
		ctx,
		actorUserID,
		in.ReleaseID,
		in.TrackNumber,
		music,
	)
	if err != nil {
		if errors.Is(
			err,
			pgx.ErrNoRows,
		) {
			return models.Music{},
				ErrAdminCatalogReleaseNotFound
		}

		if errors.Is(
			err,
			repository.ErrReleasePublishedLocked,
		) {
			return models.Music{},
				ErrAdminCatalogReleaseLocked
		}

		var pgErr *pgconn.PgError

		if errors.As(
			err,
			&pgErr,
		) &&
			pgErr.Code == "23505" &&
			pgErr.ConstraintName ==
				"idx_music_release_track_number_unique" {

			return models.Music{},
				ErrAdminCatalogTrackNumberConflict
		}

		return models.Music{}, err
	}

	return created, nil
}
