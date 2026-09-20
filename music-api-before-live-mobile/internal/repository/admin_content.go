package repository

import (
	"context"
	"errors"
	"strconv"
	"strings"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
)

var (
	ErrAdminContentNotFound = errors.New(
		"admin: content not found",
	)

	ErrAdminContentAlreadyModerated = errors.New(
		"admin: content is already hidden",
	)

	ErrAdminContentNotModerated = errors.New(
		"admin: content is not hidden",
	)
)

// adminVisibilityCondition translates the admin visibility filter
// into a SQL fragment over the given alias.
func adminVisibilityCondition(
	alias string,
	visibility string,
) string {
	switch visibility {
	case "ALL", "":
		return "TRUE"
	case "HIDDEN":
		return alias + ".is_moderated = TRUE"
	case "VISIBLE":
		return alias + ".is_moderated = FALSE"
	default:
		// Unknown filters match nothing rather than everything.
		return "FALSE"
	}
}

// ListAdminTracks returns one page of tracks for the admin music
// listing, including hidden tracks and their moderation state.
func (r *AdminRepository) ListAdminTracks(
	ctx context.Context,
	filters models.AdminContentListFilters,
) ([]models.AdminTrackSummary, error) {
	args := []any{}
	conditions := []string{
		adminVisibilityCondition(
			"m",
			filters.Visibility,
		),
	}

	search := strings.TrimSpace(
		strings.ToLower(
			filters.Search,
		),
	)

	if search != "" {
		args = append(args, "%"+search+"%")
		conditions = append(
			conditions,
			"(LOWER(m.song_title) ILIKE $"+
				strconv.Itoa(len(args))+
				" OR LOWER(m.artist_name) ILIKE $"+
				strconv.Itoa(len(args))+
				")",
		)
	}

	offset := (filters.Page - 1) * filters.Limit

	args = append(
		args,
		filters.Limit,
		offset,
	)

	query := `
		SELECT
			m.id,
			m.artist_id,
			m.release_id,
			m.track_number,
			m.artist_name,
			m.song_title,
			m.genre,
			COALESCE(m.image_url, ''),
			COALESCE(m.image_public_id, ''),
			COALESCE(m.audio_url, ''),
			COALESCE(m.audio_public_id, ''),
			COALESCE(m.audio_key, ''),
			m.likes,
			m.loves,
			m.rating,
			m.date_posted,
			m.is_moderated,
			m.moderated_at,
			m.moderation_reason
		FROM music m
		WHERE ` + strings.Join(
		conditions,
		" AND ",
	) + `
		ORDER BY m.is_moderated DESC, m.date_posted DESC, m.id DESC
		LIMIT $` + strconv.Itoa(len(args)-1) + `
		OFFSET $` + strconv.Itoa(len(args)) + `
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		args...,
	)
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	tracks := []models.AdminTrackSummary{}

	for rows.Next() {
		track := models.AdminTrackSummary{}

		err := rows.Scan(
			&track.ID,
			&track.ArtistID,
			&track.ReleaseID,
			&track.TrackNumber,
			&track.ArtistName,
			&track.SongTitle,
			&track.Genre,
			&track.ImageURL,
			&track.ImagePublicID,
			&track.AudioURL,
			&track.AudioPublicID,
			&track.AudioKey,
			&track.Likes,
			&track.Loves,
			&track.Rating,
			&track.DatePosted,
			&track.IsModerated,
			&track.ModeratedAt,
			&track.ModerationReason,
		)

		if err != nil {
			return nil, err
		}

		tracks = append(
			tracks,
			track,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return tracks, nil
}

// CountAdminTracks counts tracks matching the same filters used by
// ListAdminTracks.
func (r *AdminRepository) CountAdminTracks(
	ctx context.Context,
	filters models.AdminContentListFilters,
) (int64, error) {
	return r.countAdminContent(
		ctx,
		"music m",
		"m",
		filters,
		"(LOWER(m.song_title) ILIKE $1 OR LOWER(m.artist_name) ILIKE $1)",
	)
}

// countAdminContent is the shared COUNT helper for admin listings.
// The searchExpression must reference $1.
func (r *AdminRepository) countAdminContent(
	ctx context.Context,
	fromClause string,
	alias string,
	filters models.AdminContentListFilters,
	searchExpression string,
) (int64, error) {
	conditions := []string{
		adminVisibilityCondition(
			alias,
			filters.Visibility,
		),
	}

	args := []any{}

	search := strings.TrimSpace(
		strings.ToLower(
			filters.Search,
		),
	)

	if search != "" {
		args = append(
			args,
			"%"+search+"%",
		)
		conditions = append(
			conditions,
			searchExpression,
		)
	}

	query := `
		SELECT COUNT(*)
		FROM ` + fromClause + `
		WHERE ` + strings.Join(
		conditions,
		" AND ",
	)

	var total int64

	err := r.DB.QueryRow(
		ctx,
		query,
		args...,
	).Scan(&total)

	if err != nil {
		return 0, err
	}

	return total, nil
}

// ListAdminReleases returns one page of releases for the admin
// music listing, including hidden releases.
func (r *AdminRepository) ListAdminReleases(
	ctx context.Context,
	filters models.AdminContentListFilters,
) ([]models.AdminReleaseSummary, error) {
	args := []any{}
	conditions := []string{
		adminVisibilityCondition(
			"rel",
			filters.Visibility,
		),
	}

	search := strings.TrimSpace(
		strings.ToLower(
			filters.Search,
		),
	)

	if search != "" {
		args = append(args, "%"+search+"%")
		conditions = append(
			conditions,
			"(LOWER(rel.title) ILIKE $"+
				strconv.Itoa(len(args))+
				" OR LOWER(a.name) ILIKE $"+
				strconv.Itoa(len(args))+
				")",
		)
	}

	offset := (filters.Page - 1) * filters.Limit

	args = append(
		args,
		filters.Limit,
		offset,
	)

	query := `
		SELECT
			rel.id,
			rel.artist_id,
			rel.title,
			rel.release_type,
			COALESCE(rel.cover_image_url, ''),
			COALESCE(rel.cover_image_public_id, ''),
			COALESCE(rel.description, ''),
			rel.release_date,
			rel.is_published,
			rel.created_at,
			rel.updated_at,
			a.name,
			rel.is_moderated,
			rel.moderated_at,
			rel.moderation_reason
		FROM releases rel
		INNER JOIN artists a
			ON a.id = rel.artist_id
		WHERE ` + strings.Join(
		conditions,
		" AND ",
	) + `
		ORDER BY rel.is_moderated DESC, rel.created_at DESC, rel.id DESC
		LIMIT $` + strconv.Itoa(len(args)-1) + `
		OFFSET $` + strconv.Itoa(len(args)) + `
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		args...,
	)
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	releases := []models.AdminReleaseSummary{}

	for rows.Next() {
		release := models.AdminReleaseSummary{}

		err := rows.Scan(
			&release.ID,
			&release.ArtistID,
			&release.Title,
			&release.ReleaseType,
			&release.CoverImageURL,
			&release.CoverImagePublicID,
			&release.Description,
			&release.ReleaseDate,
			&release.IsPublished,
			&release.CreatedAt,
			&release.UpdatedAt,
			&release.ArtistName,
			&release.IsModerated,
			&release.ModeratedAt,
			&release.ModerationReason,
		)

		if err != nil {
			return nil, err
		}

		releases = append(
			releases,
			release,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return releases, nil
}

// CountAdminReleases counts releases matching the same filters used
// by ListAdminReleases.
func (r *AdminRepository) CountAdminReleases(
	ctx context.Context,
	filters models.AdminContentListFilters,
) (int64, error) {
	// Visibility and search both reference the release alias; the
	// artist join is required for the artist-name search.
	conditions := []string{
		adminVisibilityCondition(
			"rel",
			filters.Visibility,
		),
	}

	args := []any{}

	search := strings.TrimSpace(
		strings.ToLower(
			filters.Search,
		),
	)

	if search != "" {
		args = append(
			args,
			"%"+search+"%",
		)
		conditions = append(
			conditions,
			"(LOWER(rel.title) ILIKE $1 OR LOWER(a.name) ILIKE $1)",
		)
	}

	query := `
		SELECT COUNT(*)
		FROM releases rel
		INNER JOIN artists a
			ON a.id = rel.artist_id
		WHERE ` + strings.Join(
		conditions,
		" AND ",
	)

	var total int64

	err := r.DB.QueryRow(
		ctx,
		query,
		args...,
	).Scan(&total)

	if err != nil {
		return 0, err
	}

	return total, nil
}

// ListAdminArtists returns one page of artist profiles joined with
// their owning account status.
func (r *AdminRepository) ListAdminArtists(
	ctx context.Context,
	filters models.AdminContentListFilters,
) ([]models.AdminManagedArtist, error) {
	args := []any{}
	conditions := []string{
		adminVisibilityCondition(
			"a",
			filters.Visibility,
		),
	}

	search := strings.TrimSpace(
		strings.ToLower(
			filters.Search,
		),
	)

	if search != "" {
		args = append(args, "%"+search+"%")
		conditions = append(
			conditions,
			"(LOWER(a.name) ILIKE $"+
				strconv.Itoa(len(args))+
				" OR LOWER(u.email) ILIKE $"+
				strconv.Itoa(len(args))+
				")",
		)
	}

	offset := (filters.Page - 1) * filters.Limit

	args = append(
		args,
		filters.Limit,
		offset,
	)

	query := `
		SELECT
			a.id,
			a.user_id,
			a.name,
			a.email,
			a.password_hash,
			a.bio,
			a.profile_image_url,
			a.profile_image_public_id,
			a.hero_video_url,
			a.hero_video_public_id,
			a.hero_video_poster_url,
			a.hero_video_poster_public_id,
			a.created_at,
			a.updated_at,
			u.email,
			u.is_suspended,
			a.is_moderated,
			a.moderated_at,
			a.moderation_reason
		FROM artists a
		INNER JOIN users u
			ON u.id = a.user_id
		WHERE ` + strings.Join(
		conditions,
		" AND ",
	) + `
		ORDER BY a.is_moderated DESC, a.created_at DESC, a.id DESC
		LIMIT $` + strconv.Itoa(len(args)-1) + `
		OFFSET $` + strconv.Itoa(len(args)) + `
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		args...,
	)
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	artists := []models.AdminManagedArtist{}

	for rows.Next() {
		artist := models.AdminManagedArtist{}

		err := rows.Scan(
			&artist.ID,
			&artist.UserID,
			&artist.Name,
			&artist.Email,
			&artist.PasswordHash,
			&artist.Bio,
			&artist.ProfileImageURL,
			&artist.ProfileImagePublicID,
			&artist.HeroVideoURL,
			&artist.HeroVideoPublicID,
			&artist.HeroVideoPosterURL,
			&artist.HeroVideoPosterPublicID,
			&artist.CreatedAt,
			&artist.UpdatedAt,
			&artist.OwnerEmail,
			&artist.OwnerIsSuspended,
			&artist.IsModerated,
			&artist.ModeratedAt,
			&artist.ModerationReason,
		)

		if err != nil {
			return nil, err
		}

		artists = append(
			artists,
			artist,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return artists, nil
}

// CountAdminArtists counts artists matching the same filters used by
// ListAdminArtists.
func (r *AdminRepository) CountAdminArtists(
	ctx context.Context,
	filters models.AdminContentListFilters,
) (int64, error) {
	conditions := []string{
		adminVisibilityCondition(
			"a",
			filters.Visibility,
		),
	}

	args := []any{}

	search := strings.TrimSpace(
		strings.ToLower(
			filters.Search,
		),
	)

	if search != "" {
		args = append(
			args,
			"%"+search+"%",
		)
		conditions = append(
			conditions,
			"(LOWER(a.name) ILIKE $1 OR LOWER(u.email) ILIKE $1)",
		)
	}

	query := `
		SELECT COUNT(*)
		FROM artists a
		INNER JOIN users u
			ON u.id = a.user_id
		WHERE ` + strings.Join(
		conditions,
		" AND ",
	)

	var total int64

	err := r.DB.QueryRow(
		ctx,
		query,
		args...,
	).Scan(&total)

	if err != nil {
		return 0, err
	}

	return total, nil
}

// ListAdminPodcasts returns one page of podcasts joined with their
// owning account status.
func (r *AdminRepository) ListAdminPodcasts(
	ctx context.Context,
	filters models.AdminContentListFilters,
) ([]models.AdminManagedPodcast, error) {
	args := []any{}
	conditions := []string{
		adminVisibilityCondition(
			"p",
			filters.Visibility,
		),
	}

	search := strings.TrimSpace(
		strings.ToLower(
			filters.Search,
		),
	)

	if search != "" {
		args = append(args, "%"+search+"%")
		conditions = append(
			conditions,
			"(LOWER(p.title) ILIKE $"+
				strconv.Itoa(len(args))+
				" OR LOWER(u.email) ILIKE $"+
				strconv.Itoa(len(args))+
				")",
		)
	}

	offset := (filters.Page - 1) * filters.Limit

	args = append(
		args,
		filters.Limit,
		offset,
	)

	query := `
		SELECT
			p.id,
			p.owner_user_id,
			p.title,
			p.slug,
			p.description,
			p.category,
			p.artwork_url,
			p.artwork_public_id,
			p.status,
			p.is_explicit,
			p.published_at,
			p.created_at,
			p.updated_at,
			u.email,
			u.is_suspended,
			p.is_moderated,
			p.moderated_at,
			p.moderation_reason
		FROM podcasts p
		INNER JOIN users u
			ON u.id = p.owner_user_id
		WHERE ` + strings.Join(
		conditions,
		" AND ",
	) + `
		ORDER BY p.is_moderated DESC, p.created_at DESC, p.id DESC
		LIMIT $` + strconv.Itoa(len(args)-1) + `
		OFFSET $` + strconv.Itoa(len(args)) + `
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		args...,
	)
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	podcasts := []models.AdminManagedPodcast{}

	for rows.Next() {
		podcast := models.AdminManagedPodcast{}

		err := rows.Scan(
			&podcast.ID,
			&podcast.OwnerUserID,
			&podcast.Title,
			&podcast.Slug,
			&podcast.Description,
			&podcast.Category,
			&podcast.ArtworkURL,
			&podcast.ArtworkPublicID,
			&podcast.Status,
			&podcast.IsExplicit,
			&podcast.PublishedAt,
			&podcast.CreatedAt,
			&podcast.UpdatedAt,
			&podcast.OwnerEmail,
			&podcast.OwnerIsSuspended,
			&podcast.IsModerated,
			&podcast.ModeratedAt,
			&podcast.ModerationReason,
		)

		if err != nil {
			return nil, err
		}

		podcasts = append(
			podcasts,
			podcast,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return podcasts, nil
}

// CountAdminPodcasts counts podcasts matching the same filters used
// by ListAdminPodcasts.
func (r *AdminRepository) CountAdminPodcasts(
	ctx context.Context,
	filters models.AdminContentListFilters,
) (int64, error) {
	conditions := []string{
		adminVisibilityCondition(
			"p",
			filters.Visibility,
		),
	}

	args := []any{}

	search := strings.TrimSpace(
		strings.ToLower(
			filters.Search,
		),
	)

	if search != "" {
		args = append(
			args,
			"%"+search+"%",
		)
		conditions = append(
			conditions,
			"(LOWER(p.title) ILIKE $1 OR LOWER(u.email) ILIKE $1)",
		)
	}

	query := `
		SELECT COUNT(*)
		FROM podcasts p
		INNER JOIN users u
			ON u.id = p.owner_user_id
		WHERE ` + strings.Join(
		conditions,
		" AND ",
	)

	var total int64

	err := r.DB.QueryRow(
		ctx,
		query,
		args...,
	).Scan(&total)

	if err != nil {
		return 0, err
	}

	return total, nil
}

// ListAdminEpisodesByPodcast returns every episode of one podcast
// with its moderation state, newest first.
func (r *AdminRepository) ListAdminEpisodesByPodcast(
	ctx context.Context,
	podcastID int64,
) ([]models.AdminManagedEpisode, error) {
	query := `
		SELECT
	` + podcastEpisodeColumns() + `,
			is_moderated,
			moderated_at,
			moderation_reason
		FROM podcast_episodes
		WHERE podcast_id = $1
		ORDER BY
			created_at DESC,
			id DESC
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		podcastID,
	)
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	episodes := []models.AdminManagedEpisode{}

	for rows.Next() {
		episode := models.AdminManagedEpisode{}

		err := scanAdminPodcastEpisode(
			rows,
			&episode,
		)

		if err != nil {
			return nil, err
		}

		episodes = append(
			episodes,
			episode,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return episodes, nil
}

// GetAdminPodcast returns one podcast with owner and moderation
// state for the admin podcast detail view.
func (r *AdminRepository) GetAdminPodcast(
	ctx context.Context,
	podcastID int64,
) (models.AdminManagedPodcast, error) {
	query := `
		SELECT
			p.id,
			p.owner_user_id,
			p.title,
			p.slug,
			p.description,
			p.category,
			p.artwork_url,
			p.artwork_public_id,
			p.status,
			p.is_explicit,
			p.published_at,
			p.created_at,
			p.updated_at,
			u.email,
			u.is_suspended,
			p.is_moderated,
			p.moderated_at,
			p.moderation_reason
		FROM podcasts p
		INNER JOIN users u
			ON u.id = p.owner_user_id
		WHERE p.id = $1
	`

	podcast := models.AdminManagedPodcast{}

	err := r.DB.QueryRow(
		ctx,
		query,
		podcastID,
	).Scan(
		&podcast.ID,
		&podcast.OwnerUserID,
		&podcast.Title,
		&podcast.Slug,
		&podcast.Description,
		&podcast.Category,
		&podcast.ArtworkURL,
		&podcast.ArtworkPublicID,
		&podcast.Status,
		&podcast.IsExplicit,
		&podcast.PublishedAt,
		&podcast.CreatedAt,
		&podcast.UpdatedAt,
		&podcast.OwnerEmail,
		&podcast.OwnerIsSuspended,
		&podcast.IsModerated,
		&podcast.ModeratedAt,
		&podcast.ModerationReason,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.AdminManagedPodcast{},
				ErrAdminContentNotFound
		}

		return models.AdminManagedPodcast{}, err
	}

	return podcast, nil
}

// scanAdminPodcastEpisode scans an episode row plus the moderation
// columns appended by ListAdminEpisodesByPodcast.
func scanAdminPodcastEpisode(
	row pgx.Row,
	episode *models.AdminManagedEpisode,
) error {
	return row.Scan(
		&episode.ID,
		&episode.PodcastID,
		&episode.Title,
		&episode.Slug,
		&episode.Description,
		&episode.SeasonNumber,
		&episode.EpisodeNumber,
		&episode.EpisodeType,
		&episode.AudioURL,
		&episode.AudioPublicID,
		&episode.ArtworkURL,
		&episode.ArtworkPublicID,
		&episode.DurationMS,
		&episode.Status,
		&episode.IsExplicit,
		&episode.ScheduledAt,
		&episode.PublishedAt,
		&episode.CreatedAt,
		&episode.UpdatedAt,
		&episode.IsModerated,
		&episode.ModeratedAt,
		&episode.ModerationReason,
	)
}

// moderationAuditDescriptor maps a moderated table to the audit
// action and target type of a hide/restore on it.
func moderationAuditDescriptor(
	table string,
	hide bool,
) (action string, targetType string) {
	switch table {
	case "music":
		targetType = AuditTargetTrack
		if hide {
			action = AuditActionTrackHide
		} else {
			action = AuditActionTrackRestore
		}

	case "releases":
		targetType = AuditTargetRelease
		if hide {
			action = AuditActionReleaseHide
		} else {
			action = AuditActionReleaseRestore
		}

	case "artists":
		targetType = AuditTargetArtist
		if hide {
			action = AuditActionArtistHide
		} else {
			action = AuditActionArtistRestore
		}

	case "podcasts":
		targetType = AuditTargetPodcast
		if hide {
			action = AuditActionPodcastHide
		} else {
			action = AuditActionPodcastRestore
		}

	case "podcast_episodes":
		targetType = AuditTargetPodcastEpisode
		if hide {
			action = AuditActionEpisodeHide
		} else {
			action = AuditActionEpisodeRestore
		}
	}

	return action, targetType
}

// setModeration is the shared, transactional hide/restore core. The
// row is locked first so the state check and update cannot race,
// and the action is audited in the same transaction.
func (r *AdminRepository) setModeration(
	ctx context.Context,
	table string,
	id int64,
	hide bool,
	reason string,
	actorID int,
) error {
	tx, err := r.DB.Begin(
		ctx,
	)
	if err != nil {
		return err
	}

	defer tx.Rollback(
		ctx,
	)

	lockQuery := `
		SELECT is_moderated
		FROM ` + table + `
		WHERE id = $1
		FOR UPDATE
	`

	var currentlyModerated bool

	err = tx.QueryRow(
		ctx,
		lockQuery,
		id,
	).Scan(&currentlyModerated)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrAdminContentNotFound
		}

		return err
	}

	if hide && currentlyModerated {
		return ErrAdminContentAlreadyModerated
	}

	if !hide && !currentlyModerated {
		return ErrAdminContentNotModerated
	}

	// The music table predates the migration era and has no
	// updated_at column; every other moderated table does.
	updateQuery := `
		UPDATE ` + table + `
		SET is_moderated = $2,
		    moderated_at = CASE WHEN $2 THEN NOW() ELSE NULL END,
		    moderation_reason = CASE WHEN $2 THEN NULLIF($3, '') ELSE NULL END`

	if table != "music" {
		updateQuery += `,
		    updated_at = NOW()`
	}

	updateQuery += `
		WHERE id = $1
	`

	commandTag, err := tx.Exec(
		ctx,
		updateQuery,
		id,
		hide,
		reason,
	)

	if err != nil {
		return err
	}

	if commandTag.RowsAffected() == 0 {
		return ErrAdminContentNotFound
	}

	auditAction, auditTargetType :=
		moderationAuditDescriptor(
			table,
			hide,
		)

	if err := insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorID,
			Action:      auditAction,
			TargetType:  auditTargetType,
			TargetID: strconv.FormatInt(
				id,
				10,
			),
			Metadata: map[string]string{
				"reason": reason,
			},
		},
	); err != nil {
		return err
	}

	return tx.Commit(
		ctx,
	)
}

// SetTrackModeration hides or restores a track.
func (r *AdminRepository) SetTrackModeration(
	ctx context.Context,
	trackID int64,
	hide bool,
	reason string,
	actorID int,
) error {
	return r.setModeration(
		ctx,
		"music",
		trackID,
		hide,
		reason,
		actorID,
	)
}

// SetReleaseModeration hides or restores a release.
func (r *AdminRepository) SetReleaseModeration(
	ctx context.Context,
	releaseID int,
	hide bool,
	reason string,
	actorID int,
) error {
	return r.setModeration(
		ctx,
		"releases",
		int64(releaseID),
		hide,
		reason,
		actorID,
	)
}

// SetArtistModeration hides or restores an artist profile.
func (r *AdminRepository) SetArtistModeration(
	ctx context.Context,
	artistID int,
	hide bool,
	reason string,
	actorID int,
) error {
	return r.setModeration(
		ctx,
		"artists",
		int64(artistID),
		hide,
		reason,
		actorID,
	)
}

// SetPodcastModeration hides or restores a podcast.
func (r *AdminRepository) SetPodcastModeration(
	ctx context.Context,
	podcastID int64,
	hide bool,
	reason string,
	actorID int,
) error {
	return r.setModeration(
		ctx,
		"podcasts",
		podcastID,
		hide,
		reason,
		actorID,
	)
}

// SetEpisodeModeration hides or restores a podcast episode.
func (r *AdminRepository) SetEpisodeModeration(
	ctx context.Context,
	episodeID int64,
	hide bool,
	reason string,
	actorID int,
) error {
	return r.setModeration(
		ctx,
		"podcast_episodes",
		episodeID,
		hide,
		reason,
		actorID,
	)
}
