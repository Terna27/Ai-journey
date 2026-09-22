package repository

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

type ReelRepository struct {
	db *pgxpool.Pool
}

func NewReelRepository(
	db *pgxpool.Pool,
) *ReelRepository {
	return &ReelRepository{
		db: db,
	}
}

type reelRowScanner interface {
	Scan(dest ...any) error
}

func reelColumns(prefix string) string {
	return `
		` + prefix + `id,
		` + prefix + `creator_user_id,
		` + prefix + `artist_id,
		` + prefix + `video_url,
		` + prefix + `video_public_id,
		` + prefix + `poster_url,
		` + prefix + `poster_public_id,
		` + prefix + `caption,
		` + prefix + `music_id,
		` + prefix + `podcast_episode_id,
		` + prefix + `live_session_id::text,
		` + prefix + `duration_ms,
		` + prefix + `visibility,
		` + prefix + `processing_status,
		` + prefix + `moderation_status,
		` + prefix + `published_at,
		` + prefix + `view_count,
		` + prefix + `like_count,
		` + prefix + `comment_count,
		` + prefix + `save_count,
		` + prefix + `share_count,
		` + prefix + `created_at,
		` + prefix + `updated_at,
		` + prefix + `deleted_at
	`
}

func scanReel(
	row reelRowScanner,
) (models.Reel, error) {
	var reel models.Reel

	err := row.Scan(
		&reel.ID,
		&reel.CreatorUserID,
		&reel.ArtistID,
		&reel.VideoURL,
		&reel.VideoPublicID,
		&reel.PosterURL,
		&reel.PosterPublicID,
		&reel.Caption,
		&reel.MusicID,
		&reel.PodcastEpisodeID,
		&reel.LiveSessionID,
		&reel.DurationMS,
		&reel.Visibility,
		&reel.ProcessingStatus,
		&reel.ModerationStatus,
		&reel.PublishedAt,
		&reel.ViewCount,
		&reel.LikeCount,
		&reel.CommentCount,
		&reel.SaveCount,
		&reel.ShareCount,
		&reel.CreatedAt,
		&reel.UpdatedAt,
		&reel.DeletedAt,
	)
	if err != nil {
		return models.Reel{}, err
	}

	return reel, nil
}

func (r *ReelRepository) Create(
	ctx context.Context,
	reel models.Reel,
) (models.Reel, error) {
	query := `
		INSERT INTO reels (
			creator_user_id,
			artist_id,
			video_url,
			video_public_id,
			poster_url,
			poster_public_id,
			caption,
			music_id,
			podcast_episode_id,
			live_session_id,
			duration_ms,
			visibility,
			processing_status,
			moderation_status,
			published_at
		)
		VALUES (
			$1,
			$2,
			$3,
			$4,
			$5,
			$6,
			$7,
			$8,
			$9,
			$10,
			$11,
			$12,
			$13,
			$14,
			$15
		)
		RETURNING
	` + reelColumns("")

	return scanReel(
		r.db.QueryRow(
			ctx,
			query,
			reel.CreatorUserID,
			reel.ArtistID,
			reel.VideoURL,
			reel.VideoPublicID,
			reel.PosterURL,
			reel.PosterPublicID,
			reel.Caption,
			reel.MusicID,
			reel.PodcastEpisodeID,
			reel.LiveSessionID,
			reel.DurationMS,
			reel.Visibility,
			reel.ProcessingStatus,
			reel.ModerationStatus,
			reel.PublishedAt,
		),
	)
}

func (r *ReelRepository) GetByID(
	ctx context.Context,
	id int64,
) (models.Reel, error) {
	query := `
		SELECT
	` + reelColumns("") + `
		FROM reels
		WHERE id = $1
		  AND deleted_at IS NULL
	`

	return scanReel(
		r.db.QueryRow(
			ctx,
			query,
			id,
		),
	)
}

