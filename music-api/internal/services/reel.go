package services

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"music-api/internal/models"
)

var (
	ErrReelInvalidInput = errors.New("invalid reel input")
	ErrReelForbidden    = errors.New("reel access forbidden")
	ErrReelNotFound     = errors.New("reel not found")
)

type ReelRepository interface {
	Create(
		ctx context.Context,
		reel models.Reel,
	) (models.Reel, error)

	GetByID(
		ctx context.Context,
		id int64,
	) (models.Reel, error)

	GetPublicByID(
		ctx context.Context,
		id int64,
		viewerUserID *int,
	) (models.ReelFeedItem, error)

	GetPublicFeed(
		ctx context.Context,
		cursorPublishedAt *time.Time,
		cursorID *int64,
		limit int,
		viewerUserID *int,
		feed string,
	) ([]models.ReelFeedItem, error)

	GetByCreator(
		ctx context.Context,
		creatorUserID int64,
		cursorCreatedAt *time.Time,
		cursorID *int64,
		limit int,
	) ([]models.ReelFeedItem, error)

	Update(
		ctx context.Context,
		reel models.Reel,
	) (models.Reel, error)

	SoftDelete(
		ctx context.Context,
		id int64,
	) error
}

type ReelService struct {
	repo ReelRepository
}

func NewReelService(
	repo ReelRepository,
) *ReelService {
	return &ReelService{
		repo: repo,
	}
}

type CreateReelInput struct {
	CreatorUserID int64
	ArtistID      *int64

	VideoURL      string
	VideoPublicID *string

	PosterURL      *string
	PosterPublicID *string

	Caption *string

	MusicID          *int64
	PodcastEpisodeID *int64
	LiveSessionID    *string

	DurationMS int64

	MusicStartMS        *int64
	MusicEndMS          *int64
	MusicVolume         float64
	OriginalAudioVolume float64
	OriginalAudioMuted  bool

	Visibility       models.ReelVisibility
	ProcessingStatus models.ReelProcessingStatus
	ModerationStatus models.ReelModerationStatus

	EditManifest *string

	PublishedAt *time.Time
}

type UpdateReelInput struct {
	RequestingUserID int64
	ReelID           int64

	ArtistID *int64

	VideoURL      string
	VideoPublicID *string

	PosterURL      *string
	PosterPublicID *string

	Caption *string

	MusicID          *int64
	PodcastEpisodeID *int64
	LiveSessionID    *string

	DurationMS int64

	Visibility       models.ReelVisibility
	ProcessingStatus models.ReelProcessingStatus
	ModerationStatus models.ReelModerationStatus

	EditManifest *string

	PublishedAt *time.Time
}

type ReelFeedCursor struct {
	PublishedAt time.Time `json:"published_at"`
	ID          int64     `json:"id"`
}

type MyReelsCursor struct {
	CreatedAt time.Time `json:"created_at"`
	ID        int64     `json:"id"`
}

const (
	ReelFeedForYou    = "for_you"
	ReelFeedFollowing = "following"
)

func (s *ReelService) Create(
	ctx context.Context,
	input CreateReelInput,
) (models.Reel, error) {
	if err := validateCreateReelInput(input); err != nil {
		return models.Reel{}, err
	}

	reel := models.Reel{
		CreatorUserID: input.CreatorUserID,
		ArtistID:      input.ArtistID,

		VideoURL:      strings.TrimSpace(input.VideoURL),
		VideoPublicID: trimOptionalString(input.VideoPublicID),

		PosterURL:      trimOptionalString(input.PosterURL),
		PosterPublicID: trimOptionalString(input.PosterPublicID),

		Caption: trimOptionalString(input.Caption),

		MusicID:          input.MusicID,
		PodcastEpisodeID: input.PodcastEpisodeID,
		LiveSessionID:    trimOptionalString(input.LiveSessionID),

		DurationMS: input.DurationMS,

		MusicStartMS:        input.MusicStartMS,
		MusicEndMS:          input.MusicEndMS,
		MusicVolume:         input.MusicVolume,
		OriginalAudioVolume: input.OriginalAudioVolume,
		OriginalAudioMuted:  input.OriginalAudioMuted,

		Visibility:       input.Visibility,
		ProcessingStatus: input.ProcessingStatus,
		ModerationStatus: input.ModerationStatus,

		EditManifest: trimOptionalString(input.EditManifest),

		PublishedAt: input.PublishedAt,
	}

	return s.repo.Create(
		ctx,
		reel,
	)
}

