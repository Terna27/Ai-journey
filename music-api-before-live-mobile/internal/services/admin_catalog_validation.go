package services

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"music-api/internal/models"
)

func (s *AdminCatalogService) ValidateRelease(
	ctx context.Context,
	releaseID int,
) (models.CatalogReleaseValidation, error) {
	if releaseID <= 0 {
		return models.CatalogReleaseValidation{},
			ErrAdminCatalogReleaseNotFound
	}

	details, err :=
		s.repo.GetReleaseDetailsForCatalog(
			ctx,
			releaseID,
		)

	if err != nil {
		if errors.Is(
			err,
			pgx.ErrNoRows,
		) {
			return models.CatalogReleaseValidation{},
				ErrAdminCatalogReleaseNotFound
		}

		return models.CatalogReleaseValidation{},
			err
	}

	return models.ValidateCatalogReleaseReadiness(
		details,
	), nil
}
