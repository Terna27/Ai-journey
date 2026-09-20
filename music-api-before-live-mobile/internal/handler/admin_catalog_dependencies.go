package handler

import (
	"context"

	"music-api/internal/models"
	"music-api/internal/services"
)

// AdminCatalogImportExecutor describes only the capability the HTTP
// handler needs. Production uses *services.AdminCatalogImportExecutor,
// while handler tests can supply a lightweight fake.
type AdminCatalogImportExecutor interface {
	ExecuteCatalogImport(
		ctx context.Context,
		input services.ExecuteCatalogImportInput,
	) (models.CatalogImport, error)
}
