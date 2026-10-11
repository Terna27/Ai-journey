package handler

import (
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"path/filepath"
	"strings"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

const (
	maxPlatformLogoSize        int64 = 5 << 20
	maxPlatformLogoRequestSize int64 = maxPlatformLogoSize + (1 << 20)

	platformLogoMinDimension = 256
	platformLogoMaxDimension = 4096
)

type validatedPlatformLogo struct {
	File   multipart.File
	Header *multipart.FileHeader
}

// UpdateLogoForAdmin replaces the platform's public logo.
//
// PATCH /api/v1/admin/platform/settings/logo
// multipart field: logo
//
// The route is protected by JWTAuth + RequireSuperAdmin.
func (h *PlatformSettingsHandler) UpdateLogoForAdmin(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)
	if !ok {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	if h.CloudinaryService == nil {
		log.Printf(
			"UpdatePlatformLogoForAdmin: R2 media storage service is unavailable",
		)

		WriteError(
			w,
			http.StatusServiceUnavailable,
			"MEDIA_SERVICE_UNAVAILABLE",
			"platform logo media service is unavailable",
		)
		return
	}

	r.Body = http.MaxBytesReader(
		w,
		r.Body,
		maxPlatformLogoRequestSize,
	)

	if err := r.ParseMultipartForm(1 << 20); err != nil {
		var maxBytesErr *http.MaxBytesError

		if errors.As(err, &maxBytesErr) {
			WriteError(
				w,
				http.StatusRequestEntityTooLarge,
				"LOGO_TOO_LARGE",
				"platform logo must not exceed 5 MB",
			)
			return
		}

		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_MULTIPART_REQUEST",
			"invalid platform logo upload",
		)
		return
	}

	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}

	logo, err := validatePlatformLogoUpload(r.MultipartForm)
	if err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_PLATFORM_LOGO",
			err.Error(),
		)
		return
	}
	defer logo.File.Close()

	uploaded, err :=
		h.CloudinaryService.UploadObjectAtKey(
			r.Context(),
			services.MediaUploadInput{
				File:         logo.File,
				Filename:     "logo" + filepath.Ext(logo.Header.Filename),
				Folder:       "platform/branding",
				ExpectedType: "image",
				SizeBytes:    logo.Header.Size,
			},
			"platform/branding/logo"+strings.ToLower(filepath.Ext(logo.Header.Filename)),
		)
	if err != nil {
		log.Printf(
			"UpdatePlatformLogoForAdmin: R2 upload failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"LOGO_UPLOAD_FAILED",
			"failed to upload platform logo",
		)
		return
	}

	result, err :=
		h.Service.UpdatePlatformLogoForAdmin(
			r.Context(),
			userID,
			uploaded.URL,
			uploaded.PublicID,
		)
	if err != nil {
		log.Printf(
			"UpdatePlatformLogoForAdmin: persistence failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"PLATFORM_LOGO_UPDATE_FAILED",
			"failed to update platform logo",
		)
		return
	}

	previousPublicID := result.PreviousLogoPublicID

	if previousPublicID != nil {
		oldID := strings.TrimSpace(*previousPublicID)

		if oldID != "" &&
			oldID != uploaded.PublicID {
			if cleanupErr :=
				h.CloudinaryService.DeleteAsset(
					r.Context(),
					oldID,
					"image",
				); cleanupErr != nil {
				// The database has already committed. Do not report the
				// branding update as failed because old-asset cleanup failed.
				log.Printf(
					"UpdatePlatformLogoForAdmin: failed to delete previous logo %q: %v",
					oldID,
					cleanupErr,
				)
			}
		}
	}

	WriteJSON(
		w,
		http.StatusOK,
		result.PublicSettings,
	)
}

func validatePlatformLogoUpload(
	form *multipart.Form,
) (*validatedPlatformLogo, error) {
	if form == nil {
		return nil,
			fmt.Errorf(
				"multipart form is required",
			)
	}

	files := form.File["logo"]

	if len(files) != 1 {
		return nil,
			fmt.Errorf(
				"exactly one logo file is required",
			)
	}

	// The branding endpoint accepts only the logo field.
	for field := range form.File {
		if field != "logo" {
			return nil,
				fmt.Errorf(
					"unexpected file field %q",
					field,
				)
		}
	}

	if len(form.Value) != 0 {
		return nil,
			fmt.Errorf(
				"unexpected form fields are not allowed",
			)
	}

	header := files[0]

	if header.Size <= 0 {
		return nil,
			fmt.Errorf(
				"platform logo file is empty",
			)
	}

	if header.Size > maxPlatformLogoSize {
		return nil,
			fmt.Errorf(
				"platform logo must not exceed 5 MB",
			)
	}

	extension :=
		strings.ToLower(
			filepath.Ext(
				strings.TrimSpace(
					header.Filename,
				),
			),
		)

	switch extension {
	case ".jpg", ".jpeg", ".png":
	default:
		return nil,
			fmt.Errorf(
				"platform logo must be a JPEG or PNG image",
			)
	}

	file, err := header.Open()
	if err != nil {
		return nil,
			fmt.Errorf(
				"could not open platform logo",
			)
	}

	valid := false

	defer func() {
		if !valid {
			_ = file.Close()
		}
	}()

	signature := make([]byte, 512)

	n, err := io.ReadFull(file, signature)
	if err != nil &&
		!errors.Is(err, io.EOF) &&
		!errors.Is(err, io.ErrUnexpectedEOF) {
		return nil,
			fmt.Errorf(
				"could not inspect platform logo",
			)
	}

	signature = signature[:n]

	if len(signature) == 0 {
		return nil,
			fmt.Errorf(
				"platform logo file is empty",
			)
	}

	contentType :=
		http.DetectContentType(signature)

	switch contentType {
	case "image/jpeg":
		if extension != ".jpg" &&
			extension != ".jpeg" {
			return nil,
				fmt.Errorf(
					"platform logo content does not match its file extension",
				)
		}

	case "image/png":
		if extension != ".png" {
			return nil,
				fmt.Errorf(
					"platform logo content does not match its file extension",
				)
		}

	default:
		return nil,
			fmt.Errorf(
				"platform logo must contain a valid JPEG or PNG image",
			)
	}

	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return nil,
			fmt.Errorf(
				"could not inspect platform logo",
			)
	}

	config, format, err := image.DecodeConfig(file)
	if err != nil {
		return nil,
			fmt.Errorf(
				"platform logo is not a valid JPEG or PNG image",
			)
	}

	if extension == ".png" && format != "png" {
		return nil,
			fmt.Errorf(
				"platform logo content does not match its file extension",
			)
	}

	if (extension == ".jpg" ||
		extension == ".jpeg") &&
		format != "jpeg" {
		return nil,
			fmt.Errorf(
				"platform logo content does not match its file extension",
			)
	}

	if config.Width < platformLogoMinDimension ||
		config.Height < platformLogoMinDimension {
		return nil,
			fmt.Errorf(
				"platform logo width and height must each be at least 256 pixels",
			)
	}

	if config.Width > platformLogoMaxDimension ||
		config.Height > platformLogoMaxDimension {
		return nil,
			fmt.Errorf(
				"platform logo width and height must not exceed 4096 pixels",
			)
	}

	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return nil,
			fmt.Errorf(
				"could not prepare platform logo for upload",
			)
	}

	valid = true

	return &validatedPlatformLogo{
		File:   file,
		Header: header,
	}, nil
}
