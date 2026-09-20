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
	maxPlatformMoodVideoSize int64 = 50 << 20

	maxPlatformMoodVideoRequestSize int64 = maxPlatformMoodVideoSize +
		(1 << 20)
)

type PlatformMoodMediaHandler struct {
	Service *services.PlatformMoodMediaService

	CloudinaryService *services.CloudinaryService
}

func NewPlatformMoodMediaHandler(
	service *services.PlatformMoodMediaService,
	cloudinaryService *services.CloudinaryService,
) *PlatformMoodMediaHandler {
	return &PlatformMoodMediaHandler{
		Service: service,

		CloudinaryService: cloudinaryService,
	}
}

func (h *PlatformMoodMediaHandler) GetPublic(
	w http.ResponseWriter,
	r *http.Request,
) {
	media, err :=
		h.Service.GetPublic(
			r.Context(),
		)

	if err != nil {
		log.Printf(
			"GetPlatformMoodMedia failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"MOOD_MEDIA_FAILED",
			"failed to load mood media",
		)

		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		media,
	)
}

func (h *PlatformMoodMediaHandler) UpdateVideoForAdmin(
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
		WriteError(
			w,
			http.StatusServiceUnavailable,
			"MEDIA_SERVICE_UNAVAILABLE",
			"mood media service is unavailable",
		)

		return
	}

	r.Body =
		http.MaxBytesReader(
			w,
			r.Body,
			maxPlatformMoodVideoRequestSize,
		)

	if err :=
		r.ParseMultipartForm(
			1 << 20,
		); err != nil {
		var maxBytesErr *http.MaxBytesError

		if errors.As(
			err,
			&maxBytesErr,
		) {
			WriteError(
				w,
				http.StatusRequestEntityTooLarge,
				"MOOD_VIDEO_TOO_LARGE",
				"mood video must not exceed 50 MB",
			)

			return
		}

		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_MULTIPART_REQUEST",
			"invalid mood video upload",
		)

		return
	}

	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}

	video, err :=
		validateMoodVideo(
			r.MultipartForm,
		)

	if err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_MOOD_VIDEO",
			err.Error(),
		)

		return
	}

	defer video.File.Close()

	uploaded, err :=
		h.CloudinaryService.UploadVideo(
			r.Context(),
			video.File,
			video.Header.Filename,
			"platform/mood",
		)

	if err != nil {
		log.Printf(
			"mood video Cloudinary upload failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"MOOD_VIDEO_UPLOAD_FAILED",
			"failed to upload mood video",
		)

		return
	}

	result, err :=
		h.Service.UpdateVideoForAdmin(
			r.Context(),
			userID,
			uploaded.URL,
			uploaded.PublicID,
		)

	if err != nil {
		_ =
			h.CloudinaryService.DeleteAsset(
				r.Context(),
				uploaded.PublicID,
				"video",
			)

		log.Printf(
			"mood video persistence failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"MOOD_VIDEO_UPDATE_FAILED",
			"failed to update mood video",
		)

		return
	}

	if result.PreviousVideoPublicID != nil {
		oldID :=
			strings.TrimSpace(
				*result.PreviousVideoPublicID,
			)

		if oldID != "" &&
			oldID != uploaded.PublicID {
			if cleanupErr :=
				h.CloudinaryService.DeleteAsset(
					r.Context(),
					oldID,
					"video",
				); cleanupErr != nil {
				log.Printf(
					"failed to remove previous mood video %q: %v",
					oldID,
					cleanupErr,
				)
			}
		}
	}

	WriteJSON(
		w,
		http.StatusOK,
		result.Media,
	)
}

type validatedMoodVideo struct {
	File multipart.File

	Header *multipart.FileHeader
}

func validateMoodVideo(
	form *multipart.Form,
) (*validatedMoodVideo, error) {
	if form == nil {
		return nil,
			fmt.Errorf(
				"multipart form is required",
			)
	}

	files := form.File["video"]

	if len(files) != 1 {
		return nil,
			fmt.Errorf(
				"exactly one video file is required",
			)
	}

	for field := range form.File {
		if field != "video" {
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
				"mood video file is empty",
			)
	}

	if header.Size >
		maxPlatformMoodVideoSize {
		return nil,
			fmt.Errorf(
				"mood video must not exceed 50 MB",
			)
	}

	ext :=
		strings.ToLower(
			filepath.Ext(
				header.Filename,
			),
		)

	switch ext {
	case ".mp4",
		".webm",
		".mov":
	default:
		return nil,
			fmt.Errorf(
				"mood video must be MP4, WebM, or MOV",
			)
	}

	file, err :=
		header.Open()

	if err != nil {
		return nil,
			fmt.Errorf(
				"open mood video: %w",
				err,
			)
	}

	return &validatedMoodVideo{
		File: file,

		Header: header,
	}, nil
}
