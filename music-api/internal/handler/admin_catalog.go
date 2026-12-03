package handler

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/repository"
	"music-api/internal/services"
)

const (
	// Allow enough room for multipart boundaries and field metadata while
	// keeping the actual compressed catalog package capped separately by
	// MaxCatalogPackageBytes.
	adminCatalogPackageMultipartOverhead int64 = 1 << 20
)

// AdminCatalogHandler exposes privileged catalog-ingestion operations.
type CatalogImportExecutor interface {
	ExecuteCatalogImport(
		ctx context.Context,
		input services.ExecuteCatalogImportInput,
	) (models.CatalogImport, error)
}

type AdminCatalogHandler struct {
	Service *services.AdminCatalogService

	CloudinaryService *services.CloudinaryService

	CatalogImportExecutor AdminCatalogImportExecutor

	PrivateObjectStorage services.PrivateObjectStorage

	MaxCatalogPackageBytes int64

	MoodService *services.MoodService

	DataSaverService *services.DataSaverAudioService
}

// NewAdminCatalogHandler creates the privileged catalog handler.
func NewAdminCatalogHandler(
	service *services.AdminCatalogService,
	cloudinaryService *services.CloudinaryService,
	catalogImportExecutor AdminCatalogImportExecutor,
	privateObjectStorage services.PrivateObjectStorage,
	maxCatalogPackageBytes int64,
	moodService *services.MoodService,
) *AdminCatalogHandler {
	return &AdminCatalogHandler{
		Service: service,

		CloudinaryService: cloudinaryService,

		CatalogImportExecutor: catalogImportExecutor,

		PrivateObjectStorage: privateObjectStorage,

		MaxCatalogPackageBytes: maxCatalogPackageBytes,

		MoodService: moodService,
	}
}

type adminCreateCatalogImportRequest struct {
	ArtistID int `json:"artist_id"`

	OriginalFilename string `json:"original_filename"`
}

// CreateCatalogImport creates the durable envelope for one professional
// catalog delivery.
//
// POST /api/v1/admin/catalog/imports
func (h *AdminCatalogHandler) CreateCatalogImport(
	w http.ResponseWriter,
	r *http.Request,
) {
	if h.Service == nil {
		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"catalog service is not configured",
		)
		return
	}

	actorUserID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)
	if !ok || actorUserID <= 0 {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"authentication is required",
		)
		return
	}

	var request adminCreateCatalogImportRequest

	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(&request); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	request.OriginalFilename =
		strings.TrimSpace(
			request.OriginalFilename,
		)

	if request.ArtistID <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"artist_id must be a positive integer",
		)
		return
	}

	if request.OriginalFilename == "" {
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"original_filename is required",
		)
		return
	}

	if !strings.EqualFold(
		filepath.Ext(request.OriginalFilename),
		".zip",
	) {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_CATALOG_PACKAGE",
			"original_filename must use the .zip extension",
		)
		return
	}

	result, err :=
		h.Service.CreateCatalogImport(
			r.Context(),
			actorUserID,
			services.AdminCreateCatalogImportInput{
				ArtistID: request.ArtistID,

				OriginalFilename: request.OriginalFilename,
			},
		)
	if err != nil {
		switch {
		case errors.Is(
			err,
			services.ErrAdminCatalogArtistNotFound,
		):
			WriteError(
				w,
				http.StatusNotFound,
				"ARTIST_NOT_FOUND",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminCatalogArtistRequired,
		),
			errors.Is(
				err,
				services.ErrAdminCatalogImportFilenameRequired,
			):
			WriteError(
				w,
				http.StatusBadRequest,
				"VALIDATION_ERROR",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminInsufficientPrivilege,
		):
			WriteError(
				w,
				http.StatusForbidden,
				"FORBIDDEN",
				err.Error(),
			)

		default:
			log.Printf(
				"AdminCatalog.CreateCatalogImport: %v",
				err,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"INTERNAL_ERROR",
				"failed to create catalog import",
			)
		}

		return
	}

	WriteJSON(
		w,
		http.StatusCreated,
		result,
	)
}

