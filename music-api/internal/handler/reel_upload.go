package handler

import (
	"errors"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/services"
)

const (
	maxReelVideoSize         = int64(100 << 20)
	maxReelPosterSize        = int64(10 << 20)
	maxReelUploadRequestSize = int64(115 << 20)
	reelMultipartMemory      = int64(16 << 20)
)

type reelUploadFile struct {
	File   multipart.File
	Header *multipart.FileHeader
}

type reelMediaValidationError struct {
	Field string
	Why   string
}

func (e reelMediaValidationError) Error() string {
	return fmt.Sprintf("%s: %s", e.Field, e.Why)
}

// CreateMyReel handles:
//
//	POST /api/v1/me/reels
//
// multipart/form-data:
//   - video      required
//   - poster     optional
//   - caption    optional
//   - music_id   optional: public Salem-X music ID
//   - visibility optional: PUBLIC | FOLLOWERS | PRIVATE
func (h *ReelHandler) CreateMyReel(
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

	if h.ArtistService == nil ||
		h.MusicService == nil ||
		h.CloudinaryService == nil {
		log.Printf(
			"CreateMyReel: creator media services are unavailable",
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"REEL_UPLOAD_UNAVAILABLE",
			"reel upload service is unavailable",
		)
		return
	}

	/*
	 * Every verified Salem-X user may create a Reel.
	 *
	 * ArtistID is attached only when the account also has an
	 * artist profile. Normal listeners remain valid Reel creators
	 * with artist_id = NULL.
	 */
	var artistID *int64

	artist, err :=
		h.ArtistService.GetByUserID(
			r.Context(),
			userID,
		)

	switch {
	case errors.Is(err, pgx.ErrNoRows):
		// Normal user. Leave artistID nil.

	case err != nil:
		log.Printf(
			"CreateMyReel: load optional artist for user %d: %v",
			userID,
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"CREATOR_LOOKUP_FAILED",
			"failed to verify reel creator",
		)
		return

	default:
		value := int64(artist.ID)
		artistID = &value
	}

	r.Body =
		http.MaxBytesReader(
			w,
			r.Body,
			maxReelUploadRequestSize,
		)

	if err := r.ParseMultipartForm(
		reelMultipartMemory,
	); err != nil {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL_UPLOAD",
			"invalid or oversized reel upload",
		)
		return
	}

	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}

	video, err :=
		openRequiredReelFile(
			r.MultipartForm,
			"video",
			maxReelVideoSize,
			map[string]struct{}{
				"video/mp4":       {},
				"video/quicktime": {},
				"video/webm":      {},
				"video/x-m4v":     {},
			},
		)

	if err != nil {
		writeReelMediaError(
			w,
			err,
		)
		return
	}

	defer video.File.Close()

	poster, err :=
		openOptionalReelFile(
			r.MultipartForm,
			"poster",
			maxReelPosterSize,
			map[string]struct{}{
				"image/jpeg": {},
				"image/png":  {},
				"image/webp": {},
			},
		)

	if err != nil {
		writeReelMediaError(
			w,
			err,
		)
		return
	}

	if poster != nil {
		defer poster.File.Close()
	}

	caption :=
		strings.TrimSpace(
			r.FormValue("caption"),
		)

	if len([]rune(caption)) > 2200 {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL_CAPTION",
			"caption must not exceed 2200 characters",
		)
		return
	}

	var musicID *int64

	rawMusicID :=
		strings.TrimSpace(
			r.FormValue("music_id"),
		)

	if rawMusicID != "" {
		parsedMusicID, parseErr :=
			strconv.Atoi(rawMusicID)

		if parseErr != nil || parsedMusicID <= 0 {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_REEL_MUSIC",
				"music_id must be a positive integer",
			)
			return
		}

		/*
		 * Use the public music lookup rather than trusting the client.
		 * Hidden/moderated/nonexistent tracks therefore cannot be
		 * attached to newly created public-facing Reels.
		 */
		_, musicErr :=
			h.MusicService.GetMusic(
				r.Context(),
				parsedMusicID,
			)

		if errors.Is(
			musicErr,
			services.ErrMusicNotFound,
		) {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_REEL_MUSIC",
				"selected music is not available",
			)
			return
		}

		if musicErr != nil {
			log.Printf(
				"CreateMyReel: validate music %d: %v",
				parsedMusicID,
				musicErr,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"REEL_MUSIC_LOOKUP_FAILED",
				"failed to validate selected music",
			)
			return
		}

		value := int64(parsedMusicID)
		musicID = &value
	}

	visibility :=
		models.ReelVisibility(
			strings.ToUpper(
				strings.TrimSpace(
					r.FormValue("visibility"),
				),
			),
		)

	if visibility == "" {
		visibility =
			models.ReelVisibilityPublic
	}

	switch visibility {
	case models.ReelVisibilityPublic,
		models.ReelVisibilityFollowers,
		models.ReelVisibilityPrivate:
	default:
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL_VISIBILITY",
			"visibility must be PUBLIC, FOLLOWERS or PRIVATE",
		)
		return
	}

	uploadedVideo, err :=
		h.CloudinaryService.UploadVideo(
			r.Context(),
			video.File,
			video.Header.Filename,
			"reels/video",
		)

	if err != nil {
		log.Printf(
			"CreateMyReel: video upload failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"REEL_VIDEO_UPLOAD_FAILED",
			"failed to upload reel video",
		)
		return
	}

	var uploadedPoster *services.CloudinaryUploadResult

	if poster != nil {
		result, uploadErr :=
			h.CloudinaryService.UploadImage(
				r.Context(),
				poster.File,
				poster.Header.Filename,
				"reels/poster",
			)

		if uploadErr != nil {
			cleanupReelCloudinaryAsset(
				h,
				r,
				uploadedVideo.PublicID,
				"video",
			)

			log.Printf(
				"CreateMyReel: poster upload failed: %v",
				uploadErr,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"REEL_POSTER_UPLOAD_FAILED",
				"failed to upload reel poster",
			)
			return
		}

		uploadedPoster = &result
	}

	videoPublicID := uploadedVideo.PublicID

	var (
		posterURL      *string
		posterPublicID *string
		captionPtr     *string
	)

	if uploadedPoster != nil {
		posterURL = &uploadedPoster.URL
		posterPublicID =
			&uploadedPoster.PublicID
	}

	if caption != "" {
		captionPtr = &caption
	}

	created, err :=
		h.Service.Create(
			r.Context(),
			services.CreateReelInput{
				CreatorUserID: int64(userID),
				ArtistID:      artistID,

				VideoURL: uploadedVideo.URL,

				VideoPublicID: &videoPublicID,

				PosterURL:      posterURL,
				PosterPublicID: posterPublicID,

				Caption: captionPtr,

				MusicID: musicID,

				DurationMS: 0,

				Visibility: visibility,

				/*
				 * Direct Cloudinary upload is technically
				 * playable immediately. When Salem-X moves to
				 * FFmpeg/R2 processing, this will begin as
				 * PENDING and the worker will promote it to
				 * READY.
				 */
				ProcessingStatus: models.ReelProcessingReady,

				ModerationStatus: models.ReelModerationPending,

				PublishedAt: nil,
			},
		)

	if err != nil {
		cleanupReelCloudinaryAsset(
			h,
			r,
			uploadedVideo.PublicID,
			"video",
		)

		if uploadedPoster != nil {
			cleanupReelCloudinaryAsset(
				h,
				r,
				uploadedPoster.PublicID,
				"image",
			)
		}

		if errors.Is(
			err,
			services.ErrReelInvalidInput,
		) {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_REEL",
				"invalid reel data",
			)
			return
		}

		log.Printf(
			"CreateMyReel: create reel record failed: %v",
			err,
		)

		WriteError(
			w,
			http.StatusInternalServerError,
			"REEL_CREATE_FAILED",
			"failed to create reel",
		)
		return
	}

	WriteJSON(
		w,
		http.StatusCreated,
		created,
	)
}

