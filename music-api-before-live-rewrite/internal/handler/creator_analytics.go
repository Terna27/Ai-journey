package handler

import (
	"errors"
	"log"
	"net/http"
	"strconv"

	"music-api/internal/middleware"
	"music-api/internal/repository"
	"music-api/internal/services"
)

// CreatorAnalyticsHandler serves the /api/v1/me/analytics
// surface. Every route is wrapped with JWTAuth +
// RequireVerifiedUser in cmd/server; the handlers themselves
// never re-implement authentication. Ownership of the analytics
// is enforced inside every repository query, so the handlers
// only parse input and map errors.
type CreatorAnalyticsHandler struct {
	Service *services.CreatorAnalyticsService
}

func NewCreatorAnalyticsHandler(
	service *services.CreatorAnalyticsService,
) *CreatorAnalyticsHandler {
	return &CreatorAnalyticsHandler{
		Service: service,
	}
}

// creatorAnalyticsUserID extracts the authenticated user ID
// from the request context. It writes the error response itself
// on failure.
func creatorAnalyticsUserID(
	w http.ResponseWriter,
	r *http.Request,
) (int, bool) {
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
		return 0, false
	}

	return userID, true
}

// writeCreatorAnalyticsError maps service errors to responses.
// Non-owned or missing content is deliberately not-found — the
// endpoints cannot be used to probe other creators' IDs.
func writeCreatorAnalyticsError(
	w http.ResponseWriter,
	operation string,
	err error,
) {
	switch {
	case errors.Is(
		err,
		services.ErrInvalidAnalyticsRange,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_RANGE",
			err.Error(),
		)

	case errors.Is(
		err,
		repository.ErrCreatorContentNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"ANALYTICS_CONTENT_NOT_FOUND",
			"analytics content not found",
		)

	default:
		log.Printf(
			"%s: %v",
			operation,
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"an internal error occurred",
		)
	}
}

// analyticsRangeFromQuery reads the ?range= parameter.
func analyticsRangeFromQuery(
	r *http.Request,
) string {
	return r.URL.Query().Get("range")
}

// parseCreatorTrackID extracts the {id} path value for tracks.
// It writes the error response itself on failure.
func parseCreatorTrackID(
	w http.ResponseWriter,
	r *http.Request,
) (int, bool) {
	id, err :=
		strconv.Atoi(
			r.PathValue("id"),
		)

	if err != nil || id <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_TRACK_ID",
			"invalid track ID",
		)
		return 0, false
	}

	return id, true
}

// parseCreatorReleaseID extracts the {id} path value for
// releases. It writes the error response itself on failure.
func parseCreatorReleaseID(
	w http.ResponseWriter,
	r *http.Request,
) (int, bool) {
	id, err :=
		strconv.Atoi(
			r.PathValue("id"),
		)

	if err != nil || id <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_RELEASE_ID",
			"invalid release ID",
		)
		return 0, false
	}

	return id, true
}

// parseCreatorEpisodeID extracts the {id} path value for
// podcast episodes. It writes the error response itself on
// failure.
func parseCreatorEpisodeID(
	w http.ResponseWriter,
	r *http.Request,
) (int64, bool) {
	id, err :=
		strconv.ParseInt(
			r.PathValue("id"),
			10,
			64,
		)

	if err != nil || id <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_EPISODE_ID",
			"invalid episode ID",
		)
		return 0, false
	}

	return id, true
}