// ExecuteCatalogImport executes one verified READY catalog delivery.
//
// POST /api/v1/admin/catalog/imports/{importID}/execute
//
// Execution is deliberately separate from package staging. The executor
// reopens and verifies the staged package before claiming READY -> IMPORTING.
// Successfully imported releases remain unpublished until the existing
// explicit publication workflow is used.
func (h *AdminCatalogHandler) ExecuteCatalogImport(
	w http.ResponseWriter,
	r *http.Request,
) {
	actorUserID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)
	if !ok || actorUserID <= 0 {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"authentication is required",
		)
		return
	}

	importID, err :=
		strconv.ParseInt(
			strings.TrimSpace(
				r.PathValue("importID"),
			),
			10,
			64,
		)
	if err != nil || importID <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"importID must be a positive integer",
		)
		return
	}

	if h.CatalogImportExecutor == nil {
		WriteError(
			w,
			http.StatusServiceUnavailable,
			"CATALOG_IMPORT_EXECUTION_UNAVAILABLE",
			"catalog import execution is not configured",
		)
		return
	}

	result, err :=
		h.CatalogImportExecutor.ExecuteCatalogImport(
			r.Context(),
			services.ExecuteCatalogImportInput{
				ImportID:    importID,
				ActorUserID: actorUserID,
			},
		)
	if err != nil {
		switch {
		case errors.Is(
			err,
			repository.ErrCatalogImportNotFound,
		):
			WriteError(
				w,
				http.StatusNotFound,
				"CATALOG_IMPORT_NOT_FOUND",
				"catalog import not found",
			)

		case errors.Is(
			err,
			repository.ErrCatalogImportStateConflict,
		),
			errors.Is(
				err,
				repository.ErrCatalogImportItemStateConflict,
			):
			WriteError(
				w,
				http.StatusConflict,
				"CATALOG_IMPORT_STATE_CONFLICT",
				"catalog import cannot be executed in its current state",
			)

		case errors.Is(
			err,
			services.ErrPrivateObjectStorageUnavailable,
		):
			WriteError(
				w,
				http.StatusServiceUnavailable,
				"CATALOG_IMPORT_STORAGE_UNAVAILABLE",
				"catalog import storage is unavailable",
			)

		case errors.Is(
			err,
			services.ErrPrivateObjectNotFound,
		),
			errors.Is(
				err,
				services.ErrAdminCatalogImportPackageMetadataInvalid,
			),
			errors.Is(
				err,
				services.ErrAdminCatalogImportPackageIntegrity,
			),
			errors.Is(
				err,
				services.ErrAdminCatalogImportArchiveInvalid,
			),
			errors.Is(
				err,
				services.ErrAdminCatalogImportArchiveEntryNotFound,
			),
			errors.Is(
				err,
				services.ErrAdminCatalogImportReleaseNotFound,
			),
			errors.Is(
				err,
				services.ErrCatalogImportExecutionInvariant,
			):
			WriteError(
				w,
				http.StatusConflict,
				"CATALOG_IMPORT_NOT_EXECUTABLE",
				"catalog import package is not executable",
			)

		default:
			WriteError(
				w,
				http.StatusInternalServerError,
				"CATALOG_IMPORT_EXECUTION_FAILED",
				"catalog import execution failed",
			)
		}

		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		result,
	)
}

