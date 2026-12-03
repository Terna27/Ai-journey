package handler

import (
	"errors"
	"log"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"

	"music-api/internal/middleware"
	"music-api/internal/services"
)

const adminCatalogTrackMaxUploadBytes int64 = 250 << 20

func (h *AdminCatalogHandler) CreateTrack(
	w http.ResponseWriter,
	r *http.Request,
) {
	if h.Service == nil ||
		h.CloudinaryService == nil ||
		h.MoodService == nil {

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"catalog service is unavailable",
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
		r.PathValue("releaseID"),
	)
	if err != nil || releaseID <= 0 {
		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"release id must be a positive integer",
		)
		return
	}

	r.Body = http.MaxBytesReader(
		w,
		r.Body,
		adminCatalogTrackMaxUploadBytes,
	)

	if err := r.ParseMultipartForm(
		32 << 20,
	); err != nil {
		var maxBytesErr *http.MaxBytesError

		if errors.As(
			err,
			&maxBytesErr,
		) {
			WriteError(
				w,
				http.StatusRequestEntityTooLarge,
				"REQUEST_TOO_LARGE",
				"audio upload is too large",
			)
			return
		}

		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_MULTIPART_FORM",
			"invalid multipart form",
		)
		return
	}

	songTitle := strings.TrimSpace(
		r.FormValue("song_title"),
	)

	moodIDs, err :=
		parseMultipartMoodIDs(r)

	if err != nil {
		writeMoodSelectionError(
			w,
			err,
		)
		return
	}

	if err := h.MoodService.ValidateMoodIDs(
		r.Context(),
		moodIDs,
	); err != nil {
		if writeMoodSelectionError(
			w,
			err,
		) {
			return
		}

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to validate moods",
		)
		return
	}

	genre := strings.TrimSpace(
		r.FormValue("genre"),
	)

	audioKey := strings.TrimSpace(
		r.FormValue("audio_key"),
	)

	trackNumber, err := strconv.Atoi(
		strings.TrimSpace(
			r.FormValue("track_number"),
		),
	)
	if err != nil ||
		trackNumber <= 0 {

		WriteError(
			w,
			http.StatusBadRequest,
			"VALIDATION_ERROR",
			"track number must be greater than zero",
		)
		return
	}

	audioFile, audioHeader, err :=
		r.FormFile("audio")

	if err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"AUDIO_REQUIRED",
			"audio master is required",
		)
		return
	}

	defer audioFile.Close()

	if err := validateAdminCatalogAudio(
		audioFile,
		audioHeader,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_AUDIO",
			err.Error(),
		)
		return
	}

	audioResult, err :=
		h.CloudinaryService.UploadAudio(
			r.Context(),
			audioFile,
			audioHeader.Filename,
			"music/releases/audio",
		)

	if err != nil {
		log.Printf(
			"admin catalog audio upload failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"UPLOAD_FAILED",
			"failed to upload audio master",
		)
		return
	}

	audioCommitted := false

	defer func() {
		if audioCommitted {
			return
		}

		if err :=
			h.CloudinaryService.DeleteAsset(
				r.Context(),
				audioResult.PublicID,
				"video",
			); err != nil {

			log.Printf(
				"failed to clean up orphaned catalog audio %q: %v",
				audioResult.PublicID,
				err,
			)
		}
	}()

	createdTrack, err :=
		h.Service.CreateTrack(
			r.Context(),
			actorUserID,
			services.AdminCreateTrackInput{
				ReleaseID: releaseID,

				SongTitle:   songTitle,
				Genre:       genre,
				TrackNumber: trackNumber,

				AudioURL: audioResult.URL,

				AudioPublicID: audioResult.PublicID,

				AudioKey: audioKey,
			},
		)

	if err != nil {
		switch {
		case errors.Is(
			err,
			services.ErrAdminCatalogTrackTitleRequired,
		),
			errors.Is(
				err,
				services.ErrAdminCatalogTrackGenreRequired,
			),
			errors.Is(
				err,
				services.ErrAdminCatalogTrackNumberInvalid,
			),
			errors.Is(
				err,
				services.ErrAdminCatalogTrackAudioRequired,
			):

			WriteError(
				w,
				http.StatusBadRequest,
				"VALIDATION_ERROR",
				err.Error(),
			)

		case errors.Is(
			err,
			services.ErrAdminCatalogReleaseNotFound,
		):
			WriteError(
				w,
				http.StatusNotFound,
				"RELEASE_NOT_FOUND",
				"release not found",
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
			services.ErrAdminCatalogTrackNumberConflict,
		):
			WriteError(
				w,
				http.StatusConflict,
				"TRACK_NUMBER_CONFLICT",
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
				"admin catalog track create failed: %v",
				err,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"INTERNAL_ERROR",
				"failed to create catalog track",
			)
		}

		return
	}

	if _, err := h.MoodService.ReplaceTrackMoodsAdmin(
		r.Context(),
		createdTrack.ID,
		moodIDs,
	); err != nil {
		if writeMoodSelectionError(
			w,
			err,
		) {
			return
		}

		WriteError(
			w,
			http.StatusInternalServerError,
			"INTERNAL_ERROR",
			"failed to assign track moods",
		)
		return
	}

	audioCommitted = true

	if h.DataSaverService != nil {
		h.DataSaverService.ScheduleTrack(createdTrack.ID)
	}

	WriteJSON(
		w,
		http.StatusCreated,
		createdTrack,
	)
}

func validateAdminCatalogAudio(
	file multipart.File,
	header *multipart.FileHeader,
) error {
	if header == nil {
		return errors.New(
			"audio file metadata is missing",
		)
	}

	return services.ValidateCatalogAudio(
		services.CatalogMediaValidationInput{
			Filename:  header.Filename,
			SizeBytes: header.Size,
			Reader:    file,
		},
	)
}