func (r *ReelRepository) GetPublicByID(
	ctx context.Context,
	id int64,
	viewerUserID *int,
) (models.ReelFeedItem, error) {
	query := `
		SELECT
	` + reelFeedColumns("$2") + `
		FROM reels r
		JOIN users u
		  ON u.id = r.creator_user_id
		LEFT JOIN artists a
		  ON a.id = r.artist_id
		LEFT JOIN music m
		  ON m.id = r.music_id
		WHERE r.id = $1
		  AND r.visibility = 'PUBLIC'
		  AND r.processing_status = 'READY'
		  AND r.moderation_status = 'APPROVED'
		  AND r.published_at IS NOT NULL
		  AND r.published_at <= NOW()
		  AND r.deleted_at IS NULL
	`

	return scanReelFeedItem(
		r.db.QueryRow(
			ctx,
			query,
			id,
			viewerUserID,
		),
	)
}

func (r *ReelRepository) GetPublicFeed(
	ctx context.Context,
	cursorPublishedAt *time.Time,
	cursorID *int64,
	limit int,
	viewerUserID *int,
	feed string,
) ([]models.ReelFeedItem, error) {
	if limit <= 0 {
		limit = 20
	}

	if limit > 100 {
		limit = 100
	}

	feedFilter := ""

	if feed == "following" {
		feedFilter = `
		  AND r.artist_id IS NOT NULL
		  AND EXISTS (
			SELECT 1
			FROM artist_follows feed_follow
			WHERE feed_follow.user_id = $4
			  AND feed_follow.artist_id = r.artist_id
		  )
		`
	}

	query := `
		SELECT
	` + reelFeedColumns("$4") + `
		FROM reels r
		JOIN users u
		  ON u.id = r.creator_user_id
		LEFT JOIN artists a
		  ON a.id = r.artist_id
		LEFT JOIN music m
		  ON m.id = r.music_id
		WHERE r.visibility = 'PUBLIC'
		  AND r.processing_status = 'READY'
		  AND r.moderation_status = 'APPROVED'
		  AND r.published_at IS NOT NULL
		  AND r.published_at <= NOW()
		  AND r.deleted_at IS NULL
	` + feedFilter + `
		  AND (
			$1::timestamptz IS NULL
			OR $2::bigint IS NULL
			OR (r.published_at, r.id) < ($1, $2)
		  )
		ORDER BY
			r.published_at DESC,
			r.id DESC
		LIMIT $3
	`

	rows, err := r.db.Query(
		ctx,
		query,
		cursorPublishedAt,
		cursorID,
		limit,
		viewerUserID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make(
		[]models.ReelFeedItem,
		0,
		limit,
	)

	for rows.Next() {
		item, err := scanReelFeedItem(rows)
		if err != nil {
			return nil, err
		}

		items = append(items, item)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return items, nil
}

func (r *ReelRepository) Update(
	ctx context.Context,
	reel models.Reel,
) (models.Reel, error) {
	query := `
		UPDATE reels
		SET
			artist_id = $2,
			video_url = $3,
			video_public_id = $4,
			poster_url = $5,
			poster_public_id = $6,
			caption = $7,
			music_id = $8,
			podcast_episode_id = $9,
			live_session_id = $10,
			duration_ms = $11,
			visibility = $12,
			processing_status = $13,
			moderation_status = $14,
			published_at = $15,
			updated_at = NOW()
		WHERE id = $1
		  AND deleted_at IS NULL
		RETURNING
	` + reelColumns("")

	return scanReel(
		r.db.QueryRow(
			ctx,
			query,
			reel.ID,
			reel.ArtistID,
			reel.VideoURL,
			reel.VideoPublicID,
			reel.PosterURL,
			reel.PosterPublicID,
			reel.Caption,
			reel.MusicID,
			reel.PodcastEpisodeID,
			reel.LiveSessionID,
			reel.DurationMS,
			reel.Visibility,
			reel.ProcessingStatus,
			reel.ModerationStatus,
			reel.PublishedAt,
		),
	)
}

func (r *ReelRepository) SoftDelete(
	ctx context.Context,
	id int64,
) error {
	commandTag, err := r.db.Exec(
		ctx,
		`
			UPDATE reels
			SET
				deleted_at = NOW(),
				updated_at = NOW()
			WHERE id = $1
			  AND deleted_at IS NULL
		`,
		id,
	)
	if err != nil {
		return err
	}

	if commandTag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}

	return nil
}

func reelFeedColumns(
	viewerUserPlaceholder string,
) string {
	return `
		r.id,
		r.creator_user_id,
		r.artist_id,
		r.video_url,
		r.video_public_id,
		r.poster_url,
		r.poster_public_id,
		r.caption,
		r.music_id,
		r.podcast_episode_id,
		r.live_session_id::text,
		r.duration_ms,
		r.visibility,
		r.processing_status,
		r.moderation_status,
		r.published_at,
		r.view_count,
		r.like_count,
		r.comment_count,
		r.save_count,
		r.share_count,
		r.created_at,
		r.updated_at,
		r.deleted_at,

		u.id,
		u.name,

		a.id,
		a.name,
		NULLIF(BTRIM(a.profile_image_url), ''),

		m.id,
		m.song_title,
		m.artist_name,
		NULLIF(BTRIM(m.image_url), ''),
		NULLIF(BTRIM(m.audio_url), ''),

		EXISTS (
			SELECT 1
			FROM reel_likes rl
			WHERE rl.reel_id = r.id
			  AND rl.user_id = ` + viewerUserPlaceholder + `
		),

		EXISTS (
			SELECT 1
			FROM reel_saves rs
			WHERE rs.reel_id = r.id
			  AND rs.user_id = ` + viewerUserPlaceholder + `
		),

		EXISTS (
			SELECT 1
			FROM artist_follows af
			WHERE af.user_id = ` + viewerUserPlaceholder + `
			  AND af.artist_id = r.artist_id
		)
	`
}

func scanReelFeedItem(
	row reelRowScanner,
) (models.ReelFeedItem, error) {
	var (
		item models.ReelFeedItem

		creatorUserID int64
		creatorName   string

		artistID              *int64
		artistName            *string
		artistProfileImageURL *string

		musicID         *int64
		musicTitle      *string
		musicArtistName *string
		musicImageURL   *string
		musicAudioURL   *string
	)

	err := row.Scan(
		&item.Reel.ID,
		&item.Reel.CreatorUserID,
		&item.Reel.ArtistID,
		&item.Reel.VideoURL,
		&item.Reel.VideoPublicID,
		&item.Reel.PosterURL,
		&item.Reel.PosterPublicID,
		&item.Reel.Caption,
		&item.Reel.MusicID,
		&item.Reel.PodcastEpisodeID,
		&item.Reel.LiveSessionID,
		&item.Reel.DurationMS,
		&item.Reel.Visibility,
		&item.Reel.ProcessingStatus,
		&item.Reel.ModerationStatus,
		&item.Reel.PublishedAt,
		&item.Reel.ViewCount,
		&item.Reel.LikeCount,
		&item.Reel.CommentCount,
		&item.Reel.SaveCount,
		&item.Reel.ShareCount,
		&item.Reel.CreatedAt,
		&item.Reel.UpdatedAt,
		&item.Reel.DeletedAt,

		&creatorUserID,
		&creatorName,

		&artistID,
		&artistName,
		&artistProfileImageURL,

		&musicID,
		&musicTitle,
		&musicArtistName,
		&musicImageURL,
		&musicAudioURL,

		&item.Viewer.Liked,
		&item.Viewer.Saved,
		&item.Viewer.FollowedCreator,
	)
	if err != nil {
		return models.ReelFeedItem{}, err
	}

	item.Creator = &models.ReelCreatorSummary{
		UserID: creatorUserID,
		Name:   creatorName,
	}

	if artistID != nil && artistName != nil {
		item.Artist = &models.ReelArtistSummary{
			ID:              *artistID,
			Name:            *artistName,
			ProfileImageURL: artistProfileImageURL,
		}

		item.Creator.Avatar = artistProfileImageURL
	}

	if musicID != nil &&
		musicTitle != nil &&
		musicArtistName != nil {
		item.Music = &models.ReelMusicSummary{
			ID:         *musicID,
			Title:      *musicTitle,
			ArtistName: *musicArtistName,
			ImageURL:   musicImageURL,
			AudioURL:   musicAudioURL,
		}
	}

	return item, nil
}