// UploadCatalogImportPackage streams one professional catalog ZIP to a
// private temporary file and hands it to the staging coordinator.
//
// POST /api/v1/admin/catalog/imports/{importID}/package
//
// The HTTP layer never loads the complete ZIP into memory. The temporary
// file is owned by this handler and is closed and removed on every exit path.
func (h *AdminCatalogHandler) UploadCatalogImportPackage(
	w http.ResponseWriter,
	r *http.Request,
) {
	if h.Service == nil {
		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"catalog service is not configured",
		)
		return
	}

	actorUserID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)
	if !ok || actorUserID <= 0 {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"authentication is required",
		)
		return
	}

	importID, err :=
		strconv.ParseInt(
			strings.TrimSpace(
				r.PathValue("importID"),
			),
			10,
			64,
		)
	if err != nil || importID <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"importID must be a positive integer",
		)
		return
	}

	if h.PrivateObjectStorage == nil {
		WriteError(
			w,
			http.StatusServiceUnavailable,
			"PRIVATE_STORAGE_UNAVAILABLE",
			"bulk catalog package staging is not configured",
		)
		return
	}

	if h.MaxCatalogPackageBytes <= 0 {
		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"catalog package size limit is not configured",
		)
		return
	}

	requestLimit :=
		h.MaxCatalogPackageBytes +
			adminCatalogPackageMultipartOverhead

	r.Body = http.MaxBytesReader(
		w,
		r.Body,
		requestLimit,
	)

	multipartReader, err :=
		r.MultipartReader()
	if err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_MULTIPART_FORM",
			"request must be multipart/form-data",
		)
		return
	}

	tempFile, err :=
		os.CreateTemp(
			"",
			"music-catalog-import-*.zip",
		)
	if err != nil {
		log.Printf(
			"AdminCatalog.UploadCatalogImportPackage: create temp file: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"TEMP_STORAGE_FAILED",
			"failed to prepare catalog package upload",
		)
		return
	}

	tempName := tempFile.Name()

	defer func() {
		if err := tempFile.Close(); err != nil {
			log.Printf(
				"AdminCatalog.UploadCatalogImportPackage: close temp file: %v",
				err,
			)
		}

		if err := os.Remove(tempName); err != nil &&
			!errors.Is(err, os.ErrNotExist) {
			log.Printf(
				"AdminCatalog.UploadCatalogImportPackage: remove temp file: %v",
				err,
			)
		}
	}()

	if err := tempFile.Chmod(0600); err != nil {
		log.Printf(
			"AdminCatalog.UploadCatalogImportPackage: chmod temp file: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"TEMP_STORAGE_FAILED",
			"failed to secure catalog package upload",
		)
		return
	}

	var (
		foundPackage bool
		packageSize  int64
	)

	for {
		part, partErr :=
			multipartReader.NextPart()

		if errors.Is(partErr, io.EOF) {
			break
		}

		if partErr != nil {
			var maxBytesErr *http.MaxBytesError

			if errors.As(
				partErr,
				&maxBytesErr,
			) {
				WriteError(
					w,
					http.StatusRequestEntityTooLarge,
					"REQUEST_TOO_LARGE",
					"catalog package upload exceeds the configured request limit",
				)
				return
			}

			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_MULTIPART_FORM",
				"invalid catalog package upload",
			)
			return
		}

		formName := part.FormName()
		filename := strings.TrimSpace(
			part.FileName(),
		)

		if formName != "package" {
			_ = part.Close()

			WriteError(
				w,
				http.StatusBadRequest,
				"UNEXPECTED_MULTIPART_FIELD",
				"only the package file field is allowed",
			)
			return
		}

		if foundPackage {
			_ = part.Close()

			WriteError(
				w,
				http.StatusBadRequest,
				"MULTIPLE_PACKAGES",
				"exactly one catalog package is allowed",
			)
			return
		}

		if filename == "" {
			_ = part.Close()

			WriteError(
				w,
				http.StatusBadRequest,
				"PACKAGE_REQUIRED",
				"package must be a file upload",
			)
			return
		}

		if !strings.EqualFold(
			filepath.Ext(filename),
			".zip",
		) {
			_ = part.Close()

			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_CATALOG_PACKAGE",
				"catalog package must use the .zip extension",
			)
			return
		}

		foundPackage = true

		limited :=
			io.LimitReader(
				part,
				h.MaxCatalogPackageBytes+1,
			)

		copied, copyErr :=
			io.Copy(
				tempFile,
				limited,
			)

		closeErr := part.Close()

		if copyErr != nil {
			var maxBytesErr *http.MaxBytesError

			if errors.As(
				copyErr,
				&maxBytesErr,
			) {
				WriteError(
					w,
					http.StatusRequestEntityTooLarge,
					"REQUEST_TOO_LARGE",
					"catalog package upload exceeds the configured request limit",
				)
				return
			}

			log.Printf(
				"AdminCatalog.UploadCatalogImportPackage: spool package: %v",
				copyErr,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"TEMP_STORAGE_FAILED",
				"failed to store catalog package temporarily",
			)
			return
		}

		if closeErr != nil {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_MULTIPART_FORM",
				"invalid catalog package upload",
			)
			return
		}

		if copied > h.MaxCatalogPackageBytes {
			WriteError(
				w,
				http.StatusRequestEntityTooLarge,
				"PACKAGE_TOO_LARGE",
				"catalog package exceeds the configured compressed size limit",
			)
			return
		}

		packageSize = copied
	}

	if !foundPackage {
		WriteError(
			w,
			http.StatusBadRequest,
			"PACKAGE_REQUIRED",
			"package file is required",
		)
		return
	}

	if packageSize <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_CATALOG_PACKAGE",
			"catalog package must not be empty",
		)
		return
	}

	if err := tempFile.Sync(); err != nil {
		log.Printf(
			"AdminCatalog.UploadCatalogImportPackage: sync temp file: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"TEMP_STORAGE_FAILED",
			"failed to finalize catalog package upload",
		)
		return
	}

	if _, err := tempFile.Seek(
		0,
		io.SeekStart,
	); err != nil {
		log.Printf(
			"AdminCatalog.UploadCatalogImportPackage: rewind temp file: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"TEMP_STORAGE_FAILED",
			"failed to prepare catalog package for validation",
		)
		return
	}

	result, err :=
		h.Service.StageCatalogPackage(
			r.Context(),
			actorUserID,
			services.StageCatalogPackageInput{
				ImportID: importID,

				Reader: tempFile,

				SizeBytes: packageSize,
			},
			h.PrivateObjectStorage,
		)
	if err != nil {
		switch {
		case errors.Is(
			err,
			services.ErrAdminCatalogImportNotFound,
		):
			WriteError(
				w,
				http.StatusNotFound,
				"CATALOG_IMPORT_NOT_FOUND",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrPrivateObjectStorageUnavailable,
		):
			WriteError(
				w,
				http.StatusServiceUnavailable,
				"PRIVATE_STORAGE_UNAVAILABLE",
				"bulk catalog package staging is unavailable",
			)

		case errors.Is(
			err,
			services.ErrAdminInsufficientPrivilege,
		):
			WriteError(
				w,
				http.StatusForbidden,
				"FORBIDDEN",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminCatalogImportIDRequired,
		):
			WriteError(
				w,
				http.StatusBadRequest,
				"VALIDATION_ERROR",
				err.Error(),
			)

		default:
			log.Printf(
				"AdminCatalog.UploadCatalogImportPackage: %v",
				err,
			)

			WriteError(
				w,
				http.StatusBadRequest,
				"CATALOG_PACKAGE_REJECTED",
				"catalog package could not be validated or staged",
			)
		}

		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		result,
	)
}

