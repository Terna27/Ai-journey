package repository

import (
	"context"
	"fmt"
	"strings"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5/pgxpool"
)

const platformGenreMediaSingletonID int64 = 1

type PlatformGenreMediaRepository struct {
	DB *pgxpool.Pool
}

func NewPlatformGenreMediaRepository(
	db *pgxpool.Pool,
) *PlatformGenreMediaRepository {
	return &PlatformGenreMediaRepository{DB: db}
}

func (r *PlatformGenreMediaRepository) Get(
	ctx context.Context,
) (models.PlatformGenreMedia, error) {
	var media models.PlatformGenreMedia

	err := r.DB.QueryRow(
		ctx,
		`
			SELECT
				id,
				video_url,
				video_public_id,
				updated_by,
				created_at,
				updated_at
			FROM platform_genre_media
			WHERE id = $1
		`,
		platformGenreMediaSingletonID,
	).Scan(
		&media.ID,
		&media.VideoURL,
		&media.VideoPublicID,
		&media.UpdatedBy,
		&media.CreatedAt,
		&media.UpdatedAt,
	)
	if err != nil {
		return models.PlatformGenreMedia{}, fmt.Errorf(
			"get platform genre media: %w",
			err,
		)
	}

	return media, nil
}

type PlatformGenreVideoUpdateResult struct {
	Media models.PlatformGenreMedia

	PreviousVideoPublicID *string
}

func (r *PlatformGenreMediaRepository) UpdateVideo(
	ctx context.Context,
	actorUserID int,
	videoURL string,
	videoPublicID string,
) (PlatformGenreVideoUpdateResult, error) {
	videoURL = strings.TrimSpace(videoURL)
	videoPublicID = strings.TrimSpace(videoPublicID)

	if actorUserID <= 0 {
		return PlatformGenreVideoUpdateResult{}, fmt.Errorf(
			"actor user id must be positive",
		)
	}

	if videoURL == "" || videoPublicID == "" {
		return PlatformGenreVideoUpdateResult{}, fmt.Errorf(
			"genre video URL and public ID are required",
		)
	}

	tx, err := r.DB.Begin(ctx)
	if err != nil {
		return PlatformGenreVideoUpdateResult{}, fmt.Errorf(
			"begin genre video update: %w",
			err,
		)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var previousPublicID *string
	err = tx.QueryRow(
		ctx,
		`
			SELECT video_public_id
			FROM platform_genre_media
			WHERE id = $1
			FOR UPDATE
		`,
		platformGenreMediaSingletonID,
	).Scan(&previousPublicID)
	if err != nil {
		return PlatformGenreVideoUpdateResult{}, fmt.Errorf(
			"lock platform genre media: %w",
			err,
		)
	}

	var media models.PlatformGenreMedia
	err = tx.QueryRow(
		ctx,
		`
			UPDATE platform_genre_media
			SET
				video_url = $2,
				video_public_id = $3,
				updated_by = $4,
				updated_at = NOW()
			WHERE id = $1
			RETURNING
				id,
				video_url,
				video_public_id,
				updated_by,
				created_at,
				updated_at
		`,
		platformGenreMediaSingletonID,
		videoURL,
		videoPublicID,
		actorUserID,
	).Scan(
		&media.ID,
		&media.VideoURL,
		&media.VideoPublicID,
		&media.UpdatedBy,
		&media.CreatedAt,
		&media.UpdatedAt,
	)
	if err != nil {
		return PlatformGenreVideoUpdateResult{}, fmt.Errorf(
			"update platform genre video: %w",
			err,
		)
	}

	err = insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorUserID,
			Action:      "PLATFORM_GENRE_VIDEO_UPDATE",
			TargetType:  "PLATFORM_SETTINGS",
			TargetID:    "1",
			Metadata: map[string]string{
				"replaced_existing_video": fmt.Sprintf(
					"%t",
					previousPublicID != nil &&
						strings.TrimSpace(*previousPublicID) != "",
				),
			},
		},
	)
	if err != nil {
		return PlatformGenreVideoUpdateResult{}, fmt.Errorf(
			"audit platform genre video update: %w",
			err,
		)
	}

	if err := tx.Commit(ctx); err != nil {
		return PlatformGenreVideoUpdateResult{}, fmt.Errorf(
			"commit platform genre video update: %w",
			err,
		)
	}

	return PlatformGenreVideoUpdateResult{
		Media:                 media,
		PreviousVideoPublicID: previousPublicID,
	}, nil
}