func openRequiredReelFile(
	form *multipart.Form,
	field string,
	maxSize int64,
	allowedTypes map[string]struct{},
) (reelUploadFile, error) {
	if form == nil {
		return reelUploadFile{},
			reelMediaValidationError{
				Field: field,
				Why:   "file is required",
			}
	}

	files := form.File[field]

	if len(files) != 1 {
		return reelUploadFile{},
			reelMediaValidationError{
				Field: field,
				Why:   "exactly one file is required",
			}
	}

	return openAndValidateReelFile(
		field,
		files[0],
		maxSize,
		allowedTypes,
	)
}

func openOptionalReelFile(
	form *multipart.Form,
	field string,
	maxSize int64,
	allowedTypes map[string]struct{},
) (*reelUploadFile, error) {
	if form == nil ||
		len(form.File[field]) == 0 {
		return nil, nil
	}

	files := form.File[field]

	if len(files) != 1 {
		return nil,
			reelMediaValidationError{
				Field: field,
				Why:   "only one file may be uploaded",
			}
	}

	opened, err :=
		openAndValidateReelFile(
			field,
			files[0],
			maxSize,
			allowedTypes,
		)

	if err != nil {
		return nil, err
	}

	return &opened, nil
}

func openAndValidateReelFile(
	field string,
	header *multipart.FileHeader,
	maxSize int64,
	allowedTypes map[string]struct{},
) (reelUploadFile, error) {
	if header == nil {
		return reelUploadFile{},
			reelMediaValidationError{
				Field: field,
				Why:   "file is required",
			}
	}

	if header.Size <= 0 {
		return reelUploadFile{},
			reelMediaValidationError{
				Field: field,
				Why:   "file is empty",
			}
	}

	if header.Size > maxSize {
		return reelUploadFile{},
			reelMediaValidationError{
				Field: field,
				Why:   "file exceeds maximum size",
			}
	}

	file, err := header.Open()
	if err != nil {
		return reelUploadFile{}, err
	}

	buffer := make([]byte, 512)

	n, readErr := file.Read(buffer)

	if readErr != nil &&
		!errors.Is(readErr, io.EOF) {
		file.Close()
		return reelUploadFile{}, readErr
	}

	if _, err := file.Seek(0, io.SeekStart); err != nil {
		file.Close()
		return reelUploadFile{}, err
	}

	contentType :=
		http.DetectContentType(
			buffer[:n],
		)

	if _, allowed :=
		allowedTypes[contentType]; !allowed {
		file.Close()

		return reelUploadFile{},
			reelMediaValidationError{
				Field: field,
				Why: fmt.Sprintf(
					"unsupported media type %q",
					contentType,
				),
			}
	}

	return reelUploadFile{
		File:   file,
		Header: header,
	}, nil
}

func writeReelMediaError(
	w http.ResponseWriter,
	err error,
) {
	var validationErr reelMediaValidationError

	if errors.As(
		err,
		&validationErr,
	) {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL_MEDIA",
			validationErr.Error(),
		)
		return
	}

	WriteError(
		w,
		http.StatusBadRequest,
		"INVALID_REEL_UPLOAD",
		"invalid reel upload",
	)
}

func cleanupReelCloudinaryAsset(
	h *ReelHandler,
	r *http.Request,
	publicID string,
	resourceType string,
) {
	if h.CloudinaryService == nil ||
		strings.TrimSpace(publicID) == "" {
		return
	}

	if err :=
		h.CloudinaryService.DeleteAsset(
			r.Context(),
			publicID,
			resourceType,
		); err != nil {
		log.Printf(
			"reel upload cleanup failed public_id=%q: %v",
			publicID,
			err,
		)
	}
}