type adminCreateReleaseRequest struct {
	ArtistID int `json:"artist_id"`

	Title string `json:"title"`

	ReleaseType models.ReleaseType `json:"release_type"`

	Description string `json:"description"`

	ReleaseDate *string `json:"release_date"`
}

// CreateRelease creates release metadata on behalf of an existing artist.
//
// POST /api/v1/admin/catalog/releases
//
// This endpoint deliberately does not accept artist_name. Artist identity is
// resolved from artist_id by the catalog service/repository.
func (h *AdminCatalogHandler) CreateRelease(
	w http.ResponseWriter,
	r *http.Request,
) {
	if h.Service == nil {
		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"catalog service is not configured",
		)
		return
	}

	actorUserID, ok := middleware.UserIDFromContext(
		r.Context(),
	)
	if !ok || actorUserID <= 0 {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"authentication is required",
		)
		return
	}

	var request adminCreateReleaseRequest

	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(&request); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	var releaseDate *time.Time

	if request.ReleaseDate != nil {
		value := strings.TrimSpace(
			*request.ReleaseDate,
		)

		if value != "" {
			parsed, err := time.Parse(
				"2006-01-02",
				value,
			)
			if err != nil {
				WriteError(
					w,
					http.StatusBadRequest,
					"VALIDATION_ERROR",
					"release_date must use YYYY-MM-DD format",
				)
				return
			}

			releaseDate = &parsed
		}
	}

	result, err := h.Service.CreateRelease(
		r.Context(),
		actorUserID,
		services.AdminCreateReleaseInput{
			ArtistID: request.ArtistID,

			Title: request.Title,

			ReleaseType: request.ReleaseType,

			Description: request.Description,

			ReleaseDate: releaseDate,
		},
	)
	if err != nil {
		switch {
		case errors.Is(
			err,
			services.ErrAdminCatalogArtistRequired,
		):
			WriteError(
				w,
				http.StatusBadRequest,
				"VALIDATION_ERROR",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminCatalogReleaseTitleRequired,
		):
			WriteError(
				w,
				http.StatusBadRequest,
				"VALIDATION_ERROR",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminCatalogInvalidReleaseType,
		):
			WriteError(
				w,
				http.StatusBadRequest,
				"VALIDATION_ERROR",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminCatalogArtistNotFound,
		):
			WriteError(
				w,
				http.StatusNotFound,
				"ARTIST_NOT_FOUND",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminInsufficientPrivilege,
		):
			WriteError(
				w,
				http.StatusForbidden,
				"FORBIDDEN",
				"super admin access is required",
			)

		default:
			WriteError(
				w,
				http.StatusInternalServerError,
				"INTERNAL_ERROR",
				"failed to create catalog release",
			)
		}

		return
	}

	WriteJSON(
		w,
		http.StatusCreated,
		result,
	)
}

