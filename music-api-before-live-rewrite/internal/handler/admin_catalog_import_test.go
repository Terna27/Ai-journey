package handler

import (
	"bytes"
	"context"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

type adminCatalogImportTestStorage struct{}

func (
	*adminCatalogImportTestStorage,
) PutPrivateObject(
	context.Context,
	services.PrivateObjectPutInput,
) (services.PrivateObject, error) {
	return services.PrivateObject{}, nil
}

func (
	*adminCatalogImportTestStorage,
) OpenPrivateObject(
	context.Context,
	string,
) (services.PrivateObjectReader, error) {
	return services.PrivateObjectReader{},
		services.ErrPrivateObjectNotFound
}

func (
	*adminCatalogImportTestStorage,
) DeletePrivateObject(
	context.Context,
	string,
) error {
	return nil
}

func TestUploadCatalogImportPackageRequiresAuthentication(
	t *testing.T,
) {
	handler := &AdminCatalogHandler{
		Service: &services.AdminCatalogService{},

		PrivateObjectStorage: &adminCatalogImportTestStorage{},

		MaxCatalogPackageBytes: 1024,
	}

	request :=
		httptest.NewRequest(
			http.MethodPost,
			"/api/v1/admin/catalog/imports/1/package",
			nil,
		)

	request.SetPathValue(
		"importID",
		"1",
	)

	recorder := httptest.NewRecorder()

	handler.UploadCatalogImportPackage(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusUnauthorized,
		"AUTHENTICATION_REQUIRED",
	)
}

func TestUploadCatalogImportPackageRejectsInvalidImportIDBeforeStorage(
	t *testing.T,
) {
	handler := &AdminCatalogHandler{
		Service: &services.AdminCatalogService{},

		PrivateObjectStorage: nil,

		MaxCatalogPackageBytes: 1024,
	}

	request :=
		newAdminCatalogImportAuthenticatedRequest(
			t,
			"not-an-id",
			nil,
		)

	recorder := httptest.NewRecorder()

	handler.UploadCatalogImportPackage(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusBadRequest,
		"VALIDATION_ERROR",
	)
}

func TestUploadCatalogImportPackageStorageUnavailable(
	t *testing.T,
) {
	handler := &AdminCatalogHandler{
		Service: &services.AdminCatalogService{},

		PrivateObjectStorage: nil,

		MaxCatalogPackageBytes: 1024,
	}

	request :=
		newAdminCatalogImportAuthenticatedRequest(
			t,
			"1",
			nil,
		)

	recorder := httptest.NewRecorder()

	handler.UploadCatalogImportPackage(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusServiceUnavailable,
		"PRIVATE_STORAGE_UNAVAILABLE",
	)
}

func TestUploadCatalogImportPackageRejectsNonMultipartRequest(
	t *testing.T,
) {
	handler :=
		newAdminCatalogImportBoundaryTestHandler(
			1024,
		)

	request :=
		newAdminCatalogImportAuthenticatedRequest(
			t,
			"1",
			strings.NewReader("not multipart"),
		)

	request.Header.Set(
		"Content-Type",
		"application/octet-stream",
	)

	recorder := httptest.NewRecorder()

	handler.UploadCatalogImportPackage(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusBadRequest,
		"INVALID_MULTIPART_FORM",
	)
}

func TestUploadCatalogImportPackageRequiresPackage(
	t *testing.T,
) {
	body, contentType :=
		buildAdminCatalogImportMultipart(
			t,
			nil,
		)

	handler :=
		newAdminCatalogImportBoundaryTestHandler(
			1024,
		)

	request :=
		newAdminCatalogImportAuthenticatedRequest(
			t,
			"1",
			bytes.NewReader(body),
		)

	request.Header.Set(
		"Content-Type",
		contentType,
	)

	recorder := httptest.NewRecorder()

	handler.UploadCatalogImportPackage(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusBadRequest,
		"PACKAGE_REQUIRED",
	)
}

func TestUploadCatalogImportPackageRejectsUnexpectedField(
	t *testing.T,
) {
	body, contentType :=
		buildAdminCatalogImportMultipart(
			t,
			func(
				writer *multipart.Writer,
			) {
				part, err :=
					writer.CreateFormFile(
						"unexpected",
						"catalog.zip",
					)
				if err != nil {
					t.Fatalf(
						"create multipart file: %v",
						err,
					)
				}

				if _, err := part.Write(
					[]byte("zip"),
				); err != nil {
					t.Fatalf(
						"write multipart file: %v",
						err,
					)
				}
			},
		)

	handler :=
		newAdminCatalogImportBoundaryTestHandler(
			1024,
		)

	request :=
		newAdminCatalogImportAuthenticatedRequest(
			t,
			"1",
			bytes.NewReader(body),
		)

	request.Header.Set(
		"Content-Type",
		contentType,
	)

	recorder := httptest.NewRecorder()

	handler.UploadCatalogImportPackage(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusBadRequest,
		"UNEXPECTED_MULTIPART_FIELD",
	)
}

func TestUploadCatalogImportPackageRejectsMultiplePackages(
	t *testing.T,
) {
	body, contentType :=
		buildAdminCatalogImportMultipart(
			t,
			func(
				writer *multipart.Writer,
			) {
				for _, filename := range []string{
					"first.zip",
					"second.zip",
				} {
					part, err :=
						writer.CreateFormFile(
							"package",
							filename,
						)
					if err != nil {
						t.Fatalf(
							"create multipart file: %v",
							err,
						)
					}

					if _, err := part.Write(
						[]byte("zip"),
					); err != nil {
						t.Fatalf(
							"write multipart file: %v",
							err,
						)
					}
				}
			},
		)

	handler :=
		newAdminCatalogImportBoundaryTestHandler(
			1024,
		)

	request :=
		newAdminCatalogImportAuthenticatedRequest(
			t,
			"1",
			bytes.NewReader(body),
		)

	request.Header.Set(
		"Content-Type",
		contentType,
	)

	recorder := httptest.NewRecorder()

	handler.UploadCatalogImportPackage(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusBadRequest,
		"MULTIPLE_PACKAGES",
	)
}

func TestUploadCatalogImportPackageRejectsWrongExtension(
	t *testing.T,
) {
	body, contentType :=
		buildAdminCatalogImportMultipart(
			t,
			func(
				writer *multipart.Writer,
			) {
				part, err :=
					writer.CreateFormFile(
						"package",
						"catalog.rar",
					)
				if err != nil {
					t.Fatalf(
						"create multipart file: %v",
						err,
					)
				}

				if _, err := part.Write(
					[]byte("archive"),
				); err != nil {
					t.Fatalf(
						"write multipart file: %v",
						err,
					)
				}
			},
		)

	handler :=
		newAdminCatalogImportBoundaryTestHandler(
			1024,
		)

	request :=
		newAdminCatalogImportAuthenticatedRequest(
			t,
			"1",
			bytes.NewReader(body),
		)

	request.Header.Set(
		"Content-Type",
		contentType,
	)

	recorder := httptest.NewRecorder()

	handler.UploadCatalogImportPackage(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusBadRequest,
		"INVALID_CATALOG_PACKAGE",
	)
}

func TestUploadCatalogImportPackageRejectsEmptyPackage(
	t *testing.T,
) {
	body, contentType :=
		buildAdminCatalogImportMultipart(
			t,
			func(
				writer *multipart.Writer,
			) {
				if _, err :=
					writer.CreateFormFile(
						"package",
						"catalog.zip",
					); err != nil {
					t.Fatalf(
						"create multipart file: %v",
						err,
					)
				}
			},
		)

	handler :=
		newAdminCatalogImportBoundaryTestHandler(
			1024,
		)

	request :=
		newAdminCatalogImportAuthenticatedRequest(
			t,
			"1",
			bytes.NewReader(body),
		)

	request.Header.Set(
		"Content-Type",
		contentType,
	)

	recorder := httptest.NewRecorder()

	handler.UploadCatalogImportPackage(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusBadRequest,
		"INVALID_CATALOG_PACKAGE",
	)
}

func TestUploadCatalogImportPackageRejectsPackageOverLimit(
	t *testing.T,
) {
	const packageLimit int64 = 16

	body, contentType :=
		buildAdminCatalogImportMultipart(
			t,
			func(
				writer *multipart.Writer,
			) {
				part, err :=
					writer.CreateFormFile(
						"package",
						"catalog.zip",
					)
				if err != nil {
					t.Fatalf(
						"create multipart file: %v",
						err,
					)
				}

				if _, err := part.Write(
					bytes.Repeat(
						[]byte("x"),
						int(packageLimit+1),
					),
				); err != nil {
					t.Fatalf(
						"write multipart file: %v",
						err,
					)
				}
			},
		)

	handler :=
		newAdminCatalogImportBoundaryTestHandler(
			packageLimit,
		)

	request :=
		newAdminCatalogImportAuthenticatedRequest(
			t,
			"1",
			bytes.NewReader(body),
		)

	request.Header.Set(
		"Content-Type",
		contentType,
	)

	recorder := httptest.NewRecorder()

	handler.UploadCatalogImportPackage(
		recorder,
		request,
	)

	requireAdminCatalogImportHTTPError(
		t,
		recorder,
		http.StatusRequestEntityTooLarge,
		"PACKAGE_TOO_LARGE",
	)
}

func newAdminCatalogImportBoundaryTestHandler(
	maxPackageBytes int64,
) *AdminCatalogHandler {
	return &AdminCatalogHandler{
		Service: &services.AdminCatalogService{},

		PrivateObjectStorage: &adminCatalogImportTestStorage{},

		MaxCatalogPackageBytes: maxPackageBytes,
	}
}

func newAdminCatalogImportAuthenticatedRequest(
	t *testing.T,
	importID string,
	body io.Reader,
) *http.Request {
	t.Helper()

	request :=
		httptest.NewRequest(
			http.MethodPost,
			"/api/v1/admin/catalog/imports/"+
				importID+
				"/package",
			body,
		)

	request.SetPathValue(
		"importID",
		importID,
	)

	ctx :=
		middleware.WithUserID(
			request.Context(),
			4,
		)

	return request.WithContext(ctx)
}

func buildAdminCatalogImportMultipart(
	t *testing.T,
	build func(
		*multipart.Writer,
	),
) ([]byte, string) {
	t.Helper()

	var body bytes.Buffer

	writer :=
		multipart.NewWriter(
			&body,
		)

	if build != nil {
		build(writer)
	}

	if err := writer.Close(); err != nil {
		t.Fatalf(
			"close multipart writer: %v",
			err,
		)
	}

	return body.Bytes(),
		writer.FormDataContentType()
}

func requireAdminCatalogImportHTTPError(
	t *testing.T,
	recorder *httptest.ResponseRecorder,
	status int,
	code string,
) {
	t.Helper()

	if recorder.Code != status {
		t.Fatalf(
			"status=%d, want %d; body=%s",
			recorder.Code,
			status,
			recorder.Body.String(),
		)
	}

	expected :=
		`"code":"` +
			code +
			`"`

	if !strings.Contains(
		recorder.Body.String(),
		expected,
	) {
		t.Fatalf(
			"response does not contain %s; body=%s",
			expected,
			recorder.Body.String(),
		)
	}
}
