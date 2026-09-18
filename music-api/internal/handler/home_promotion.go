package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"
	"time"

	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/services"
)

const (
	maxHomePromotionRequestSize = int64(80 << 20)

	maxHomePromotionVideoSize = int64(50 << 20)

	maxHomePromotionPosterSize = int64(10 << 20)
)

type HomePromotionHandler struct {
	service           *services.HomePromotionService
	CloudinaryService *services.CloudinaryService
}

func NewHomePromotionHandler(
	service *services.HomePromotionService,
	cloudinaryService *services.CloudinaryService,
) *HomePromotionHandler {
	return &HomePromotionHandler{
		service:           service,
		CloudinaryService: cloudinaryService,
	}
}

func writePromotionJSON(
	w http.ResponseWriter,
	status int,
	value any,
) {
	w.Header().Set(
		"Content-Type",
		"application/json",
	)
	w.WriteHeader(status)

	_ = json.NewEncoder(w).
		Encode(value)
}

func writePromotionError(
	w http.ResponseWriter,
	status int,
	message string,
) {
	WriteError(
		w,
		status,
		"HOME_PROMOTION_ERROR",
		message,
	)
}

func (h *HomePromotionHandler) GetPublic(
	w http.ResponseWriter,
	r *http.Request,
) {
	result, err :=
		h.service.PublicHome(
			r.Context(),
		)
	if err != nil {
		writePromotionError(
			w,
			http.StatusInternalServerError,
			"unable to load home promotions",
		)
		return
	}

	writePromotionJSON(
		w,
		http.StatusOK,
		result,
	)
}

func (h *HomePromotionHandler) ListAdmin(
	w http.ResponseWriter,
	r *http.Request,
) {
	result, err :=
		h.service.ListAdmin(
			r.Context(),
		)
	if err != nil {
		writePromotionError(
			w,
			http.StatusInternalServerError,
			"unable to load promotions",
		)
		return
	}

	writePromotionJSON(
		w,
		http.StatusOK,
		map[string]any{
			"promotions": result,
		},
	)
}

func (h *HomePromotionHandler) CreateAdmin(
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

	var input models.CreateHomePromotionInput

	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err :=
		decoder.Decode(&input); err != nil {
		writePromotionError(
			w,
			http.StatusBadRequest,
			"invalid request body",
		)
		return
	}

	adminID := int64(userID)

	result, err :=
		h.service.CreateAdmin(
			r.Context(),
			input,
			&adminID,
		)
	if err != nil {
		writePromotionError(
			w,
			http.StatusBadRequest,
			err.Error(),
		)
		return
	}

	writePromotionJSON(
		w,
		http.StatusCreated,
		result,
	)
}

func (h *HomePromotionHandler) CreateAdminWithMedia(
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
			"promotion media service is unavailable",
		)
		return
	}

	r.Body =
		http.MaxBytesReader(
			w,
			r.Body,
			maxHomePromotionRequestSize,
		)

	if err :=
		r.ParseMultipartForm(
			2 << 20,
		); err != nil {
		var maxBytesErr *http.MaxBytesError

		if errors.As(
			err,
			&maxBytesErr,
		) {
			WriteError(
				w,
				http.StatusRequestEntityTooLarge,
				"PROMOTION_MEDIA_TOO_LARGE",
				"promotion upload is too large",
			)
			return
		}

		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_MULTIPART_REQUEST",
			"invalid promotion upload",
		)
		return
	}

	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}

	input, err :=
		parsePromotionMultipartValues(
			r.MultipartForm,
		)
	if err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_PROMOTION",
			err.Error(),
		)
		return
	}

	video, err :=
		openOptionalArtistFile(
			r.MultipartForm,
			"video",
			maxHomePromotionVideoSize,
			allowedArtistVideoTypes(),
		)
	if err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_PROMOTION_VIDEO",
			err.Error(),
		)
		return
	}

	poster, err :=
		openOptionalArtistFile(
			r.MultipartForm,
			"poster",
			maxHomePromotionPosterSize,
			allowedArtistImageTypes(),
		)
	if err != nil {
		if video != nil {
			_ = video.File.Close()
		}

		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_PROMOTION_POSTER",
			err.Error(),
		)
		return
	}

	type uploadedAsset struct {
		publicID     string
		resourceType string
	}

	uploadedAssets :=
		make([]uploadedAsset, 0, 2)

	cleanupUploads := func() {
		for index :=
			len(uploadedAssets) - 1; index >= 0; index-- {
			asset :=
				uploadedAssets[index]

			if cleanupErr :=
				h.CloudinaryService.DeleteAsset(
					r.Context(),
					asset.publicID,
					asset.resourceType,
				); cleanupErr != nil {
				log.Printf(
					"promotion cleanup failed for %q: %v",
					asset.publicID,
					cleanupErr,
				)
			}
		}
	}

	if video != nil {
		defer video.File.Close()

		result, uploadErr :=
			h.CloudinaryService.UploadVideo(
				r.Context(),
				video.File,
				video.Header.Filename,
				"platform/home-promotions/videos",
			)
		if uploadErr != nil {
			WriteError(
				w,
				http.StatusInternalServerError,
				"PROMOTION_VIDEO_UPLOAD_FAILED",
				"failed to upload promotion video",
			)
			return
		}

		input.VideoURL =
			stringPointer(result.URL)

		input.VideoPublicID =
			stringPointer(
				result.PublicID,
			)

		uploadedAssets =
			append(
				uploadedAssets,
				uploadedAsset{
					publicID:     result.PublicID,
					resourceType: "video",
				},
			)
	}

	if poster != nil {
		defer poster.File.Close()

		result, uploadErr :=
			h.CloudinaryService.UploadImage(
				r.Context(),
				poster.File,
				poster.Header.Filename,
				"platform/home-promotions/posters",
			)
		if uploadErr != nil {
			cleanupUploads()

			WriteError(
				w,
				http.StatusInternalServerError,
				"PROMOTION_POSTER_UPLOAD_FAILED",
				"failed to upload promotion poster",
			)
			return
		}

		input.PosterURL =
			stringPointer(result.URL)

		input.PosterPublicID =
			stringPointer(
				result.PublicID,
			)

		uploadedAssets =
			append(
				uploadedAssets,
				uploadedAsset{
					publicID:     result.PublicID,
					resourceType: "image",
				},
			)
	}

	adminID :=
		int64(userID)

	result, err :=
		h.service.CreateAdmin(
			r.Context(),
			input,
			&adminID,
		)
	if err != nil {
		cleanupUploads()

		WriteError(
			w,
			http.StatusBadRequest,
			"PROMOTION_CREATE_FAILED",
			err.Error(),
		)
		return
	}

	WriteJSON(
		w,
		http.StatusCreated,
		result,
	)
}