const (
	adminCatalogArtworkMaxBytes = 10 << 20
)

// UpdateReleaseArtwork uploads and attaches managed cover artwork.
//
// PUT /api/v1/admin/catalog/releases/{releaseID}/artwork
//
// The new Cloudinary asset is deleted if persistence/audit fails. When an
// existing artwork asset is replaced, its old Cloudinary object is removed
// only after the new database state has committed successfully.
func (h *AdminCatalogHandler) UpdateReleaseArtwork(
	w http.ResponseWriter,
	r *http.Request,
) {
	if h.Service == nil ||
		h.CloudinaryService == nil {
		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"catalog media service is not configured",
		)
		return
	}

	actorUserID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)
	if !ok || actorUserID <= 0 {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"authentication is required",
		)
		return
	}

	releaseID, err := strconv.Atoi(
		strings.TrimSpace(
			r.PathValue("releaseID"),
		),
	)
	if err != nil || releaseID <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"releaseID must be a positive integer",
		)
		return
	}

	// Allow a small multipart envelope overhead while keeping the actual
	// artwork file capped independently at 10 MiB.
	r.Body = http.MaxBytesReader(
		w,
		r.Body,
		adminCatalogArtworkMaxBytes+(1<<20),
	)

	if err := r.ParseMultipartForm(
		adminCatalogArtworkMaxBytes + (1 << 20),
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_MULTIPART_FORM",
			"invalid artwork upload",
		)
		return
	}

	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}

	file, header, err := r.FormFile(
		"artwork",
	)
	if err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"ARTWORK_REQUIRED",
			"artwork file is required",
		)
		return
	}
	defer file.Close()

	if err := validateAdminCatalogArtwork(
		file,
		header,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_ARTWORK",
			err.Error(),
		)
		return
	}

	uploaded, err :=
		h.CloudinaryService.UploadImage(
			r.Context(),
			file,
			header.Filename,
			"music/releases/artwork",
		)
	if err != nil {
		log.Printf(
			"AdminCatalog.UpdateReleaseArtwork: R2 upload failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"UPLOAD_FAILED",
			"failed to upload release artwork",
		)
		return
	}

	cleanupNewUpload := func() {
		if err := h.CloudinaryService.DeleteAsset(
			r.Context(),
			uploaded.PublicID,
			"image",
		); err != nil {
			log.Printf(
				"AdminCatalog.UpdateReleaseArtwork: failed to clean new R2 image %q: %v",
				uploaded.PublicID,
				err,
			)
		}
	}

	result, err :=
		h.Service.UpdateReleaseArtwork(
			r.Context(),
			actorUserID,
			services.AdminUpdateReleaseArtworkInput{
				ReleaseID: releaseID,

				CoverImageURL: uploaded.URL,

				CoverImagePublicID: uploaded.PublicID,
			},
		)
	if err != nil {
		// PostgreSQL/audit did not commit, so the new remote object must not
		// remain orphaned.
		cleanupNewUpload()

		switch {
		case errors.Is(
			err,
			services.ErrAdminCatalogReleaseNotFound,
		):
			WriteError(
				w,
				http.StatusNotFound,
				"RELEASE_NOT_FOUND",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminCatalogArtworkRequired,
		):
			WriteError(
				w,
				http.StatusBadRequest,
				"VALIDATION_ERROR",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminCatalogReleaseLocked,
		):
			WriteError(
				w,
				http.StatusConflict,
				"RELEASE_LOCKED",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminInsufficientPrivilege,
		):
			WriteError(
				w,
				http.StatusForbidden,
				"FORBIDDEN",
				"super admin access is required",
			)

		default:
			log.Printf(
				"AdminCatalog.UpdateReleaseArtwork: persistence failed: %v",
				err,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"INTERNAL_ERROR",
				"failed to update release artwork",
			)
		}

		return
	}

	// The DB now points at the new artwork. Failure to delete the previous
	// remote object must not roll back or misreport the successful mutation.
	if result.PreviousPublicID != "" &&
		result.PreviousPublicID != uploaded.PublicID {
		if err := h.CloudinaryService.DeleteAsset(
			r.Context(),
			result.PreviousPublicID,
			"image",
		); err != nil {
			log.Printf(
				"AdminCatalog.UpdateReleaseArtwork: old artwork cleanup failed for %q: %v",
				result.PreviousPublicID,
				err,
			)
		}
	}

	WriteJSON(
		w,
		http.StatusOK,
		result,
	)
}

