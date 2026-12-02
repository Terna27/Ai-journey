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
		` + prefix + `music_start_ms,
		` + prefix + `music_end_ms,
		` + prefix + `music_volume,
		` + prefix + `original_audio_volume,
		` + prefix + `original_audio_muted,
		` + prefix + `visibility,
		` + prefix + `processing_status,
		` + prefix + `moderation_status,
		` + prefix + `render_attempts,
		` + prefix + `render_error,
		` + prefix + `edit_manifest::text,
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
		&reel.MusicStartMS,
		&reel.MusicEndMS,
		&reel.MusicVolume,
		&reel.OriginalAudioVolume,
		&reel.OriginalAudioMuted,
		&reel.Visibility,
		&reel.ProcessingStatus,
		&reel.ModerationStatus,
		&reel.RenderAttempts,
		&reel.RenderError,
		&reel.EditManifest,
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
			music_start_ms,
			music_end_ms,
			music_volume,
			original_audio_volume,
			original_audio_muted,
			visibility,
			processing_status,
			moderation_status,
			edit_manifest,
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
			$15,
			$16,
			$17,
			$18,
			$19,
			$20::jsonb,
			$21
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
			reel.MusicStartMS,
			reel.MusicEndMS,
			reel.MusicVolume,
			reel.OriginalAudioVolume,
			reel.OriginalAudioMuted,
			reel.Visibility,
			reel.ProcessingStatus,
			reel.ModerationStatus,
			reel.EditManifest,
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

