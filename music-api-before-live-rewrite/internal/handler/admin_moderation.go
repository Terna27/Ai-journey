package handler

import (
	"errors"
	"log"
	"net/http"
	"strconv"

	"music-api/internal/repository"
	"music-api/internal/services"
)

// AdminModerationHandler serves the admin content-moderation
// endpoints. Route-level authorization (JWTAuth + RequireAdmin)
// happens in cmd/server.
type AdminModerationHandler struct {
	Service *services.AdminModerationService
}

func NewAdminModerationHandler(
	service *services.AdminModerationService,
) *AdminModerationHandler {
	return &AdminModerationHandler{
		Service: service,
	}
}

// parseAdminContentQuery reads the shared content listing query
// parameters.
func parseAdminContentQuery(
	r *http.Request,
) (string, string, int, int) {
	query := r.URL.Query()

	page := parsePodcastQueryInt(
		query.Get("page"),
		1,
	)

	limit := parsePodcastQueryInt(
		query.Get("limit"),
		20,
	)

	return query.Get("search"),
		query.Get("visibility"),
		page,
		limit
}

// ListAdminTracks returns a paginated, searchable track listing.
//
// GET /api/v1/admin/music?search=&visibility=&page=&limit=
func (h *AdminModerationHandler) ListAdminTracks(
	w http.ResponseWriter,
	r *http.Request,
) {
	search,
		visibility,
		page,
		limit :=
		parseAdminContentQuery(
			r,
		)

	tracks, err :=
		h.Service.ListTracks(
			r.Context(),
			search,
			visibility,
			page,
			limit,
		)

	if err != nil {
		writeAdminModerationError(
			w,
			"ListAdminTracks",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		tracks,
	)
}

// ListAdminReleases returns a paginated, searchable release listing.
//
// GET /api/v1/admin/releases?search=&visibility=&page=&limit=
func (h *AdminModerationHandler) ListAdminReleases(
	w http.ResponseWriter,
	r *http.Request,
) {
	search,
		visibility,
		page,
		limit :=
		parseAdminContentQuery(
			r,
		)

	releases, err :=
		h.Service.ListReleases(
			r.Context(),
			search,
			visibility,
			page,
			limit,
		)

	if err != nil {
		writeAdminModerationError(
			w,
			"ListAdminReleases",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		releases,
	)
}

// ListAdminArtists returns a paginated, searchable artist listing
// with owning account status.
//
// GET /api/v1/admin/artists?search=&visibility=&page=&limit=
func (h *AdminModerationHandler) ListAdminArtists(
	w http.ResponseWriter,
	r *http.Request,
) {
	search,
		visibility,
		page,
		limit :=
		parseAdminContentQuery(
			r,
		)

	artists, err :=
		h.Service.ListArtists(
			r.Context(),
			search,
			visibility,
			page,
			limit,
		)

	if err != nil {
		writeAdminModerationError(
			w,
			"ListAdminArtists",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		artists,
	)
}

// ListAdminPodcasts returns a paginated, searchable podcast listing
// with owning account status.
//
// GET /api/v1/admin/podcasts?search=&visibility=&page=&limit=
func (h *AdminModerationHandler) ListAdminPodcasts(
	w http.ResponseWriter,
	r *http.Request,
) {
	search,
		visibility,
		page,
		limit :=
		parseAdminContentQuery(
			r,
		)

	podcasts, err :=
		h.Service.ListPodcasts(
			r.Context(),
			search,
			visibility,
			page,
			limit,
		)

	if err != nil {
		writeAdminModerationError(
			w,
			"ListAdminPodcasts",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		podcasts,
	)
}

// GetAdminPodcast returns one podcast with all of its episodes.
//
// GET /api/v1/admin/podcasts/{id}
func (h *AdminModerationHandler) GetAdminPodcast(
	w http.ResponseWriter,
	r *http.Request,
) {
	podcastID, ok :=
		parseAdminInt64PathID(
			w,
			r,
			"INVALID_PODCAST_ID",
			"invalid podcast ID",
		)

	if !ok {
		return
	}

	detail, err :=
		h.Service.GetPodcastDetail(
			r.Context(),
			podcastID,
		)

	if err != nil {
		writeAdminModerationError(
			w,
			"GetAdminPodcast",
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

// AdminModerationRequest is the request body for hide actions.
type AdminModerationRequest struct {
	Reason string `json:"reason"`
}

// HideAdminTrack hides a track from all public surfaces.
//
// POST /api/v1/admin/music/{id}/hide
func (h *AdminModerationHandler) HideAdminTrack(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	trackID, ok :=
		parseAdminInt64PathID(
			w,
			r,
			"INVALID_TRACK_ID",
			"invalid track ID",
		)

	if !ok {
		return
	}

	var req AdminModerationRequest

	if err := decodePodcastJSON(
		r,
		&req,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	if err :=
		h.Service.HideTrack(
			r.Context(),
			actor,
			trackID,
			req.Reason,
		); err != nil {
		writeAdminModerationError(
			w,
			"HideAdminTrack",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]bool{
			"hidden": true,
		},
	)
}

// RestoreAdminTrack makes a hidden track publicly visible again.
//
// POST /api/v1/admin/music/{id}/restore
func (h *AdminModerationHandler) RestoreAdminTrack(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	trackID, ok :=
		parseAdminInt64PathID(
			w,
			r,
			"INVALID_TRACK_ID",
			"invalid track ID",
		)

	if !ok {
		return
	}

	if err :=
		h.Service.RestoreTrack(
			r.Context(),
			actor,
			trackID,
		); err != nil {
		writeAdminModerationError(
			w,
			"RestoreAdminTrack",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]bool{
			"hidden": false,
		},
	)
}

// HideAdminRelease hides a release from all public surfaces.
//
// POST /api/v1/admin/releases/{id}/hide
func (h *AdminModerationHandler) HideAdminRelease(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	releaseID, ok :=
		parseAdminIntPathID(
			w,
			r,
			"INVALID_RELEASE_ID",
			"invalid release ID",
		)

	if !ok {
		return
	}

	var req AdminModerationRequest

	if err := decodePodcastJSON(
		r,
		&req,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	if err :=
		h.Service.HideRelease(
			r.Context(),
			actor,
			releaseID,
			req.Reason,
		); err != nil {
		writeAdminModerationError(
			w,
			"HideAdminRelease",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]bool{
			"hidden": true,
		},
	)
}

// RestoreAdminRelease makes a hidden release publicly visible again.
//
// POST /api/v1/admin/releases/{id}/restore
func (h *AdminModerationHandler) RestoreAdminRelease(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	releaseID, ok :=
		parseAdminIntPathID(
			w,
			r,
			"INVALID_RELEASE_ID",
			"invalid release ID",
		)

	if !ok {
		return
	}

	if err :=
		h.Service.RestoreRelease(
			r.Context(),
			actor,
			releaseID,
		); err != nil {
		writeAdminModerationError(
			w,
			"RestoreAdminRelease",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]bool{
			"hidden": false,
		},
	)
}

// HideAdminArtist hides an artist profile from public surfaces.
//
// POST /api/v1/admin/artists/{id}/hide
func (h *AdminModerationHandler) HideAdminArtist(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	artistID, ok :=
		parseAdminIntPathID(
			w,
			r,
			"INVALID_ARTIST_ID",
			"invalid artist ID",
		)

	if !ok {
		return
	}

	var req AdminModerationRequest

	if err := decodePodcastJSON(
		r,
		&req,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	if err :=
		h.Service.HideArtist(
			r.Context(),
			actor,
			artistID,
			req.Reason,
		); err != nil {
		writeAdminModerationError(
			w,
			"HideAdminArtist",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]bool{
			"hidden": true,
		},
	)
}

// RestoreAdminArtist makes a hidden artist profile publicly visible
// again.
//
// POST /api/v1/admin/artists/{id}/restore
func (h *AdminModerationHandler) RestoreAdminArtist(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	artistID, ok :=
		parseAdminIntPathID(
			w,
			r,
			"INVALID_ARTIST_ID",
			"invalid artist ID",
		)

	if !ok {
		return
	}

	if err :=
		h.Service.RestoreArtist(
			r.Context(),
			actor,
			artistID,
		); err != nil {
		writeAdminModerationError(
			w,
			"RestoreAdminArtist",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]bool{
			"hidden": false,
		},
	)
}

// HideAdminPodcast hides a podcast (and with it, via the public
// query filters, its episodes) from public surfaces.
//
// POST /api/v1/admin/podcasts/{id}/hide
func (h *AdminModerationHandler) HideAdminPodcast(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	podcastID, ok :=
		parseAdminInt64PathID(
			w,
			r,
			"INVALID_PODCAST_ID",
			"invalid podcast ID",
		)

	if !ok {
		return
	}

	var req AdminModerationRequest

	if err := decodePodcastJSON(
		r,
		&req,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	if err :=
		h.Service.HidePodcast(
			r.Context(),
			actor,
			podcastID,
			req.Reason,
		); err != nil {
		writeAdminModerationError(
			w,
			"HideAdminPodcast",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]bool{
			"hidden": true,
		},
	)
}

// RestoreAdminPodcast makes a hidden podcast publicly visible again.
//
// POST /api/v1/admin/podcasts/{id}/restore
func (h *AdminModerationHandler) RestoreAdminPodcast(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	podcastID, ok :=
		parseAdminInt64PathID(
			w,
			r,
			"INVALID_PODCAST_ID",
			"invalid podcast ID",
		)

	if !ok {
		return
	}

	if err :=
		h.Service.RestorePodcast(
			r.Context(),
			actor,
			podcastID,
		); err != nil {
		writeAdminModerationError(
			w,
			"RestoreAdminPodcast",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]bool{
			"hidden": false,
		},
	)
}

// HideAdminEpisode hides a single podcast episode from public
// surfaces.
//
// POST /api/v1/admin/podcast-episodes/{id}/hide
func (h *AdminModerationHandler) HideAdminEpisode(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	episodeID, ok :=
		parseAdminInt64PathID(
			w,
			r,
			"INVALID_EPISODE_ID",
			"invalid episode ID",
		)

	if !ok {
		return
	}

	var req AdminModerationRequest

	if err := decodePodcastJSON(
		r,
		&req,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REQUEST",
			"invalid request body",
		)
		return
	}

	if err :=
		h.Service.HideEpisode(
			r.Context(),
			actor,
			episodeID,
			req.Reason,
		); err != nil {
		writeAdminModerationError(
			w,
			"HideAdminEpisode",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]bool{
			"hidden": true,
		},
	)
}

// RestoreAdminEpisode makes a hidden podcast episode publicly
// visible again.
//
// POST /api/v1/admin/podcast-episodes/{id}/restore
func (h *AdminModerationHandler) RestoreAdminEpisode(
	w http.ResponseWriter,
	r *http.Request,
) {
	actor, ok :=
		adminActorFromContext(
			r,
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

	episodeID, ok :=
		parseAdminInt64PathID(
			w,
			r,
			"INVALID_EPISODE_ID",
			"invalid episode ID",
		)

	if !ok {
		return
	}

	if err :=
		h.Service.RestoreEpisode(
			r.Context(),
			actor,
			episodeID,
		); err != nil {
		writeAdminModerationError(
			w,
			"RestoreAdminEpisode",
			err,
		)
		return
	}

	WriteJSON(
		w,
		http.StatusOK,
		map[string]bool{
			"hidden": false,
		},
	)
}

// parseAdminInt64PathID extracts a positive int64 {id} path value.
// It writes the error response itself on failure.
func parseAdminInt64PathID(
	w http.ResponseWriter,
	r *http.Request,
	code string,
	message string,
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
			code,
			message,
		)
		return 0, false
	}

	return id, true
}

// parseAdminIntPathID extracts a positive int {id} path value. It
// writes the error response itself on failure.
func parseAdminIntPathID(
	w http.ResponseWriter,
	r *http.Request,
	code string,
	message string,
) (int, bool) {
	id, err :=
		strconv.Atoi(
			r.PathValue("id"),
		)

	if err != nil || id <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			code,
			message,
		)
		return 0, false
	}

	return id, true
}

// writeAdminModerationError maps moderation service errors to HTTP
// responses.
func writeAdminModerationError(
	w http.ResponseWriter,
	operation string,
	err error,
) {
	switch {
	case errors.Is(
		err,
		repository.ErrAdminContentNotFound,
	):
		WriteError(
			w,
			http.StatusNotFound,
			"CONTENT_NOT_FOUND",
			"content not found",
		)

	case errors.Is(
		err,
		repository.ErrAdminContentAlreadyModerated,
	):
		WriteError(
			w,
			http.StatusConflict,
			"CONTENT_ALREADY_HIDDEN",
			"content is already hidden",
		)

	case errors.Is(
		err,
		repository.ErrAdminContentNotModerated,
	):
		WriteError(
			w,
			http.StatusConflict,
			"CONTENT_NOT_HIDDEN",
			"content is not hidden",
		)

	case services.IsAdminValidationError(
		err,
	):
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			err.Error(),
		)

	default:
		log.Printf(
			"admin moderation handler: %s: %v",
			operation,
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"admin request failed",
		)
	}
}