// GetOverview returns the creator dashboard headline numbers.
//
// GET /api/v1/me/analytics/overview?range=
func (h *CreatorAnalyticsHandler) GetOverview(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		creatorAnalyticsUserID(
			w,
			r,
		)

	if !ok {
		return
	}

	overview, err :=
		h.Service.GetOverview(
			r.Context(),
			userID,
			analyticsRangeFromQuery(
				r,
			),
		)

	if err != nil {
		writeCreatorAnalyticsError(
			w,
			"CreatorAnalytics.GetOverview",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		overview,
	)
}

// GetMusicAnalytics returns the creator's music analytics.
//
// GET /api/v1/me/analytics/music?range=
func (h *CreatorAnalyticsHandler) GetMusicAnalytics(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		creatorAnalyticsUserID(
			w,
			r,
		)

	if !ok {
		return
	}

	analytics, err :=
		h.Service.GetMusicAnalytics(
			r.Context(),
			userID,
			analyticsRangeFromQuery(
				r,
			),
		)

	if err != nil {
		writeCreatorAnalyticsError(
			w,
			"CreatorAnalytics.GetMusicAnalytics",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		analytics,
	)
}

// GetTrackDetail returns per-track analytics for an owned track.
//
// GET /api/v1/me/analytics/tracks/{id}?range=
func (h *CreatorAnalyticsHandler) GetTrackDetail(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		creatorAnalyticsUserID(
			w,
			r,
		)

	if !ok {
		return
	}

	trackID, ok :=
		parseCreatorTrackID(
			w,
			r,
		)

	if !ok {
		return
	}

	detail, err :=
		h.Service.GetTrackDetail(
			r.Context(),
			userID,
			trackID,
			analyticsRangeFromQuery(
				r,
			),
		)

	if err != nil {
		writeCreatorAnalyticsError(
			w,
			"CreatorAnalytics.GetTrackDetail",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		detail,
	)
}

// GetReleaseDetail returns per-release analytics for an owned
// release.
//
// GET /api/v1/me/analytics/releases/{id}?range=
func (h *CreatorAnalyticsHandler) GetReleaseDetail(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		creatorAnalyticsUserID(
			w,
			r,
		)

	if !ok {
		return
	}

	releaseID, ok :=
		parseCreatorReleaseID(
			w,
			r,
		)

	if !ok {
		return
	}

	detail, err :=
		h.Service.GetReleaseDetail(
			r.Context(),
			userID,
			releaseID,
			analyticsRangeFromQuery(
				r,
			),
		)

	if err != nil {
		writeCreatorAnalyticsError(
			w,
			"CreatorAnalytics.GetReleaseDetail",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		detail,
	)
}

// GetPodcastAnalytics returns the creator's podcast analytics.
//
// GET /api/v1/me/analytics/podcasts?range=
func (h *CreatorAnalyticsHandler) GetPodcastAnalytics(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		creatorAnalyticsUserID(
			w,
			r,
		)

	if !ok {
		return
	}

	analytics, err :=
		h.Service.GetPodcastAnalytics(
			r.Context(),
			userID,
			analyticsRangeFromQuery(
				r,
			),
		)

	if err != nil {
		writeCreatorAnalyticsError(
			w,
			"CreatorAnalytics.GetPodcastAnalytics",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		analytics,
	)
}

// GetEpisodeDetail returns per-episode analytics for an owned
// episode.
//
// GET /api/v1/me/analytics/podcast-episodes/{id}?range=
func (h *CreatorAnalyticsHandler) GetEpisodeDetail(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		creatorAnalyticsUserID(
			w,
			r,
		)

	if !ok {
		return
	}

	episodeID, ok :=
		parseCreatorEpisodeID(
			w,
			r,
		)

	if !ok {
		return
	}

	detail, err :=
		h.Service.GetEpisodeDetail(
			r.Context(),
			userID,
			episodeID,
			analyticsRangeFromQuery(
				r,
			),
		)

	if err != nil {
		writeCreatorAnalyticsError(
			w,
			"CreatorAnalytics.GetEpisodeDetail",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		detail,
	)
}

// GetLiveAnalytics returns the creator's live analytics.
//
// GET /api/v1/me/analytics/live?range=
func (h *CreatorAnalyticsHandler) GetLiveAnalytics(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		creatorAnalyticsUserID(
			w,
			r,
		)

	if !ok {
		return
	}

	analytics, err :=
		h.Service.GetLiveAnalytics(
			r.Context(),
			userID,
			analyticsRangeFromQuery(
				r,
			),
		)

	if err != nil {
		writeCreatorAnalyticsError(
			w,
			"CreatorAnalytics.GetLiveAnalytics",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		analytics,
	)
}

// GetAudienceAnalytics returns the creator's audience analytics.
//
// GET /api/v1/me/analytics/audience?range=
func (h *CreatorAnalyticsHandler) GetAudienceAnalytics(
	w http.ResponseWriter,
	r *http.Request,
) {
	userID, ok :=
		creatorAnalyticsUserID(
			w,
			r,
		)

	if !ok {
		return
	}

	analytics, err :=
		h.Service.GetAudienceAnalytics(
			r.Context(),
			userID,
			analyticsRangeFromQuery(
				r,
			),
		)

	if err != nil {
		writeCreatorAnalyticsError(
			w,
			"CreatorAnalytics.GetAudienceAnalytics",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		analytics,
	)
}