const reelLiveBroadcastJoin = `
	LEFT JOIN LATERAL (
		SELECT
			pls.id AS live_session_id,
			pls.status AS live_session_status,
			pls.episode_id AS live_episode_id,
			pe.title AS live_episode_title,
			p.title AS live_podcast_title,
			NULLIF(BTRIM(COALESCE(NULLIF(BTRIM(pe.artwork_url), ''), p.artwork_url)), '') AS live_artwork_url,
			pls.scheduled_start_at AS live_scheduled_start_at,
			(
				SELECT COUNT(*)
				FROM podcast_live_listeners pl
				WHERE pl.live_session_id = pls.id
			) AS live_total_listener_entries
		FROM podcast_live_sessions pls
		JOIN podcast_episodes pe
		  ON pe.id = pls.episode_id
		JOIN podcasts p
		  ON p.id = pe.podcast_id
		WHERE pls.host_user_id = r.creator_user_id
		  AND pls.status IN ('LIVE', 'SCHEDULED')
		  AND p.status = 'PUBLISHED'
		  AND pe.status IN ('LIVE', 'SCHEDULED')
		  AND NOT p.is_moderated
		  AND NOT pe.is_moderated
		  AND (
			pls.status = 'LIVE'
			OR pls.id = r.live_session_id
		  )
		ORDER BY
			(pls.status = 'LIVE') DESC,
			(r.live_session_id IS NOT NULL AND pls.id = r.live_session_id) DESC,
			pls.scheduled_start_at ASC,
			pls.id ASC
		LIMIT 1
	) live_sess ON TRUE
`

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
	` + reelLiveBroadcastJoin + `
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
		  AND EXISTS (
			SELECT 1
			FROM reel_user_follows feed_follow
			WHERE feed_follow.follower_user_id = $4
			  AND feed_follow.followed_user_id = r.creator_user_id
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
	` + reelLiveBroadcastJoin + `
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

func (r *ReelRepository) GetByCreator(
	ctx context.Context,
	creatorUserID int64,
	cursorCreatedAt *time.Time,
	cursorID *int64,
	limit int,
) ([]models.ReelFeedItem, error) {
	if limit <= 0 {
		limit = 20
	}

	if limit > 100 {
		limit = 100
	}

	/*
	 * Owner listing intentionally does NOT apply public-feed
	 * eligibility rules.
	 *
	 * The creator must be able to see:
	 * - pending Reels
	 * - rejected / blocked Reels
	 * - private / followers-only Reels
	 * - unpublished Reels
	 * - failed / processing Reels
	 */
	query := `
		SELECT
	` + reelFeedColumns("$1") + `
		FROM reels r
		JOIN users u
		  ON u.id = r.creator_user_id
		LEFT JOIN artists a
		  ON a.id = r.artist_id
		LEFT JOIN music m
		  ON m.id = r.music_id
	` + reelLiveBroadcastJoin + `
		WHERE r.creator_user_id = $1
		  AND r.deleted_at IS NULL
		  AND (
			$2::timestamptz IS NULL
			OR $3::bigint IS NULL
			OR (r.created_at, r.id) < ($2, $3)
		  )
		ORDER BY
			r.created_at DESC,
			r.id DESC
		LIMIT $4
	`

	rows, err := r.db.Query(
		ctx,
		query,
		creatorUserID,
		cursorCreatedAt,
		cursorID,
		limit,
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
			music_start_ms = $12,
			music_end_ms = $13,
			music_volume = $14,
			original_audio_volume = $15,
			original_audio_muted = $16,
			visibility = $17,
			processing_status = $18,
			moderation_status = $19,
			published_at = $20,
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
			reel.MusicStartMS,
			reel.MusicEndMS,
			reel.MusicVolume,
			reel.OriginalAudioVolume,
			reel.OriginalAudioMuted,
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
		r.music_start_ms,
		r.music_end_ms,
		r.music_volume,
		r.original_audio_volume,
		r.original_audio_muted,
		r.visibility,
		r.processing_status,
		r.moderation_status,
		r.render_attempts,
		r.render_error,
		r.edit_manifest::text,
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
		),

		live_sess.live_session_id::text,
		live_sess.live_session_status,
		live_sess.live_episode_id,
		live_sess.live_episode_title,
		live_sess.live_podcast_title,
		live_sess.live_artwork_url,
		live_sess.live_scheduled_start_at,
		COALESCE(live_sess.live_total_listener_entries, 0)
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

		liveSessionID            *string
		liveSessionStatus        *string
		liveEpisodeID            *int64
		liveEpisodeTitle         *string
		livePodcastTitle         *string
		liveArtworkURL           *string
		liveScheduledStartAt     *time.Time
		liveTotalListenerEntries int64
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
		&item.Reel.MusicStartMS,
		&item.Reel.MusicEndMS,
		&item.Reel.MusicVolume,
		&item.Reel.OriginalAudioVolume,
		&item.Reel.OriginalAudioMuted,
		&item.Reel.Visibility,
		&item.Reel.ProcessingStatus,
		&item.Reel.ModerationStatus,
		&item.Reel.RenderAttempts,
		&item.Reel.RenderError,
		&item.Reel.EditManifest,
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

		&liveSessionID,
		&liveSessionStatus,
		&liveEpisodeID,
		&liveEpisodeTitle,
		&livePodcastTitle,
		&liveArtworkURL,
		&liveScheduledStartAt,
		&liveTotalListenerEntries,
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

	if liveSessionID != nil && *liveSessionID != "" &&
		liveSessionStatus != nil &&
		liveEpisodeID != nil &&
		liveEpisodeTitle != nil &&
		livePodcastTitle != nil &&
		liveScheduledStartAt != nil {
		item.LiveBroadcast = &models.ReelLiveBroadcast{
			SessionID:            *liveSessionID,
			Status:               *liveSessionStatus,
			Title:                *liveEpisodeTitle,
			EpisodeID:            *liveEpisodeID,
			EpisodeTitle:         *liveEpisodeTitle,
			PodcastTitle:         *livePodcastTitle,
			ArtworkURL:           liveArtworkURL,
			ScheduledStartAt:     *liveScheduledStartAt,
			TotalListenerEntries: liveTotalListenerEntries,
		}
	}

	return item, nil
}
