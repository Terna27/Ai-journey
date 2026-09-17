package handler

import (
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"

	"music-api/internal/middleware"

	"music-api/internal/services"
)

type PlatformSettingsHandler struct {
	Service           *services.PlatformSettingsService
	CloudinaryService *services.CloudinaryService
}

func NewPlatformSettingsHandler(
	service *services.PlatformSettingsService,
	cloudinaryService *services.CloudinaryService,
) *PlatformSettingsHandler {
	return &PlatformSettingsHandler{
		Service:           service,
		CloudinaryService: cloudinaryService,
	}
}

// GetPublicSettings returns the safe platform identity used by all clients.
//
// This endpoint is intentionally public because branding is needed before a
// user signs in. Administrative metadata and Cloudinary management IDs never
// cross this boundary.
func (h *PlatformSettingsHandler) GetPublicSettings(
	w http.ResponseWriter,
	r *http.Request,
) {
	settings, err :=
		h.Service.GetPublicSettings(
			r.Context(),
		)

	if err != nil {
		log.Printf(
			"GetPublicPlatformSettings failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"PLATFORM_SETTINGS_FAILED",
			"failed to load platform settings",
		)

		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		settings,
	)
}

type updatePlatformSettingsRequest struct {
	PlatformName string `json:"platform_name"`
}

// UpdateNameForAdmin changes the public platform name.
//
// PATCH /api/v1/admin/platform/settings
//
// Authentication and SUPER_ADMIN authorization are enforced in cmd/server
// before this handler is reached.
func (h *PlatformSettingsHandler) UpdateNameForAdmin(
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

	r.Body = http.MaxBytesReader(
		w,
		r.Body,
		4096,
	)

	defer r.Body.Close()

	var req updatePlatformSettingsRequest

	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(&req); err != nil {
		var maxBytesErr *http.MaxBytesError

		if errors.As(
			err,
			&maxBytesErr,
		) {
			WriteError(
				w,
				http.StatusRequestEntityTooLarge,
				"REQUEST_TOO_LARGE",
				"request body is too large",
			)
			return
		}

		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	var extra any

	if err := decoder.Decode(&extra); !errors.Is(err, io.EOF) {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"request body must contain exactly one JSON object",
		)
		return
	}

	settings, err :=
		h.Service.UpdatePlatformNameForAdmin(
			r.Context(),
			userID,
			req.PlatformName,
		)

	if err != nil {
		if services.IsPlatformSettingsValidationError(
			err,
		) {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_PLATFORM_SETTINGS",
				err.Error(),
			)
			return
		}

		log.Printf(
			"UpdatePlatformNameForAdmin failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"PLATFORM_SETTINGS_UPDATE_FAILED",
			"failed to update platform settings",
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		settings,
	)
}
