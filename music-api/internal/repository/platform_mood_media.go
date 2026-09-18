package repository

import (
	"context"
	"fmt"
	"strings"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5/pgxpool"
)

const platformMoodMediaSingletonID int64 = 1

type PlatformMoodMediaRepository struct {
	DB *pgxpool.Pool
}

func NewPlatformMoodMediaRepository(
	db *pgxpool.Pool,
) *PlatformMoodMediaRepository {
	return &PlatformMoodMediaRepository{
		DB: db,
	}
}

func (r *PlatformMoodMediaRepository) Get(
	ctx context.Context,
) (models.PlatformMoodMedia, error) {
	var media models.PlatformMoodMedia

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
			FROM platform_mood_media
			WHERE id = $1
		`,
		platformMoodMediaSingletonID,
	).Scan(
		&media.ID,
		&media.VideoURL,
		&media.VideoPublicID,
		&media.UpdatedBy,
		&media.CreatedAt,
		&media.UpdatedAt,
	)
	if err != nil {
		return models.PlatformMoodMedia{},
			fmt.Errorf(
				"get platform mood media: %w",
				err,
			)
	}

	return media, nil
}

type PlatformMoodVideoUpdateResult struct {
	Media models.PlatformMoodMedia

	PreviousVideoPublicID *string
}

func (r *PlatformMoodMediaRepository) UpdateVideo(
	ctx context.Context,
	actorUserID int,
	videoURL string,
	videoPublicID string,
) (
	PlatformMoodVideoUpdateResult,
	error,
) {
	videoURL =
		strings.TrimSpace(videoURL)

	videoPublicID =
		strings.TrimSpace(
			videoPublicID,
		)

	if actorUserID <= 0 {
		return PlatformMoodVideoUpdateResult{},
			fmt.Errorf(
				"actor user id must be positive",
			)
	}

	if videoURL == "" ||
		videoPublicID == "" {
		return PlatformMoodVideoUpdateResult{},
			fmt.Errorf(
				"mood video URL and public ID are required",
			)
	}

	tx, err :=
		r.DB.Begin(ctx)

	if err != nil {
		return PlatformMoodVideoUpdateResult{},
			fmt.Errorf(
				"begin mood video update: %w",
				err,
			)
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var previousPublicID *string

	err = tx.QueryRow(
		ctx,
		`
			SELECT
				video_public_id
			FROM platform_mood_media
			WHERE id = $1
			FOR UPDATE
		`,
		platformMoodMediaSingletonID,
	).Scan(
		&previousPublicID,
	)

	if err != nil {
		return PlatformMoodVideoUpdateResult{},
			fmt.Errorf(
				"lock platform mood media: %w",
				err,
			)
	}

	var media models.PlatformMoodMedia

	err = tx.QueryRow(
		ctx,
		`
			UPDATE platform_mood_media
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
		platformMoodMediaSingletonID,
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
		return PlatformMoodVideoUpdateResult{},
			fmt.Errorf(
				"update platform mood video: %w",
				err,
			)
	}

	err = insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorUserID,

			Action: "PLATFORM_MOOD_VIDEO_UPDATE",

			TargetType: "PLATFORM_SETTINGS",

			TargetID: "1",

			Metadata: map[string]string{
				"replaced_existing_video": fmt.Sprintf(
					"%t",
					previousPublicID != nil &&
						strings.TrimSpace(
							*previousPublicID,
						) != "",
				),
			},
		},
	)

	if err != nil {
		return PlatformMoodVideoUpdateResult{},
			fmt.Errorf(
				"audit platform mood video update: %w",
				err,
			)
	}

	if err := tx.Commit(ctx); err != nil {
		return PlatformMoodVideoUpdateResult{},
			fmt.Errorf(
				"commit platform mood video update: %w",
				err,
			)
	}

	return PlatformMoodVideoUpdateResult{
		Media: media,

		PreviousVideoPublicID: previousPublicID,
	}, nil
}
