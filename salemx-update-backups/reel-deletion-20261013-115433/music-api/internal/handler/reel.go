package handler

import (
	"errors"
	"log"
	"net/http"
	"strconv"
	"strings"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

type ReelHandler struct {
	Service *services.ReelService

	ArtistService *services.ArtistService

	MusicService *services.MusicService

	CloudinaryService *services.CloudinaryService
}

func NewReelHandler(
	service *services.ReelService,
	artistService *services.ArtistService,
	musicService *services.MusicService,
	cloudinaryService *services.CloudinaryService,
) *ReelHandler {
	return &ReelHandler{
		Service: service,

		ArtistService: artistService,

		MusicService: musicService,

		CloudinaryService: cloudinaryService,
	}
}

func optionalReelViewerUserID(
	r *http.Request,
) *int {
	userID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)

	if !ok {
		return nil
	}

	return &userID
}

// GetMyReels handles:
//
//	GET /api/v1/me/reels?cursor=<cursor>&limit=20
//
// This endpoint is owner-only and deliberately includes Reel states
// that are not eligible for the public feed.
func (h *ReelHandler) GetMyReels(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		middleware.UserIDFromContext(
			r.Context(),
		)

	if !ok || userID <= 0 {
		WriteError(
			w,
			http.StatusUnauthorized,
			"AUTHENTICATION_REQUIRED",
			"user authentication is required",
		)
		return
	}

	limit := 20

	rawLimit :=
		strings.TrimSpace(
			r.URL.Query().Get("limit"),
		)

	if rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed <= 0 {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_LIMIT",
				"limit must be a positive integer",
			)
			return
		}

		limit = parsed
	}

	cursor :=
		strings.TrimSpace(
			r.URL.Query().Get("cursor"),
		)

	result, err :=
		h.Service.GetMyReels(
			r.Context(),
			int64(userID),
			cursor,
			limit,
		)

	if err != nil {
		switch {
		case errors.Is(
			err,
			services.ErrReelInvalidInput,
		):
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_REELS_REQUEST",
				"invalid My Reels request",
			)
			return

		case errors.Is(
			err,
			services.ErrReelForbidden,
		):
			WriteError(
				w,
				http.StatusUnauthorized,
				"AUTHENTICATION_REQUIRED",
				"user authentication is required",
			)
			return
		}

		log.Printf(
			"GetMyReels user=%d: %v",
			userID,
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"MY_REELS_LOAD_FAILED",
			"failed to load your reels",
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		result,
	)
}

// GetPublicFeed handles:
//
//	GET /api/v1/reels?cursor=<cursor>&limit=20
func (h *ReelHandler) GetPublicFeed(
	w http.ResponseWriter,
	r *http.Request,
) {
	limit := 20

	rawLimit := strings.TrimSpace(
		r.URL.Query().Get("limit"),
	)

	if rawLimit != "" {
		parsed, err := strconv.Atoi(rawLimit)
		if err != nil || parsed <= 0 {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_LIMIT",
				"limit must be a positive integer",
			)
			return
		}

		limit = parsed
	}

	cursor := strings.TrimSpace(
		r.URL.Query().Get("cursor"),
	)

	viewerUserID :=
		optionalReelViewerUserID(r)

	feed := r.URL.Query().Get("feed")

	result, err := h.Service.GetPublicFeed(
		r.Context(),
		cursor,
		limit,
		viewerUserID,
		feed,
	)
	if err != nil {
		switch {
		case errors.Is(
			err,
			services.ErrReelInvalidInput,
		):
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_REELS_REQUEST",
				"invalid reels request",
			)
			return

		case errors.Is(
			err,
			services.ErrReelForbidden,
		):
			WriteError(
				w,
				http.StatusUnauthorized,
				"AUTHENTICATION_REQUIRED",
				"sign in to view Reels from artists you follow",
			)
			return
		}

		log.Printf(
			"GetPublicReelFeed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"REELS_LOAD_FAILED",
			"failed to load reels",
		)

		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		result,
	)
}

// GetPublicByID handles:
//
//	GET /api/v1/reels/{id}
func (h *ReelHandler) GetPublicByID(
	w http.ResponseWriter,
	r *http.Request,
) {
	rawID := strings.TrimSpace(
		r.PathValue("id"),
	)

	id, err := strconv.ParseInt(
		rawID,
		10,
		64,
	)
	if err != nil || id <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL_ID",
			"reel id must be a positive integer",
		)

		return
	}

	viewerUserID :=
		optionalReelViewerUserID(r)

	result, err := h.Service.GetPublicByID(
		r.Context(),
		id,
		viewerUserID,
	)
	if err != nil {
		switch {
		case errors.Is(
			err,
			services.ErrReelNotFound,
		):
			WriteError(
				w,
				http.StatusNotFound,
				"REEL_NOT_FOUND",
				"reel not found",
			)

		case errors.Is(
			err,
			services.ErrReelInvalidInput,
		):
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_REEL_ID",
				"reel id must be a positive integer",
			)

		default:
			log.Printf(
				"GetPublicReelByID id=%d: %v",
				id,
				err,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"REEL_LOAD_FAILED",
				"failed to load reel",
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