func (s *ReelService) GetPublicByID(
	ctx context.Context,
	id int64,
	viewerUserID *int,
) (models.ReelFeedItem, error) {
	if id <= 0 {
		return models.ReelFeedItem{},
			ErrReelInvalidInput
	}

	item, err := s.repo.GetPublicByID(
		ctx,
		id,
		viewerUserID,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.ReelFeedItem{},
			ErrReelNotFound
	}

	if err != nil {
		return models.ReelFeedItem{}, err
	}

	return item, nil
}

func (s *ReelService) GetPublicFeed(
	ctx context.Context,
	cursor string,
	limit int,
	viewerUserID *int,
	feed string,
) (models.ReelFeedResponse, error) {
	feed = strings.TrimSpace(feed)

	if feed == "" {
		feed = ReelFeedForYou
	}

	switch feed {
	case ReelFeedForYou:
		// Public feed; viewer identity is optional.

	case ReelFeedFollowing:
		if viewerUserID == nil || *viewerUserID <= 0 {
			return models.ReelFeedResponse{},
				fmt.Errorf(
					"%w: following feed requires authentication",
					ErrReelForbidden,
				)
		}

	default:
		return models.ReelFeedResponse{},
			fmt.Errorf(
				"%w: invalid feed",
				ErrReelInvalidInput,
			)
	}

	if limit <= 0 {
		limit = 20
	}

	if limit > 50 {
		limit = 50
	}

	var (
		cursorPublishedAt *time.Time
		cursorID          *int64
	)

	if strings.TrimSpace(cursor) != "" {
		decoded, err := decodeReelFeedCursor(
			cursor,
		)
		if err != nil {
			return models.ReelFeedResponse{},
				fmt.Errorf(
					"%w: invalid cursor",
					ErrReelInvalidInput,
				)
		}

		cursorPublishedAt = &decoded.PublishedAt
		cursorID = &decoded.ID
	}

	/*
	 * Fetch one extra row so the API can determine whether
	 * another page exists without a second COUNT query.
	 */
	items, err := s.repo.GetPublicFeed(
		ctx,
		cursorPublishedAt,
		cursorID,
		limit+1,
		viewerUserID,
		feed,
	)
	if err != nil {
		return models.ReelFeedResponse{}, err
	}

	hasMore := len(items) > limit

	if hasMore {
		items = items[:limit]
	}

	var nextCursor *string

	if hasMore && len(items) > 0 {
		last := items[len(items)-1]

		if last.Reel.PublishedAt != nil {
			encoded, err := encodeReelFeedCursor(
				ReelFeedCursor{
					PublishedAt: *last.Reel.PublishedAt,
					ID:          last.Reel.ID,
				},
			)
			if err != nil {
				return models.ReelFeedResponse{},
					err
			}

			nextCursor = &encoded
		}
	}

	return models.ReelFeedResponse{
		Items:      items,
		NextCursor: nextCursor,
		HasMore:    hasMore,
	}, nil
}

func (s *ReelService) GetMyReels(
	ctx context.Context,
	requestingUserID int64,
	cursor string,
	limit int,
) (models.ReelFeedResponse, error) {
	if requestingUserID <= 0 {
		return models.ReelFeedResponse{},
			fmt.Errorf(
				"%w: authenticated user is required",
				ErrReelForbidden,
			)
	}

	if limit <= 0 {
		limit = 20
	}

	if limit > 50 {
		limit = 50
	}

	var (
		cursorCreatedAt *time.Time
		cursorID        *int64
	)

	if strings.TrimSpace(cursor) != "" {
		decoded, err :=
			decodeMyReelsCursor(cursor)
		if err != nil {
			return models.ReelFeedResponse{},
				fmt.Errorf(
					"%w: invalid cursor",
					ErrReelInvalidInput,
				)
		}

		cursorCreatedAt = &decoded.CreatedAt
		cursorID = &decoded.ID
	}

	/*
	 * Fetch one extra row so pagination does not require
	 * a separate COUNT query.
	 */
	items, err :=
		s.repo.GetByCreator(
			ctx,
			requestingUserID,
			cursorCreatedAt,
			cursorID,
			limit+1,
		)
	if err != nil {
		return models.ReelFeedResponse{}, err
	}

	hasMore := len(items) > limit

	if hasMore {
		items = items[:limit]
	}

	var nextCursor *string

	if hasMore && len(items) > 0 {
		last := items[len(items)-1]

		encoded, err :=
			encodeMyReelsCursor(
				MyReelsCursor{
					CreatedAt: last.Reel.CreatedAt,
					ID:        last.Reel.ID,
				},
			)
		if err != nil {
			return models.ReelFeedResponse{}, err
		}

		nextCursor = &encoded
	}

	return models.ReelFeedResponse{
		Items:      items,
		NextCursor: nextCursor,
		HasMore:    hasMore,
	}, nil
}