func validateAdminCatalogArtwork(
	file multipart.File,
	header *multipart.FileHeader,
) error {
	if header == nil {
		return errors.New(
			"artwork file metadata is missing",
		)
	}

	return services.ValidateCatalogArtwork(
		services.CatalogMediaValidationInput{
			Filename:  header.Filename,
			SizeBytes: header.Size,
			Reader:    file,
		},
	)
}

const (
	adminCatalogArtistMediaRequestMaxBytes = int64(80 << 20)
	adminCatalogArtistImageMaxBytes        = int64(10 << 20)
	adminCatalogArtistVideoMaxBytes        = int64(50 << 20)
)

type adminCatalogUploadedArtistAsset struct {
	PublicID     string
	ResourceType string
}

// UpdateArtistMedia uploads and atomically attaches managed presentation
// media to an existing canonical artist.
//
// PATCH /api/v1/admin/catalog/artists/{artistID}/media
//
// Supported multipart fields:
//   - profile_image
//   - hero_video
//   - hero_video_poster
//
// At least one media field must be supplied. PostgreSQL persistence and the
// admin audit event are atomic. Cloudinary cleanup is compensating because
// Cloudinary cannot participate in the PostgreSQL transaction.
func (h *AdminCatalogHandler) UpdateArtistMedia(
	w http.ResponseWriter,
	r *http.Request,
) {
	if h.Service == nil ||
		h.CloudinaryService == nil {
		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"catalog media service is not configured",
		)
		return
	}

	actorUserID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)
	if !ok || actorUserID <= 0 {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"authentication is required",
		)
		return
	}

	artistID, err := strconv.Atoi(
		strings.TrimSpace(
			r.PathValue("artistID"),
		),
	)
	if err != nil || artistID <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"artistID must be a positive integer",
		)
		return
	}

	r.Body = http.MaxBytesReader(
		w,
		r.Body,
		adminCatalogArtistMediaRequestMaxBytes,
	)

	if err := r.ParseMultipartForm(16 << 20); err != nil {
		var maxBytesErr *http.MaxBytesError

		if errors.As(err, &maxBytesErr) {
			WriteError(
				w,
				http.StatusRequestEntityTooLarge,
				"REQUEST_TOO_LARGE",
				"artist media upload is too large",
			)
			return
		}

		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_MULTIPART_FORM",
			"invalid artist media upload",
		)
		return
	}

	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}

	var newlyUploaded []adminCatalogUploadedArtistAsset

	cleanupNewUploads := func() {
		for _, asset := range newlyUploaded {
			if err := h.CloudinaryService.DeleteAsset(
				r.Context(),
				asset.PublicID,
				asset.ResourceType,
			); err != nil {
				log.Printf(
					"AdminCatalog.UpdateArtistMedia: failed to clean up new R2 asset %q: %v",
					asset.PublicID,
					err,
				)
			}
		}
	}

	var input services.AdminUpdateArtistMediaInput

	input.ArtistID = artistID

	profileImage, err :=
		openAdminCatalogArtistMediaFile(
			r.MultipartForm,
			"profile_image",
			adminCatalogArtistImageMaxBytes,
			allowedArtistImageTypes(),
		)
	if err != nil {
		writeAdminCatalogArtistMediaValidationError(
			w,
			err,
		)
		return
	}

	if profileImage != nil {
		defer profileImage.File.Close()

		uploaded, err :=
			h.CloudinaryService.UploadImage(
				r.Context(),
				profileImage.File,
				profileImage.Header.Filename,
				"artists/profile-images",
			)
		if err != nil {
			log.Printf(
				"AdminCatalog.UpdateArtistMedia: profile image upload failed: %v",
				err,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"UPLOAD_FAILED",
				"failed to upload artist profile image",
			)
			return
		}

		input.ProfileImage =
			&services.ArtistMediaAsset{
				URL: uploaded.URL,

				PublicID: uploaded.PublicID,
			}

		newlyUploaded = append(
			newlyUploaded,
			adminCatalogUploadedArtistAsset{
				PublicID: uploaded.PublicID,

				ResourceType: "image",
			},
		)
	}

	heroVideo, err :=
		openAdminCatalogArtistMediaFile(
			r.MultipartForm,
			"hero_video",
			adminCatalogArtistVideoMaxBytes,
			allowedArtistVideoTypes(),
		)
	if err != nil {
		cleanupNewUploads()

		writeAdminCatalogArtistMediaValidationError(
			w,
			err,
		)
		return
	}

	if heroVideo != nil {
		defer heroVideo.File.Close()

		uploaded, err :=
			h.CloudinaryService.UploadVideo(
				r.Context(),
				heroVideo.File,
				heroVideo.Header.Filename,
				"artists/hero-videos",
			)
		if err != nil {
			cleanupNewUploads()

			log.Printf(
				"AdminCatalog.UpdateArtistMedia: hero video upload failed: %v",
				err,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"UPLOAD_FAILED",
				"failed to upload artist hero video",
			)
			return
		}

		input.HeroVideo =
			&services.ArtistMediaAsset{
				URL: uploaded.URL,

				PublicID: uploaded.PublicID,
			}

		newlyUploaded = append(
			newlyUploaded,
			adminCatalogUploadedArtistAsset{
				PublicID: uploaded.PublicID,

				ResourceType: "video",
			},
		)
	}

	heroPoster, err :=
		openAdminCatalogArtistMediaFile(
			r.MultipartForm,
			"hero_video_poster",
			adminCatalogArtistImageMaxBytes,
			allowedArtistImageTypes(),
		)
	if err != nil {
		cleanupNewUploads()

		writeAdminCatalogArtistMediaValidationError(
			w,
			err,
		)
		return
	}

	if heroPoster != nil {
		defer heroPoster.File.Close()

		uploaded, err :=
			h.CloudinaryService.UploadImage(
				r.Context(),
				heroPoster.File,
				heroPoster.Header.Filename,
				"artists/hero-posters",
			)
		if err != nil {
			cleanupNewUploads()

			log.Printf(
				"AdminCatalog.UpdateArtistMedia: hero poster upload failed: %v",
				err,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"UPLOAD_FAILED",
				"failed to upload artist hero video poster",
			)
			return
		}

		input.HeroVideoPoster =
			&services.ArtistMediaAsset{
				URL: uploaded.URL,

				PublicID: uploaded.PublicID,
			}

		newlyUploaded = append(
			newlyUploaded,
			adminCatalogUploadedArtistAsset{
				PublicID: uploaded.PublicID,

				ResourceType: "image",
			},
		)
	}

	if input.ProfileImage == nil &&
		input.HeroVideo == nil &&
		input.HeroVideoPoster == nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"ARTIST_MEDIA_REQUIRED",
			"at least one artist media file is required",
		)
		return
	}

	result, err :=
		h.Service.UpdateArtistMedia(
			r.Context(),
			actorUserID,
			input,
		)
	if err != nil {
		cleanupNewUploads()

		switch {
		case errors.Is(
			err,
			services.ErrAdminCatalogArtistRequired,
		):
			WriteError(
				w,
				http.StatusBadRequest,
				"VALIDATION_ERROR",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminCatalogArtistMediaRequired,
		):
			WriteError(
				w,
				http.StatusBadRequest,
				"ARTIST_MEDIA_REQUIRED",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminCatalogArtistNotFound,
		):
			WriteError(
				w,
				http.StatusNotFound,
				"ARTIST_NOT_FOUND",
				"artist not found",
			)

		default:
			log.Printf(
				"AdminCatalog.UpdateArtistMedia: persistence failed for artist %d: %v",
				artistID,
				err,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"INTERNAL_ERROR",
				"failed to update artist media",
			)
		}

		return
	}

	// PostgreSQL + audit have committed at this point. Old Cloudinary assets
	// can now be removed without risking a database reference to a deleted
	// object.
	type replacedAsset struct {
		PublicID     string
		ResourceType string
	}

	var replaced []replacedAsset

	if input.ProfileImage != nil &&
		result.Previous.ProfileImagePublicID != "" &&
		result.Previous.ProfileImagePublicID !=
			input.ProfileImage.PublicID {
		replaced = append(
			replaced,
			replacedAsset{
				PublicID: result.Previous.ProfileImagePublicID,

				ResourceType: "image",
			},
		)
	}

	if input.HeroVideo != nil &&
		result.Previous.HeroVideoPublicID != "" &&
		result.Previous.HeroVideoPublicID !=
			input.HeroVideo.PublicID {
		replaced = append(
			replaced,
			replacedAsset{
				PublicID: result.Previous.HeroVideoPublicID,

				ResourceType: "video",
			},
		)
	}

	if input.HeroVideoPoster != nil &&
		result.Previous.HeroVideoPosterPublicID != "" &&
		result.Previous.HeroVideoPosterPublicID !=
			input.HeroVideoPoster.PublicID {
		replaced = append(
			replaced,
			replacedAsset{
				PublicID: result.Previous.HeroVideoPosterPublicID,

				ResourceType: "image",
			},
		)
	}

	for _, asset := range replaced {
		if err := h.CloudinaryService.DeleteAsset(
			r.Context(),
			asset.PublicID,
			asset.ResourceType,
		); err != nil {
			// The database mutation is already committed. Cleanup failure must
			// therefore be logged rather than converting a successful update
			// into a misleading HTTP failure.
			log.Printf(
				"AdminCatalog.UpdateArtistMedia: failed to remove replaced asset %q: %v",
				asset.PublicID,
				err,
			)
		}
	}

	WriteJSON(
		w,
		http.StatusOK,
		result,
	)
}

