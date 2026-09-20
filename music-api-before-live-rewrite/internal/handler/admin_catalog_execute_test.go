package handler

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/repository"
	"music-api/internal/services"
)

type adminCatalogExecuteTestExecutor struct {
	result models.CatalogImport
	err    error

	calls []services.ExecuteCatalogImportInput
}

func (
	f *adminCatalogExecuteTestExecutor,
) ExecuteCatalogImport(
	ctx context.Context,
	input services.ExecuteCatalogImportInput,
) (models.CatalogImport, error) {
	f.calls = append(
		f.calls,
		input,
	)

	if f.err != nil {
		return models.CatalogImport{}, f.err
	}

	return f.result, nil
}

func TestExecuteCatalogImportRequiresAuthentication(
	t *testing.T,
) {
	executor :=
		&adminCatalogExecuteTestExecutor{}

	handler :=
		&AdminCatalogHandler{
			CatalogImportExecutor: executor,
		}

	request :=
		newAdminCatalogExecuteRequest(
			t,
			"1",
			0,
		)

	recorder := httptest.NewRecorder()

	handler.ExecuteCatalogImport(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusUnauthorized,
		"AUTHENTICATION_REQUIRED",
	)

	if len(executor.calls) != 0 {
		t.Fatalf(
			"executor calls=%d, want 0",
			len(executor.calls),
		)
	}
}

func TestExecuteCatalogImportRejectsInvalidImportID(
	t *testing.T,
) {
	executor :=
		&adminCatalogExecuteTestExecutor{}

	handler :=
		&AdminCatalogHandler{
			CatalogImportExecutor: executor,
		}

	request :=
		newAdminCatalogExecuteRequest(
			t,
			"not-an-id",
			4,
		)

	recorder := httptest.NewRecorder()

	handler.ExecuteCatalogImport(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusBadRequest,
		"VALIDATION_ERROR",
	)

	if len(executor.calls) != 0 {
		t.Fatalf(
			"executor calls=%d, want 0",
			len(executor.calls),
		)
	}
}

func TestExecuteCatalogImportUnavailable(
	t *testing.T,
) {
	handler := &AdminCatalogHandler{}

	request :=
		newAdminCatalogExecuteRequest(
			t,
			"1",
			4,
		)

	recorder := httptest.NewRecorder()

	handler.ExecuteCatalogImport(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusServiceUnavailable,
		"CATALOG_IMPORT_EXECUTION_UNAVAILABLE",
	)
}

func TestExecuteCatalogImportNotFound(
	t *testing.T,
) {
	executor :=
		&adminCatalogExecuteTestExecutor{
			err: repository.ErrCatalogImportNotFound,
		}

	handler :=
		&AdminCatalogHandler{
			CatalogImportExecutor: executor,
		}

	request :=
		newAdminCatalogExecuteRequest(
			t,
			"42",
			4,
		)

	recorder := httptest.NewRecorder()

	handler.ExecuteCatalogImport(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusNotFound,
		"CATALOG_IMPORT_NOT_FOUND",
	)
}

func TestExecuteCatalogImportStateConflict(
	t *testing.T,
) {
	executor :=
		&adminCatalogExecuteTestExecutor{
			err: repository.ErrCatalogImportStateConflict,
		}

	handler :=
		&AdminCatalogHandler{
			CatalogImportExecutor: executor,
		}

	request :=
		newAdminCatalogExecuteRequest(
			t,
			"42",
			4,
		)

	recorder := httptest.NewRecorder()

	handler.ExecuteCatalogImport(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusConflict,
		"CATALOG_IMPORT_STATE_CONFLICT",
	)
}

func TestExecuteCatalogImportStorageUnavailable(
	t *testing.T,
) {
	executor :=
		&adminCatalogExecuteTestExecutor{
			err: services.ErrPrivateObjectStorageUnavailable,
		}

	handler :=
		&AdminCatalogHandler{
			CatalogImportExecutor: executor,
		}

	request :=
		newAdminCatalogExecuteRequest(
			t,
			"42",
			4,
		)

	recorder := httptest.NewRecorder()

	handler.ExecuteCatalogImport(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusServiceUnavailable,
		"CATALOG_IMPORT_STORAGE_UNAVAILABLE",
	)
}