func parsePromotionMultipartValues(
	form *multipart.Form,
) (
	models.CreateHomePromotionInput,
	error,
) {
	if form == nil {
		return models.CreateHomePromotionInput{},
			fmt.Errorf(
				"multipart form is required",
			)
	}

	value := func(
		key string,
	) string {
		values :=
			form.Value[key]

		if len(values) == 0 {
			return ""
		}

		return strings.TrimSpace(
			values[0],
		)
	}

	input :=
		models.CreateHomePromotionInput{
			Placement:   value("placement"),
			ContentType: value("content_type"),
			Title:       value("title"),
		}

	if v := value("subtitle"); v != "" {
		input.Subtitle =
			stringPointer(v)
	}

	if v := value("target_type"); v != "" {
		input.TargetType =
			stringPointer(v)
	}

	if v := value("target_url"); v != "" {
		input.TargetURL =
			stringPointer(v)
	}

	if v := value("cta_label"); v != "" {
		input.CTALabel =
			stringPointer(v)
	}

	if v := value("target_id"); v != "" {
		id, err :=
			strconv.ParseInt(
				v,
				10,
				64,
			)
		if err != nil || id <= 0 {
			return input,
				fmt.Errorf(
					"target_id must be a positive integer",
				)
		}

		input.TargetID =
			&id
	}

	if v := value("priority"); v != "" {
		priority, err :=
			strconv.Atoi(v)
		if err != nil {
			return input,
				fmt.Errorf(
					"priority must be an integer",
				)
		}

		input.Priority =
			priority
	}

	if v := value("is_active"); v != "" {
		active, err :=
			strconv.ParseBool(v)
		if err != nil {
			return input,
				fmt.Errorf(
					"is_active must be true or false",
				)
		}

		input.IsActive =
			active
	}

	if v := value("starts_at"); v != "" {
		parsed, err :=
			time.Parse(
				time.RFC3339,
				v,
			)
		if err != nil {
			return input,
				fmt.Errorf(
					"starts_at must be RFC3339",
				)
		}

		input.StartsAt =
			&parsed
	}

	if v := value("ends_at"); v != "" {
		parsed, err :=
			time.Parse(
				time.RFC3339,
				v,
			)
		if err != nil {
			return input,
				fmt.Errorf(
					"ends_at must be RFC3339",
				)
		}

		input.EndsAt =
			&parsed
	}

	return input, nil
}

func stringPointer(
	value string,
) *string {
	return &value
}

func (h *HomePromotionHandler) SetActiveAdmin(
	w http.ResponseWriter,
	r *http.Request,
) {
	id, err :=
		strconv.ParseInt(
			r.PathValue("id"),
			10,
			64,
		)
	if err != nil || id <= 0 {
		writePromotionError(
			w,
			http.StatusBadRequest,
			"invalid promotion id",
		)
		return
	}

	var input struct {
		IsActive bool `json:"is_active"`
	}

	if err :=
		json.NewDecoder(r.Body).
			Decode(&input); err != nil {
		writePromotionError(
			w,
			http.StatusBadRequest,
			"invalid request body",
		)
		return
	}

	result, err :=
		h.service.SetActiveAdmin(
			r.Context(),
			id,
			input.IsActive,
		)
	if err != nil {
		writePromotionError(
			w,
			http.StatusInternalServerError,
			"unable to update promotion",
		)
		return
	}

	writePromotionJSON(
		w,
		http.StatusOK,
		result,
	)
}

func (h *HomePromotionHandler) DeleteAdmin(
	w http.ResponseWriter,
	r *http.Request,
) {
	id, err :=
		strconv.ParseInt(
			r.PathValue("id"),
			10,
			64,
		)
	if err != nil || id <= 0 {
		writePromotionError(
			w,
			http.StatusBadRequest,
			"invalid promotion id",
		)
		return
	}

	if err :=
		h.service.DeleteAdmin(
			r.Context(),
			id,
		); err != nil {
		writePromotionError(
			w,
			http.StatusInternalServerError,
			"unable to delete promotion",
		)
		return
	}

	w.WriteHeader(
		http.StatusNoContent,
	)
}