type adminCatalogArtistMediaFile struct {
	File multipart.File

	Header *multipart.FileHeader
}

func openAdminCatalogArtistMediaFile(
	form *multipart.Form,
	field string,
	maxBytes int64,
	allowedTypes map[string]struct{},
) (*adminCatalogArtistMediaFile, error) {
	if form == nil {
		return nil, nil
	}

	headers := form.File[field]

	if len(headers) == 0 {
		return nil, nil
	}

	if len(headers) > 1 {
		return nil, fmt.Errorf(
			"%s accepts only one file",
			field,
		)
	}

	header := headers[0]

	if header.Size <= 0 {
		return nil, fmt.Errorf(
			"%s file is empty",
			field,
		)
	}

	if header.Size > maxBytes {
		return nil, fmt.Errorf(
			"%s exceeds the maximum allowed size",
			field,
		)
	}

	file, err := header.Open()
	if err != nil {
		return nil, fmt.Errorf(
			"failed to open %s",
			field,
		)
	}

	buffer := make([]byte, 512)

	n, readErr := file.Read(buffer)
	if readErr != nil &&
		!errors.Is(readErr, io.EOF) {
		file.Close()

		return nil, fmt.Errorf(
			"failed to inspect %s",
			field,
		)
	}

	contentType := http.DetectContentType(
		buffer[:n],
	)

	if _, ok := allowedTypes[contentType]; !ok {
		file.Close()

		return nil, fmt.Errorf(
			"%s has an unsupported media type",
			field,
		)
	}

	if _, err := file.Seek(0, io.SeekStart); err != nil {
		file.Close()

		return nil, fmt.Errorf(
			"failed to prepare %s",
			field,
		)
	}

	return &adminCatalogArtistMediaFile{
		File: file,

		Header: header,
	}, nil
}

func writeAdminCatalogArtistMediaValidationError(
	w http.ResponseWriter,
	err error,
) {
	WriteError(
		w,
		http.StatusBadRequest,
		"INVALID_ARTIST_MEDIA",
		err.Error(),
	)
}
