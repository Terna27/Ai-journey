package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"mime/multipart"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"music-api/internal/middleware"
	"music-api/internal/models"
	"music-api/internal/services"
)

const (
	maxReelVideoSize         = int64(100 << 20)
	maxReelDurationMS        = int64(180_000)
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

	if h.MusicService == nil ||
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

	if h.ArtistService != nil {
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
		 * Validate selected music and verify video synchronization rights.
		 * An artist may synchronize their own tracks; third-party tracks
		 * must have explicit sync rights cleared in the catalogue.
		 */
		allowed, _, permErr :=
			h.MusicService.CheckReelsSyncPermission(
				r.Context(),
				parsedMusicID,
				artistID,
			)

		if errors.Is(
			permErr,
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

		if permErr != nil {
			log.Printf(
				"CreateMyReel: check sync permission for music %d: %v",
				parsedMusicID,
				permErr,
			)

			WriteError(
				w,
				http.StatusInternalServerError,
				"REEL_MUSIC_LOOKUP_FAILED",
				"failed to validate selected music",
			)
			return
		}

		if !allowed {
			WriteError(
				w,
				http.StatusForbidden,
				"MUSIC_SYNC_UNLICENSED",
				"The selected music track is not licensed for video synchronization. You may only synchronize your own music or tracks with confirmed sync rights.",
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

	/*
	 * Reel editor instructions.
	 *
	 * These values are non-destructive edit metadata. The FFmpeg
	 * worker will later apply them to the final rendered video.
	 */
	rawDurationMS :=
		strings.TrimSpace(
			r.FormValue("duration_ms"),
		)

	durationMS, parseErr :=
		strconv.ParseInt(
			rawDurationMS,
			10,
			64,
		)

	if parseErr != nil ||
		durationMS <= 0 ||
		durationMS > maxReelDurationMS {
		WriteError(
			w,
			http.StatusBadRequest,
			"INVALID_REEL_DURATION",
			"duration_ms must be between 1 and 180000 milliseconds",
		)
		return
	}

	parseVolume :=
		func(
			field string,
			defaultValue float64,
		) (float64, bool) {
			raw :=
				strings.TrimSpace(
					r.FormValue(field),
				)

			if raw == "" {
				return defaultValue, true
			}

			value, err :=
				strconv.ParseFloat(
					raw,
					64,
				)

			if err != nil ||
				math.IsNaN(value) ||
				math.IsInf(value, 0) ||
				value < 0 ||
				value > 1 {
				WriteError(
					w,
					http.StatusBadRequest,
					"INVALID_REEL_AUDIO",
					field+" must be between 0 and 1",
				)

				return 0, false
			}

			return value, true
		}

	musicVolume, ok :=
		parseVolume(
			"music_volume",
			1,
		)

	if !ok {
		return
	}

	originalAudioVolume, ok :=
		parseVolume(
			"original_audio_volume",
			1,
		)

	if !ok {
		return
	}

	originalAudioMuted := false

	rawOriginalAudioMuted :=
		strings.TrimSpace(
			r.FormValue(
				"original_audio_muted",
			),
		)

	if rawOriginalAudioMuted != "" {
		value, err :=
			strconv.ParseBool(
				rawOriginalAudioMuted,
			)

		if err != nil {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_REEL_AUDIO",
				"original_audio_muted must be true or false",
			)
			return
		}

		originalAudioMuted = value
	}

	var (
		musicStartMS *int64
		musicEndMS   *int64
	)

	rawMusicStartMS :=
		strings.TrimSpace(
			r.FormValue(
				"music_start_ms",
			),
		)

	rawMusicEndMS :=
		strings.TrimSpace(
			r.FormValue(
				"music_end_ms",
			),
		)

	if musicID == nil {
		if rawMusicStartMS != "" ||
			rawMusicEndMS != "" {
			WriteError(
				w,
				http.StatusBadRequest,
				"INVALID_REEL_MUSIC",
				"music trim requires music_id",
			)
			return
		}
	} else {
		/*
		 * Older clients may omit trim information.
		 * Default them to the first 15 seconds, or the complete
		 * Reel when its duration is shorter.
		 */
		if rawMusicStartMS == "" &&
			rawMusicEndMS == "" {
			start := int64(0)
			end := int64(15_000)

			if durationMS < end {
				end = durationMS
			}

			musicStartMS = &start
			musicEndMS = &end
		} else {
			if rawMusicStartMS == "" ||
				rawMusicEndMS == "" {
				WriteError(
					w,
					http.StatusBadRequest,
					"INVALID_REEL_MUSIC",
					"music_start_ms and music_end_ms must be provided together",
				)
				return
			}

			start, err :=
				strconv.ParseInt(
					rawMusicStartMS,
					10,
					64,
				)

			if err != nil ||
				start < 0 {
				WriteError(
					w,
					http.StatusBadRequest,
					"INVALID_REEL_MUSIC",
					"music_start_ms must be zero or greater",
				)
				return
			}

			end, err :=
				strconv.ParseInt(
					rawMusicEndMS,
					10,
					64,
				)

			if err != nil ||
				end <= start {
				WriteError(
					w,
					http.StatusBadRequest,
					"INVALID_REEL_MUSIC",
					"music_end_ms must be greater than music_start_ms",
				)
				return
			}

			musicStartMS = &start
			musicEndMS = &end
		}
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

	rawEditManifest := strings.TrimSpace(r.FormValue("edit_manifest"))
	var editManifestPtr *string
	if rawEditManifest != "" {
		var parsedManifest models.ReelEditManifest
		if err := json.Unmarshal([]byte(rawEditManifest), &parsedManifest); err != nil {
			cleanupReelCloudinaryAsset(h, r, uploadedVideo.PublicID, "video")
			WriteError(w, http.StatusBadRequest, "INVALID_REEL_MANIFEST", "edit_manifest must be valid JSON")
			return
		}

		if len(parsedManifest.Clips) > 0 {
			parsedManifest.Clips[0].URL = uploadedVideo.URL
			parsedManifest.Clips[0].PublicID = &uploadedVideo.PublicID
		}

		if r.MultipartForm != nil {
			if clipHeaders, ok := r.MultipartForm.File["clip_files"]; ok && len(clipHeaders) > 0 {
				for i, header := range clipHeaders {
					clipIdx := i + 1
					file, openErr := header.Open()
					if openErr != nil {
						log.Printf("CreateMyReel: open clip_files[%d] failed: %v", i, openErr)
						continue
					}
					uploadedClip, uploadErr := h.CloudinaryService.UploadVideo(
						r.Context(),
						file,
						header.Filename,
						"reels/clips",
					)
					_ = file.Close()
					if uploadErr != nil {
						log.Printf("CreateMyReel: upload clip_files[%d] failed: %v", i, uploadErr)
						continue
					}
					if clipIdx < len(parsedManifest.Clips) {
						parsedManifest.Clips[clipIdx].URL = uploadedClip.URL
						parsedManifest.Clips[clipIdx].PublicID = &uploadedClip.PublicID
					} else {
						parsedManifest.Clips = append(parsedManifest.Clips, models.ReelEditClip{
							URL:      uploadedClip.URL,
							PublicID: &uploadedClip.PublicID,
							Speed:    1.0,
							Volume:   1.0,
						})
					}
				}
			}
		}

		updatedManifestBytes, marshalErr := json.Marshal(parsedManifest)
		if marshalErr == nil {
			updatedStr := string(updatedManifestBytes)
			editManifestPtr = &updatedStr
		} else {
			editManifestPtr = &rawEditManifest
		}
	}

	publishedAt := time.Now().UTC()

	requiresProcessing := (musicID != nil) || originalAudioMuted || (math.Abs(originalAudioVolume-1.0) > 0.001) || (editManifestPtr != nil)

	var (
		processingStatus models.ReelProcessingStatus
		publishedAtPtr   *time.Time
	)

	if requiresProcessing {
		/*
		 * When background music or audio volume transformations are applied,
		 * the Reel must begin as PENDING. The background FFmpeg renderer will
		 * mix the audio streams, transcode the final video, and mark it READY.
		 */
		processingStatus = models.ReelProcessingPending
		publishedAtPtr = nil
	} else {
		/*
		 * Direct video uploads with no audio changes are playable immediately
		 * on Cloudflare R2 without separate server-side rendering.
		 */
		processingStatus = models.ReelProcessingReady
		publishedAtPtr = &publishedAt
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

				DurationMS: durationMS,

				MusicStartMS:        musicStartMS,
				MusicEndMS:          musicEndMS,
				MusicVolume:         musicVolume,
				OriginalAudioVolume: originalAudioVolume,
				OriginalAudioMuted:  originalAudioMuted,

				Visibility: visibility,

				ProcessingStatus: processingStatus,

				ModerationStatus: models.ReelModerationApproved,

				EditManifest: editManifestPtr,

				PublishedAt: publishedAtPtr,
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
