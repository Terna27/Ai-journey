package handler

import (
	"errors"
	"fmt"
	"log"
	"mime/multipart"
	"net/http"
	"path/filepath"
	"strings"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

const (
	maxPlatformGenreVideoSize int64 = 50 << 20

	maxPlatformGenreVideoRequestSize int64 = maxPlatformGenreVideoSize +
		(1 << 20)
)

type PlatformGenreMediaHandler struct {
	Service *services.PlatformGenreMediaService

	CloudinaryService *services.CloudinaryService
}

func NewPlatformGenreMediaHandler(
	service *services.PlatformGenreMediaService,
	cloudinaryService *services.CloudinaryService,
) *PlatformGenreMediaHandler {
	return &PlatformGenreMediaHandler{
		Service:           service,
		CloudinaryService: cloudinaryService,
	}
}

func (h *PlatformGenreMediaHandler) GetPublic(
	w http.ResponseWriter,
	r *http.Request,
) {
	media, err := h.Service.GetPublic(r.Context())
	if err != nil {
		log.Printf("GetPlatformGenreMedia failed: %v", err)
		WriteError(
			w,
			http.StatusInternalServerError,
			"GENRE_MEDIA_FAILED",
			"failed to load genre media",
		)
		return
	}

	WriteJSON(w, http.StatusOK, media)
}

func (h *PlatformGenreMediaHandler) UpdateVideoForAdmin(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok := middleware.UserIDFromContext(r.Context())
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
		WriteError(
			w,
			http.StatusServiceUnavailable,
			"MEDIA_SERVICE_UNAVAILABLE",
			"genre media service is unavailable",
		)
		return
	}

	r.Body = http.MaxBytesReader(
		w,
		r.Body,
		maxPlatformGenreVideoRequestSize,
	)

	if err := r.ParseMultipartForm(1 << 20); err != nil {
		var maxBytesErr *http.MaxBytesError
		if errors.As(err, &maxBytesErr) {
			WriteError(
				w,
				http.StatusRequestEntityTooLarge,
				"GENRE_VIDEO_TOO_LARGE",
				"genre video must not exceed 50 MB",
			)
			return
		}

		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_MULTIPART_REQUEST",
			"invalid genre video upload",
		)
		return
	}

	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}

	video, err := validateGenreVideo(r.MultipartForm)
	if err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_GENRE_VIDEO",
			err.Error(),
		)
		return
	}
	defer video.File.Close()

	uploaded, err := h.CloudinaryService.UploadVideo(
		r.Context(),
		video.File,
		video.Header.Filename,
		"platform/genre",
	)
	if err != nil {
		log.Printf("genre video Cloudinary upload failed: %v", err)
		WriteError(
			w,
			http.StatusInternalServerError,
			"GENRE_VIDEO_UPLOAD_FAILED",
			"failed to upload genre video",
		)
		return
	}

	result, err := h.Service.UpdateVideoForAdmin(
		r.Context(),
		userID,
		uploaded.URL,
		uploaded.PublicID,
	)
	if err != nil {
		_ = h.CloudinaryService.DeleteAsset(
			r.Context(),
			uploaded.PublicID,
			"video",
		)
		log.Printf("genre video persistence failed: %v", err)
		WriteError(
			w,
			http.StatusInternalServerError,
			"GENRE_VIDEO_UPDATE_FAILED",
			"failed to update genre video",
		)
		return
	}

	if result.PreviousVideoPublicID != nil {
		oldID := strings.TrimSpace(*result.PreviousVideoPublicID)
		if oldID != "" && oldID != uploaded.PublicID {
			if cleanupErr := h.CloudinaryService.DeleteAsset(
				r.Context(),
				oldID,
				"video",
			); cleanupErr != nil {
				log.Printf(
					"failed to remove previous genre video %q: %v",
					oldID,
					cleanupErr,
				)
			}
		}
	}

	WriteJSON(w, http.StatusOK, result.Media)
}

type validatedGenreVideo struct {
	File multipart.File

	Header *multipart.FileHeader
}

func validateGenreVideo(
	form *multipart.Form,
) (*validatedGenreVideo, error) {
	if form == nil {
		return nil, fmt.Errorf("multipart form is required")
	}

	files := form.File["video"]
	if len(files) != 1 {
		return nil, fmt.Errorf("exactly one video file is required")
	}

	for field := range form.File {
		if field != "video" {
			return nil, fmt.Errorf("unexpected file field %q", field)
		}
	}

	if len(form.Value) != 0 {
		return nil, fmt.Errorf("unexpected form fields are not allowed")
	}

	header := files[0]
	if header.Size <= 0 {
		return nil, fmt.Errorf("genre video file is empty")
	}

	if header.Size > maxPlatformGenreVideoSize {
		return nil, fmt.Errorf("genre video must not exceed 50 MB")
	}

	ext := strings.ToLower(filepath.Ext(header.Filename))
	switch ext {
	case ".mp4", ".webm", ".mov":
	default:
		return nil, fmt.Errorf("genre video must be MP4, WebM, or MOV")
	}

	file, err := header.Open()
	if err != nil {
		return nil, fmt.Errorf("open genre video: %w", err)
	}

	return &validatedGenreVideo{
		File:   file,
		Header: header,
	}, nil
}