func (s *ReelService) Update(
	ctx context.Context,
	input UpdateReelInput,
) (models.Reel, error) {
	if input.RequestingUserID <= 0 ||
		input.ReelID <= 0 {
		return models.Reel{},
			ErrReelInvalidInput
	}

	existing, err := s.repo.GetByID(
		ctx,
		input.ReelID,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.Reel{},
			ErrReelNotFound
	}

	if err != nil {
		return models.Reel{}, err
	}

	if existing.CreatorUserID != input.RequestingUserID {
		return models.Reel{},
			ErrReelForbidden
	}

	if strings.TrimSpace(input.VideoURL) == "" {
		return models.Reel{},
			fmt.Errorf(
				"%w: video_url is required",
				ErrReelInvalidInput,
			)
	}

	if input.DurationMS < 0 {
		return models.Reel{},
			fmt.Errorf(
				"%w: duration_ms cannot be negative",
				ErrReelInvalidInput,
			)
	}

	if err := validateReelVisibility(
		input.Visibility,
	); err != nil {
		return models.Reel{}, err
	}

	if err := validateReelProcessingStatus(
		input.ProcessingStatus,
	); err != nil {
		return models.Reel{}, err
	}

	if err := validateReelModerationStatus(
		input.ModerationStatus,
	); err != nil {
		return models.Reel{}, err
	}

	if input.PublishedAt != nil &&
		input.ProcessingStatus != models.ReelProcessingReady {
		return models.Reel{},
			fmt.Errorf(
				"%w: published reel must be READY",
				ErrReelInvalidInput,
			)
	}

	existing.ArtistID = input.ArtistID

	existing.VideoURL =
		strings.TrimSpace(input.VideoURL)

	existing.VideoPublicID =
		trimOptionalString(input.VideoPublicID)

	existing.PosterURL =
		trimOptionalString(input.PosterURL)

	existing.PosterPublicID =
		trimOptionalString(input.PosterPublicID)

	existing.Caption =
		trimOptionalString(input.Caption)

	existing.MusicID = input.MusicID

	existing.PodcastEpisodeID =
		input.PodcastEpisodeID

	existing.LiveSessionID =
		trimOptionalString(input.LiveSessionID)

	existing.DurationMS =
		input.DurationMS

	existing.Visibility =
		input.Visibility

	existing.ProcessingStatus =
		input.ProcessingStatus

	existing.ModerationStatus =
		input.ModerationStatus

	existing.PublishedAt =
		input.PublishedAt

	updated, err := s.repo.Update(
		ctx,
		existing,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return models.Reel{},
			ErrReelNotFound
	}

	if err != nil {
		return models.Reel{}, err
	}

	return updated, nil
}

func (s *ReelService) Delete(
	ctx context.Context,
	requestingUserID int64,
	reelID int64,
) error {
	if requestingUserID <= 0 ||
		reelID <= 0 {
		return ErrReelInvalidInput
	}

	existing, err := s.repo.GetByID(
		ctx,
		reelID,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrReelNotFound
	}

	if err != nil {
		return err
	}

	if existing.CreatorUserID != requestingUserID {
		return ErrReelForbidden
	}

	err = s.repo.SoftDelete(
		ctx,
		reelID,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return ErrReelNotFound
	}

	return err
}

