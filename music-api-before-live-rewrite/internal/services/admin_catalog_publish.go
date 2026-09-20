package services

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"music-api/internal/models"
	"music-api/internal/repository"
)

type AdminPublishReleaseResult struct {
	Release models.Release `json:"release"`

	Validation models.CatalogReleaseValidation `json:"validation"`
}

func (s *AdminCatalogService) PublishRelease(
	ctx context.Context,
	actorUserID int,
	releaseID int,
) (AdminPublishReleaseResult, error) {
	if actorUserID <= 0 {
		return AdminPublishReleaseResult{},
			ErrUnauthorized
	}

	if releaseID <= 0 {
		return AdminPublishReleaseResult{},
			ErrAdminCatalogReleaseNotFound
	}

	release, validation, err :=
		s.repo.PublishReleaseForCatalog(
			ctx,
			actorUserID,
			releaseID,
		)

	if err != nil {
		switch {
		case errors.Is(
			err,
			pgx.ErrNoRows,
		):
			return AdminPublishReleaseResult{},
				ErrAdminCatalogReleaseNotFound

		case errors.Is(
			err,
			repository.ErrCatalogReleaseAlreadyPublished,
		):
			return AdminPublishReleaseResult{},
				ErrAdminCatalogReleaseAlreadyPublished

		default:
			var notReady *repository.CatalogReleaseNotReadyError

			if errors.As(
				err,
				&notReady,
			) {
				return AdminPublishReleaseResult{
						Validation: notReady.Validation,
					},
					ErrAdminCatalogReleaseNotReady
			}

			return AdminPublishReleaseResult{},
				err
		}
	}

	return AdminPublishReleaseResult{
		Release: release,

		Validation: validation,
	}, nil
}