func TestExecuteCatalogImportIntegrityFailure(
	t *testing.T,
) {
	executor :=
		&adminCatalogExecuteTestExecutor{
			err: services.ErrAdminCatalogImportPackageIntegrity,
		}

	handler :=
		&AdminCatalogHandler{
			CatalogImportExecutor: executor,
		}

	request :=
		newAdminCatalogExecuteRequest(
			t,
			"42",
			4,
		)

	recorder := httptest.NewRecorder()

	handler.ExecuteCatalogImport(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusConflict,
		"CATALOG_IMPORT_NOT_EXECUTABLE",
	)
}

func TestExecuteCatalogImportInternalFailure(
	t *testing.T,
) {
	executor :=
		&adminCatalogExecuteTestExecutor{
			err: errors.New("database unavailable"),
		}

	handler :=
		&AdminCatalogHandler{
			CatalogImportExecutor: executor,
		}

	request :=
		newAdminCatalogExecuteRequest(
			t,
			"42",
			4,
		)

	recorder := httptest.NewRecorder()

	handler.ExecuteCatalogImport(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusInternalServerError,
		"CATALOG_IMPORT_EXECUTION_FAILED",
	)
}

func TestExecuteCatalogImportSuccess(
	t *testing.T,
) {
	executor :=
		&adminCatalogExecuteTestExecutor{
			result: models.CatalogImport{
				ID:               42,
				ArtistID:         9,
				CreatedByUserID:  4,
				Status:           models.CatalogImportStatusCompleted,
				TotalReleases:    2,
				TotalTracks:      5,
				ImportedReleases: 2,
				ImportedTracks:   5,
				FailedItems:      0,
			},
		}

	handler :=
		&AdminCatalogHandler{
			CatalogImportExecutor: executor,
		}

	request :=
		newAdminCatalogExecuteRequest(
			t,
			"42",
			4,
		)

	recorder := httptest.NewRecorder()

	handler.ExecuteCatalogImport(
		recorder,
		request,
	)

	if recorder.Code != http.StatusOK {
		t.Fatalf(
			"status=%d, want %d; body=%s",
			recorder.Code,
			http.StatusOK,
			recorder.Body.String(),
		)
	}

	if len(executor.calls) != 1 {
		t.Fatalf(
			"executor calls=%d, want 1",
			len(executor.calls),
		)
	}

	call := executor.calls[0]

	if call.ImportID != 42 {
		t.Fatalf(
			"ImportID=%d, want 42",
			call.ImportID,
		)
	}

	if call.ActorUserID != 4 {
		t.Fatalf(
			"ActorUserID=%d, want 4",
			call.ActorUserID,
		)
	}

	body := recorder.Body.String()

	for _, expected := range []string{
		`"id":42`,
		`"artist_id":9`,
		`"status":"COMPLETED"`,
		`"imported_releases":2`,
		`"imported_tracks":5`,
		`"failed_items":0`,
	} {
		if !strings.Contains(
			body,
			expected,
		) {
			t.Fatalf(
				"response missing %s; body=%s",
				expected,
				body,
			)
		}
	}
}

func newAdminCatalogExecuteRequest(
	t *testing.T,
	importID string,
	actorUserID int,
) *http.Request {
	t.Helper()

	request :=
		httptest.NewRequest(
			http.MethodPost,
			"/api/v1/admin/catalog/imports/"+
				importID+
				"/execute",
			nil,
		)

	request.SetPathValue(
		"importID",
		importID,
	)

	if actorUserID <= 0 {
		return request
	}

	ctx :=
		middleware.WithUserID(
			request.Context(),
			actorUserID,
		)

	return request.WithContext(ctx)
}