func validateCreateReelInput(
	input CreateReelInput,
) error {
	if input.CreatorUserID <= 0 {
		return fmt.Errorf(
			"%w: creator_user_id is required",
			ErrReelInvalidInput,
		)
	}

	if strings.TrimSpace(input.VideoURL) == "" {
		return fmt.Errorf(
			"%w: video_url is required",
			ErrReelInvalidInput,
		)
	}

	if input.DurationMS < 0 {
		return fmt.Errorf(
			"%w: duration_ms cannot be negative",
			ErrReelInvalidInput,
		)
	}

	if input.MusicVolume < 0 || input.MusicVolume > 1 {
		return fmt.Errorf(
			"%w: music_volume must be between 0 and 1",
			ErrReelInvalidInput,
		)
	}

	if input.OriginalAudioVolume < 0 ||
		input.OriginalAudioVolume > 1 {
		return fmt.Errorf(
			"%w: original_audio_volume must be between 0 and 1",
			ErrReelInvalidInput,
		)
	}

	if input.MusicID == nil {
		if input.MusicStartMS != nil ||
			input.MusicEndMS != nil {
			return fmt.Errorf(
				"%w: music trim requires music_id",
				ErrReelInvalidInput,
			)
		}
	} else {
		if (input.MusicStartMS == nil) !=
			(input.MusicEndMS == nil) {
			return fmt.Errorf(
				"%w: music_start_ms and music_end_ms must be provided together",
				ErrReelInvalidInput,
			)
		}

		if input.MusicStartMS != nil &&
			input.MusicEndMS != nil {
			if *input.MusicStartMS < 0 ||
				*input.MusicEndMS <= *input.MusicStartMS {
				return fmt.Errorf(
					"%w: invalid music trim range",
					ErrReelInvalidInput,
				)
			}

			/*
			 * START and END are positions in the complete source song.
			 * The renderer determines how much audio can fit in the
			 * final Reel rather than rejecting valid source positions.
			 */
		}
	}

	if err := validateReelVisibility(
		input.Visibility,
	); err != nil {
		return err
	}

	if err := validateReelProcessingStatus(
		input.ProcessingStatus,
	); err != nil {
		return err
	}

	if err := validateReelModerationStatus(
		input.ModerationStatus,
	); err != nil {
		return err
	}

	if input.PublishedAt != nil &&
		input.ProcessingStatus != models.ReelProcessingReady {
		return fmt.Errorf(
			"%w: published reel must be READY",
			ErrReelInvalidInput,
		)
	}

	if input.Caption != nil &&
		len([]rune(strings.TrimSpace(*input.Caption))) > 2200 {
		return fmt.Errorf(
			"%w: caption exceeds 2200 characters",
			ErrReelInvalidInput,
		)
	}

	return nil
}

func validateReelVisibility(
	value models.ReelVisibility,
) error {
	switch value {
	case models.ReelVisibilityPublic,
		models.ReelVisibilityFollowers,
		models.ReelVisibilityPrivate:
		return nil
	default:
		return fmt.Errorf(
			"%w: invalid visibility",
			ErrReelInvalidInput,
		)
	}
}

func validateReelProcessingStatus(
	value models.ReelProcessingStatus,
) error {
	switch value {
	case models.ReelProcessingPending,
		models.ReelProcessingProcessing,
		models.ReelProcessingReady,
		models.ReelProcessingFailed:
		return nil
	default:
		return fmt.Errorf(
			"%w: invalid processing status",
			ErrReelInvalidInput,
		)
	}
}

func validateReelModerationStatus(
	value models.ReelModerationStatus,
) error {
	switch value {
	case models.ReelModerationPending,
		models.ReelModerationApproved,
		models.ReelModerationRejected,
		models.ReelModerationBlocked:
		return nil
	default:
		return fmt.Errorf(
			"%w: invalid moderation status",
			ErrReelInvalidInput,
		)
	}
}

func encodeReelFeedCursor(
	cursor ReelFeedCursor,
) (string, error) {
	data, err := json.Marshal(cursor)
	if err != nil {
		return "", err
	}

	return base64.RawURLEncoding.EncodeToString(
		data,
	), nil
}

func decodeReelFeedCursor(
	value string,
) (ReelFeedCursor, error) {
	var cursor ReelFeedCursor

	data, err := base64.RawURLEncoding.DecodeString(
		strings.TrimSpace(value),
	)
	if err != nil {
		return cursor, err
	}

	if err := json.Unmarshal(
		data,
		&cursor,
	); err != nil {
		return cursor, err
	}

	if cursor.ID <= 0 ||
		cursor.PublishedAt.IsZero() {
		return ReelFeedCursor{},
			ErrReelInvalidInput
	}

	return cursor, nil
}

func encodeMyReelsCursor(
	cursor MyReelsCursor,
) (string, error) {
	data, err := json.Marshal(cursor)
	if err != nil {
		return "", err
	}

	return base64.RawURLEncoding.EncodeToString(
		data,
	), nil
}

func decodeMyReelsCursor(
	value string,
) (MyReelsCursor, error) {
	var cursor MyReelsCursor

	data, err :=
		base64.RawURLEncoding.DecodeString(
			strings.TrimSpace(value),
		)
	if err != nil {
		return cursor, err
	}

	if err := json.Unmarshal(
		data,
		&cursor,
	); err != nil {
		return cursor, err
	}

	if cursor.ID <= 0 ||
		cursor.CreatedAt.IsZero() {
		return MyReelsCursor{},
			ErrReelInvalidInput
	}

	return cursor, nil
}

func trimOptionalString(
	value *string,
) *string {
	if value == nil {
		return nil
	}

	trimmed := strings.TrimSpace(*value)

	if trimmed == "" {
		return nil
	}

	return &trimmed
}
