package repository

import (
	"context"
	"errors"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ErrCreatorContentNotFound reports a track, release, or episode
// that does not exist OR does not belong to the requesting
// creator. Both cases are deliberately indistinguishable so the
// analytics endpoints cannot be used to probe other creators'
// content IDs.
var ErrCreatorContentNotFound = errors.New(
	"creator analytics: content not found",
)

// CreatorAnalyticsRepository computes the creator dashboard
// aggregates with pure SQL. Every query enforces ownership in
// its JOIN/WHERE (artists.user_id, podcasts.owner_user_id, or
// host_user_id) — ownership is never decided by the caller.
//
// All listener metrics are authenticated-only by construction:
// playback_sessions and podcast_playback_sessions require a
// verified user, so anonymous plays are not recorded anywhere.
// The creator's own user_id is excluded from audience counts so
// the numbers describe listeners, not the creator self-playing
// their own catalog.
type CreatorAnalyticsRepository struct {
	DB *pgxpool.Pool
}

func NewCreatorAnalyticsRepository(
	db *pgxpool.Pool,
) *CreatorAnalyticsRepository {
	return &CreatorAnalyticsRepository{
		DB: db,
	}
}

// The window parameters follow one convention across every
// query: $1 is the creator's user ID, $2 the selected window
// start (NULL = all time), $3/$4 the comparison window start
// and end (NULL = no comparison).
//
// A NULL comparison window simply matches no rows, so the
// previous-window columns come back as zero — no dynamic SQL is
// needed for the "all" range.
const (
	// creatorSinceClause matches rows on or after the selected
	// window start; NULL means all time.
	creatorSinceClause = "COALESCE($2::timestamptz, '-infinity'::timestamptz)"

	// creatorPruneClause restricts a scan to the union of both
	// windows so short ranges never aggregate the full history.
	creatorPruneClause = "COALESCE($3::timestamptz, '-infinity'::timestamptz)"
)

// creatorWindowArgs builds the shared $1..$4 parameter list.
func creatorWindowArgs(
	userID int,
	window models.CreatorAnalyticsWindow,
) []any {
	return []any{
		userID,
		window.Since,
		window.CompareSince,
		window.CompareUntil,
	}
}

// creatorMusicJoin is the ownership-enforcing music access path:
// only playback sessions of tracks whose artist belongs to the
// requesting user, excluding the creator's own sessions.
const creatorMusicJoin = `
	FROM playback_sessions ps
	JOIN music m ON m.id = ps.music_id
	JOIN artists a ON a.id = m.artist_id
	WHERE a.user_id = $1
	  AND ps.user_id <> $1
`

// creatorPodcastJoin is the ownership-enforcing podcast access
// path: only playback sessions of episodes of podcasts owned by
// the requesting user, excluding the creator's own sessions.
const creatorPodcastJoin = `
	FROM podcast_playback_sessions pps
	JOIN podcast_episodes pe ON pe.id = pps.episode_id
	JOIN podcasts p ON p.id = pe.podcast_id
	WHERE p.owner_user_id = $1
	  AND pps.user_id <> $1
`

// GetCreatorMusicSummary returns the music totals for the
// selected window and the comparison window in one aggregate
// query. Qualified plays use qualified_at; session starts,
// completions, and listening time use started_at.
func (r *CreatorAnalyticsRepository) GetCreatorMusicSummary(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorMusicSummary, error) {
	query := `
		SELECT
			COUNT(*) FILTER (
				WHERE ps.started_at >= ` + creatorSinceClause + `
			) AS session_starts,
			COUNT(*) FILTER (
				WHERE ps.started_at >= $3::timestamptz AND ps.started_at < $4::timestamptz
			) AS prev_session_starts,
			COUNT(*) FILTER (
				WHERE ps.qualified
				  AND ps.qualified_at >= ` + creatorSinceClause + `
			) AS qualified_plays,
			COUNT(*) FILTER (
				WHERE ps.qualified
				  AND ps.qualified_at >= $3::timestamptz AND ps.qualified_at < $4::timestamptz
			) AS prev_qualified_plays,
			COUNT(DISTINCT ps.user_id) FILTER (
				WHERE ps.qualified
				  AND ps.qualified_at >= ` + creatorSinceClause + `
			) AS unique_listeners,
			COUNT(DISTINCT ps.user_id) FILTER (
				WHERE ps.qualified
				  AND ps.qualified_at >= $3::timestamptz AND ps.qualified_at < $4::timestamptz
			) AS prev_unique_listeners,
			COUNT(*) FILTER (
				WHERE ps.completed
				  AND ps.started_at >= ` + creatorSinceClause + `
			) AS completed_sessions,
			COUNT(*) FILTER (
				WHERE ps.completed
				  AND ps.started_at >= $3::timestamptz AND ps.started_at < $4::timestamptz
			) AS prev_completed_sessions,
			COALESCE(SUM(ps.listened_ms) FILTER (
				WHERE ps.started_at >= ` + creatorSinceClause + `
			), 0) AS total_listened_ms,
			COALESCE(SUM(ps.listened_ms) FILTER (
				WHERE ps.started_at >= $3::timestamptz AND ps.started_at < $4::timestamptz
			), 0) AS prev_total_listened_ms
	` + creatorMusicJoin + `
		  AND ps.started_at >= ` + creatorPruneClause + `
	`

	var summary models.CreatorMusicSummary

	err := r.DB.QueryRow(
		ctx,
		query,
		creatorWindowArgs(
			userID,
			window,
		)...,
	).Scan(
		&summary.Current.SessionStarts,
		&summary.Previous.SessionStarts,
		&summary.Current.QualifiedPlays,
		&summary.Previous.QualifiedPlays,
		&summary.Current.UniqueListeners,
		&summary.Previous.UniqueListeners,
		&summary.Current.CompletedSessions,
		&summary.Previous.CompletedSessions,
		&summary.Current.TotalListenedMS,
		&summary.Previous.TotalListenedMS,
	)

	if err != nil {
		return models.CreatorMusicSummary{}, err
	}

	return summary, nil
}

// GetCreatorMusicTimeseries returns per-day music aggregates,
// bucketed by the session's started_at day.
func (r *CreatorAnalyticsRepository) GetCreatorMusicTimeseries(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) ([]models.CreatorMusicDailyPoint, error) {
	query := `
		SELECT
			date_trunc('day', ps.started_at) AS day,
			COUNT(*) AS session_starts,
			COUNT(*) FILTER (WHERE ps.qualified) AS qualified_plays,
			COUNT(DISTINCT ps.user_id) FILTER (WHERE ps.qualified) AS unique_listeners
	` + creatorMusicJoin + `
		  AND ps.started_at >= ` + creatorSinceClause + `
		GROUP BY day
		ORDER BY day ASC
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		userID,
		window.Since,
	)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	points := make(
		[]models.CreatorMusicDailyPoint,
		0,
	)

	for rows.Next() {
		var point models.CreatorMusicDailyPoint

		err := rows.Scan(
			&point.Date,
			&point.SessionStarts,
			&point.QualifiedPlays,
			&point.UniqueListeners,
		)

		if err != nil {
			return nil, err
		}

		points = append(
			points,
			point,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return points, nil
}

// ListTopCreatorTracks returns the creator's best-performing
// tracks in the window, ranked by qualified plays.
func (r *CreatorAnalyticsRepository) ListTopCreatorTracks(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
	limit int,
) ([]models.CreatorTrackAnalytics, error) {
	query := `
		SELECT
			m.id,
			m.song_title,
			COUNT(*) FILTER (WHERE ps.qualified) AS qualified_plays,
			COUNT(*) AS session_starts,
			COUNT(DISTINCT ps.user_id) FILTER (WHERE ps.qualified) AS unique_listeners
	` + creatorMusicJoin + `
		  AND ps.started_at >= ` + creatorSinceClause + `
		GROUP BY m.id, m.song_title
		ORDER BY qualified_plays DESC, session_starts DESC, m.id ASC
		LIMIT $3
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		userID,
		window.Since,
		limit,
	)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	tracks := make(
		[]models.CreatorTrackAnalytics,
		0,
	)

	for rows.Next() {
		var track models.CreatorTrackAnalytics

		err := rows.Scan(
			&track.TrackID,
			&track.Title,
			&track.QualifiedPlays,
			&track.SessionStarts,
			&track.UniqueListeners,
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

// ListTopCreatorReleases returns the creator's best-performing
// releases in the window. Tracks without a release are not part
// of any release ranking.
func (r *CreatorAnalyticsRepository) ListTopCreatorReleases(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
	limit int,
) ([]models.CreatorReleaseAnalytics, error) {
	query := `
		SELECT
			r.id,
			r.title,
			r.release_type,
			COUNT(*) FILTER (WHERE ps.qualified) AS qualified_plays,
			COUNT(*) AS session_starts,
			COUNT(DISTINCT ps.user_id) FILTER (WHERE ps.qualified) AS unique_listeners
		FROM playback_sessions ps
		JOIN music m ON m.id = ps.music_id
		JOIN releases r ON r.id = m.release_id
		JOIN artists a ON a.id = m.artist_id
		WHERE a.user_id = $1
		  AND ps.user_id <> $1
		  AND ps.started_at >= COALESCE($2::timestamptz, '-infinity'::timestamptz)
		GROUP BY r.id, r.title, r.release_type
		ORDER BY qualified_plays DESC, session_starts DESC, r.id ASC
		LIMIT $3
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		userID,
		window.Since,
		limit,
	)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	releases := make(
		[]models.CreatorReleaseAnalytics,
		0,
	)

	for rows.Next() {
		var release models.CreatorReleaseAnalytics

		err := rows.Scan(
			&release.ReleaseID,
			&release.Title,
			&release.ReleaseType,
			&release.QualifiedPlays,
			&release.SessionStarts,
			&release.UniqueListeners,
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

// GetCreatorTrackDetail returns the per-track analytics response.
// A track that does not exist or belongs to another creator maps
// to ErrCreatorContentNotFound.
func (r *CreatorAnalyticsRepository) GetCreatorTrackDetail(
	ctx context.Context,
	userID int,
	trackID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorTrackDetail, error) {
	detail := models.CreatorTrackDetail{
		TrackID: trackID,
	}

	// Existence and ownership first; the not-found error for a
	// missing track and someone else's track is identical.
	lookupErr := r.DB.QueryRow(
		ctx,
		`
			SELECT m.song_title, m.release_id
			FROM music m
			JOIN artists a ON a.id = m.artist_id
			WHERE m.id = $2
			  AND a.user_id = $1
		`,
		userID,
		trackID,
	).Scan(
		&detail.Title,
		&detail.ReleaseID,
	)

	if lookupErr != nil {
		if errors.Is(
			lookupErr,
			pgx.ErrNoRows,
		) {
			return models.CreatorTrackDetail{},
				ErrCreatorContentNotFound
		}

		return models.CreatorTrackDetail{}, lookupErr
	}

	query := `
		SELECT
			COUNT(*) FILTER (
				WHERE ps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			) AS session_starts,
			COUNT(*) FILTER (
				WHERE ps.started_at >= $4::timestamptz AND ps.started_at < $5::timestamptz
			) AS prev_session_starts,
			COUNT(*) FILTER (
				WHERE ps.qualified
				  AND ps.qualified_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			) AS qualified_plays,
			COUNT(*) FILTER (
				WHERE ps.qualified
				  AND ps.qualified_at >= $4::timestamptz AND ps.qualified_at < $5::timestamptz
			) AS prev_qualified_plays,
			COUNT(DISTINCT ps.user_id) FILTER (
				WHERE ps.qualified
				  AND ps.qualified_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			) AS unique_listeners,
			COUNT(DISTINCT ps.user_id) FILTER (
				WHERE ps.qualified
				  AND ps.qualified_at >= $4::timestamptz AND ps.qualified_at < $5::timestamptz
			) AS prev_unique_listeners,
			COUNT(*) FILTER (
				WHERE ps.completed
				  AND ps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			) AS completed_sessions,
			COUNT(*) FILTER (
				WHERE ps.completed
				  AND ps.started_at >= $4::timestamptz AND ps.started_at < $5::timestamptz
			) AS prev_completed_sessions,
			COALESCE(SUM(ps.listened_ms) FILTER (
				WHERE ps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			), 0) AS total_listened_ms,
			COALESCE(SUM(ps.listened_ms) FILTER (
				WHERE ps.started_at >= $4::timestamptz AND ps.started_at < $5::timestamptz
			), 0) AS prev_total_listened_ms
	` + creatorMusicJoin + `
		  AND m.id = $2
		  AND ps.started_at >= COALESCE($4::timestamptz, '-infinity'::timestamptz)
	`

	var comparisonTotals models.CreatorMusicTotals

	err := r.DB.QueryRow(
		ctx,
		query,
		userID,
		trackID,
		window.Since,
		window.CompareSince,
		window.CompareUntil,
	).Scan(
		&detail.Totals.SessionStarts,
		&comparisonTotals.SessionStarts,
		&detail.Totals.QualifiedPlays,
		&comparisonTotals.QualifiedPlays,
		&detail.Totals.UniqueListeners,
		&comparisonTotals.UniqueListeners,
		&detail.Totals.CompletedSessions,
		&comparisonTotals.CompletedSessions,
		&detail.Totals.TotalListenedMS,
		&comparisonTotals.TotalListenedMS,
	)

	if err != nil {
		return models.CreatorTrackDetail{}, err
	}

	detail.Comparison = &comparisonTotals

	// Per-day trend for this one track.
	timeseries, err := r.creatorTrackTimeseries(
		ctx,
		userID,
		trackID,
		window,
	)

	if err != nil {
		return models.CreatorTrackDetail{}, err
	}

	detail.Timeseries = timeseries

	return detail, nil
}

// creatorTrackTimeseries returns the daily buckets for one owned
// track.
func (r *CreatorAnalyticsRepository) creatorTrackTimeseries(
	ctx context.Context,
	userID int,
	trackID int,
	window models.CreatorAnalyticsWindow,
) ([]models.CreatorMusicDailyPoint, error) {
	query := `
		SELECT
			date_trunc('day', ps.started_at) AS day,
			COUNT(*) AS session_starts,
			COUNT(*) FILTER (WHERE ps.qualified) AS qualified_plays,
			COUNT(DISTINCT ps.user_id) FILTER (WHERE ps.qualified) AS unique_listeners
	` + creatorMusicJoin + `
		  AND m.id = $2
		  AND ps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
		GROUP BY day
		ORDER BY day ASC
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		userID,
		trackID,
		window.Since,
	)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	points := make(
		[]models.CreatorMusicDailyPoint,
		0,
	)

	for rows.Next() {
		var point models.CreatorMusicDailyPoint

		err := rows.Scan(
			&point.Date,
			&point.SessionStarts,
			&point.QualifiedPlays,
			&point.UniqueListeners,
		)

		if err != nil {
			return nil, err
		}

		points = append(
			points,
			point,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return points, nil
}

// GetCreatorReleaseDetail returns the per-release analytics
// response, including the per-track breakdown inside the
// release. A release that does not exist or belongs to another
// creator maps to ErrCreatorContentNotFound.
func (r *CreatorAnalyticsRepository) GetCreatorReleaseDetail(
	ctx context.Context,
	userID int,
	releaseID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorReleaseDetail, error) {
	detail := models.CreatorReleaseDetail{
		ReleaseID: releaseID,
	}

	lookupErr := r.DB.QueryRow(
		ctx,
		`
			SELECT r.title, r.release_type
			FROM releases r
			JOIN artists a ON a.id = r.artist_id
			WHERE r.id = $2
			  AND a.user_id = $1
		`,
		userID,
		releaseID,
	).Scan(
		&detail.Title,
		&detail.ReleaseType,
	)

	if lookupErr != nil {
		if errors.Is(
			lookupErr,
			pgx.ErrNoRows,
		) {
			return models.CreatorReleaseDetail{},
				ErrCreatorContentNotFound
		}

		return models.CreatorReleaseDetail{}, lookupErr
	}

	query := `
		SELECT
			COUNT(*) FILTER (
				WHERE ps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			) AS session_starts,
			COUNT(*) FILTER (
				WHERE ps.started_at >= $4::timestamptz AND ps.started_at < $5::timestamptz
			) AS prev_session_starts,
			COUNT(*) FILTER (
				WHERE ps.qualified
				  AND ps.qualified_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			) AS qualified_plays,
			COUNT(*) FILTER (
				WHERE ps.qualified
				  AND ps.qualified_at >= $4::timestamptz AND ps.qualified_at < $5::timestamptz
			) AS prev_qualified_plays,
			COUNT(DISTINCT ps.user_id) FILTER (
				WHERE ps.qualified
				  AND ps.qualified_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			) AS unique_listeners,
			COUNT(DISTINCT ps.user_id) FILTER (
				WHERE ps.qualified
				  AND ps.qualified_at >= $4::timestamptz AND ps.qualified_at < $5::timestamptz
			) AS prev_unique_listeners,
			COUNT(*) FILTER (
				WHERE ps.completed
				  AND ps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			) AS completed_sessions,
			COUNT(*) FILTER (
				WHERE ps.completed
				  AND ps.started_at >= $4::timestamptz AND ps.started_at < $5::timestamptz
			) AS prev_completed_sessions,
			COALESCE(SUM(ps.listened_ms) FILTER (
				WHERE ps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			), 0) AS total_listened_ms,
			COALESCE(SUM(ps.listened_ms) FILTER (
				WHERE ps.started_at >= $4::timestamptz AND ps.started_at < $5::timestamptz
			), 0) AS prev_total_listened_ms
	FROM playback_sessions ps
	JOIN music m ON m.id = ps.music_id
	JOIN artists a ON a.id = m.artist_id
	WHERE a.user_id = $1
	  AND ps.user_id <> $1
	  AND m.release_id = $2
	  AND ps.started_at >= COALESCE($4::timestamptz, '-infinity'::timestamptz)
	`

	var comparisonTotals models.CreatorMusicTotals

	err := r.DB.QueryRow(
		ctx,
		query,
		userID,
		releaseID,
		window.Since,
		window.CompareSince,
		window.CompareUntil,
	).Scan(
		&detail.Totals.SessionStarts,
		&comparisonTotals.SessionStarts,
		&detail.Totals.QualifiedPlays,
		&comparisonTotals.QualifiedPlays,
		&detail.Totals.UniqueListeners,
		&comparisonTotals.UniqueListeners,
		&detail.Totals.CompletedSessions,
		&comparisonTotals.CompletedSessions,
		&detail.Totals.TotalListenedMS,
		&comparisonTotals.TotalListenedMS,
	)

	if err != nil {
		return models.CreatorReleaseDetail{}, err
	}

	detail.Comparison = &comparisonTotals

	timeseries, err := r.creatorReleaseTimeseries(
		ctx,
		userID,
		releaseID,
		window,
	)

	if err != nil {
		return models.CreatorReleaseDetail{}, err
	}

	detail.Timeseries = timeseries

	tracks, err := r.listCreatorReleaseTracks(
		ctx,
		userID,
		releaseID,
		window,
	)

	if err != nil {
		return models.CreatorReleaseDetail{}, err
	}

	detail.Tracks = tracks

	return detail, nil
}

// creatorReleaseTimeseries returns the daily buckets for one
// owned release.
func (r *CreatorAnalyticsRepository) creatorReleaseTimeseries(
	ctx context.Context,
	userID int,
	releaseID int,
	window models.CreatorAnalyticsWindow,
) ([]models.CreatorMusicDailyPoint, error) {
	query := `
		SELECT
			date_trunc('day', ps.started_at) AS day,
			COUNT(*) AS session_starts,
			COUNT(*) FILTER (WHERE ps.qualified) AS qualified_plays,
			COUNT(DISTINCT ps.user_id) FILTER (WHERE ps.qualified) AS unique_listeners
	` + creatorMusicJoin + `
		  AND m.release_id = $2
		  AND ps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
		GROUP BY day
		ORDER BY day ASC
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		userID,
		releaseID,
		window.Since,
	)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	points := make(
		[]models.CreatorMusicDailyPoint,
		0,
	)

	for rows.Next() {
		var point models.CreatorMusicDailyPoint

		err := rows.Scan(
			&point.Date,
			&point.SessionStarts,
			&point.QualifiedPlays,
			&point.UniqueListeners,
		)

		if err != nil {
			return nil, err
		}

		points = append(
			points,
			point,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return points, nil
}

// listCreatorReleaseTracks ranks the tracks inside one owned
// release.
func (r *CreatorAnalyticsRepository) listCreatorReleaseTracks(
	ctx context.Context,
	userID int,
	releaseID int,
	window models.CreatorAnalyticsWindow,
) ([]models.CreatorTrackAnalytics, error) {
	query := `
		SELECT
			m.id,
			m.song_title,
			COUNT(*) FILTER (WHERE ps.qualified) AS qualified_plays,
			COUNT(*) AS session_starts,
			COUNT(DISTINCT ps.user_id) FILTER (WHERE ps.qualified) AS unique_listeners
	` + creatorMusicJoin + `
		  AND m.release_id = $2
		  AND ps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
		GROUP BY m.id, m.song_title
		ORDER BY qualified_plays DESC, session_starts DESC, m.id ASC
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		userID,
		releaseID,
		window.Since,
	)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	tracks := make(
		[]models.CreatorTrackAnalytics,
		0,
	)

	for rows.Next() {
		var track models.CreatorTrackAnalytics

		err := rows.Scan(
			&track.TrackID,
			&track.Title,
			&track.QualifiedPlays,
			&track.SessionStarts,
			&track.UniqueListeners,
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

// GetCreatorPodcastSummary returns the podcast totals for the
// selected window and the comparison window in one aggregate
// query.
func (r *CreatorAnalyticsRepository) GetCreatorPodcastSummary(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorPodcastSummary, error) {
	query := `
		SELECT
			COUNT(*) FILTER (
				WHERE pps.started_at >= ` + creatorSinceClause + `
			) AS session_starts,
			COUNT(*) FILTER (
				WHERE pps.started_at >= $3::timestamptz AND pps.started_at < $4::timestamptz
			) AS prev_session_starts,
			COUNT(*) FILTER (
				WHERE pps.qualified
				  AND pps.qualified_at >= ` + creatorSinceClause + `
			) AS qualified_plays,
			COUNT(*) FILTER (
				WHERE pps.qualified
				  AND pps.qualified_at >= $3::timestamptz AND pps.qualified_at < $4::timestamptz
			) AS prev_qualified_plays,
			COUNT(DISTINCT pps.user_id) FILTER (
				WHERE pps.qualified
				  AND pps.qualified_at >= ` + creatorSinceClause + `
			) AS unique_listeners,
			COUNT(DISTINCT pps.user_id) FILTER (
				WHERE pps.qualified
				  AND pps.qualified_at >= $3::timestamptz AND pps.qualified_at < $4::timestamptz
			) AS prev_unique_listeners,
			COUNT(*) FILTER (
				WHERE pps.completed
				  AND pps.started_at >= ` + creatorSinceClause + `
			) AS completed_sessions,
			COUNT(*) FILTER (
				WHERE pps.completed
				  AND pps.started_at >= $3::timestamptz AND pps.started_at < $4::timestamptz
			) AS prev_completed_sessions,
			COALESCE(SUM(pps.listened_ms) FILTER (
				WHERE pps.started_at >= ` + creatorSinceClause + `
			), 0) AS total_listened_ms,
			COALESCE(SUM(pps.listened_ms) FILTER (
				WHERE pps.started_at >= $3::timestamptz AND pps.started_at < $4::timestamptz
			), 0) AS prev_total_listened_ms
	` + creatorPodcastJoin + `
		  AND pps.started_at >= ` + creatorPruneClause + `
	`

	var summary models.CreatorPodcastSummary

	err := r.DB.QueryRow(
		ctx,
		query,
		creatorWindowArgs(
			userID,
			window,
		)...,
	).Scan(
		&summary.Current.SessionStarts,
		&summary.Previous.SessionStarts,
		&summary.Current.QualifiedPlays,
		&summary.Previous.QualifiedPlays,
		&summary.Current.UniqueListeners,
		&summary.Previous.UniqueListeners,
		&summary.Current.CompletedSessions,
		&summary.Previous.CompletedSessions,
		&summary.Current.TotalListenedMS,
		&summary.Previous.TotalListenedMS,
	)

	if err != nil {
		return models.CreatorPodcastSummary{}, err
	}

	return summary, nil
}

// GetCreatorPodcastTimeseries returns per-day podcast
// aggregates, bucketed by the session's started_at day.
func (r *CreatorAnalyticsRepository) GetCreatorPodcastTimeseries(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) ([]models.CreatorPodcastDailyPoint, error) {
	query := `
		SELECT
			date_trunc('day', pps.started_at) AS day,
			COUNT(*) AS session_starts,
			COUNT(*) FILTER (WHERE pps.qualified) AS qualified_plays,
			COUNT(DISTINCT pps.user_id) FILTER (WHERE pps.qualified) AS unique_listeners,
			COALESCE(SUM(pps.listened_ms), 0) AS total_listened_ms
	` + creatorPodcastJoin + `
		  AND pps.started_at >= ` + creatorSinceClause + `
		GROUP BY day
		ORDER BY day ASC
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		userID,
		window.Since,
	)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	points := make(
		[]models.CreatorPodcastDailyPoint,
		0,
	)

	for rows.Next() {
		var point models.CreatorPodcastDailyPoint

		err := rows.Scan(
			&point.Date,
			&point.SessionStarts,
			&point.QualifiedPlays,
			&point.UniqueListeners,
			&point.TotalListenedMS,
		)

		if err != nil {
			return nil, err
		}

		points = append(
			points,
			point,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return points, nil
}

// ListTopCreatorEpisodes returns the creator's best-performing
// episodes in the window, ranked by qualified plays.
func (r *CreatorAnalyticsRepository) ListTopCreatorEpisodes(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
	limit int,
) ([]models.CreatorEpisodeAnalytics, error) {
	query := `
		SELECT
			pe.id,
			p.title AS podcast_title,
			pe.title AS episode_title,
			COUNT(*) FILTER (WHERE pps.qualified) AS qualified_plays,
			COUNT(DISTINCT pps.user_id) FILTER (WHERE pps.qualified) AS unique_listeners,
			COALESCE(SUM(pps.listened_ms) FILTER (WHERE pps.qualified), 0) AS total_listened_ms
	` + creatorPodcastJoin + `
		  AND pps.started_at >= ` + creatorSinceClause + `
		GROUP BY pe.id, p.title, pe.title
		ORDER BY qualified_plays DESC, unique_listeners DESC, pe.id ASC
		LIMIT $3
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		userID,
		window.Since,
		limit,
	)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	episodes := make(
		[]models.CreatorEpisodeAnalytics,
		0,
	)

	for rows.Next() {
		var episode models.CreatorEpisodeAnalytics

		err := rows.Scan(
			&episode.EpisodeID,
			&episode.PodcastTitle,
			&episode.Title,
			&episode.QualifiedPlays,
			&episode.UniqueListeners,
			&episode.TotalListenedMS,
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

// GetCreatorEpisodeDetail returns the per-episode analytics
// response. An episode that does not exist or belongs to another
// creator maps to ErrCreatorContentNotFound.
func (r *CreatorAnalyticsRepository) GetCreatorEpisodeDetail(
	ctx context.Context,
	userID int,
	episodeID int64,
	window models.CreatorAnalyticsWindow,
) (models.CreatorEpisodeDetail, error) {
	detail := models.CreatorEpisodeDetail{
		EpisodeID: episodeID,
	}

	lookupErr := r.DB.QueryRow(
		ctx,
		`
			SELECT pe.id, pe.title, pe.podcast_id, p.title
			FROM podcast_episodes pe
			JOIN podcasts p ON p.id = pe.podcast_id
			WHERE pe.id = $2
			  AND p.owner_user_id = $1
		`,
		userID,
		episodeID,
	).Scan(
		&detail.EpisodeID,
		&detail.Title,
		&detail.PodcastID,
		&detail.PodcastTitle,
	)

	if lookupErr != nil {
		if errors.Is(
			lookupErr,
			pgx.ErrNoRows,
		) {
			return models.CreatorEpisodeDetail{},
				ErrCreatorContentNotFound
		}

		return models.CreatorEpisodeDetail{}, lookupErr
	}

	query := `
		SELECT
			COUNT(*) FILTER (
				WHERE pps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			) AS session_starts,
			COUNT(*) FILTER (
				WHERE pps.started_at >= $4::timestamptz AND pps.started_at < $5::timestamptz
			) AS prev_session_starts,
			COUNT(*) FILTER (
				WHERE pps.qualified
				  AND pps.qualified_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			) AS qualified_plays,
			COUNT(*) FILTER (
				WHERE pps.qualified
				  AND pps.qualified_at >= $4::timestamptz AND pps.qualified_at < $5::timestamptz
			) AS prev_qualified_plays,
			COUNT(DISTINCT pps.user_id) FILTER (
				WHERE pps.qualified
				  AND pps.qualified_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			) AS unique_listeners,
			COUNT(DISTINCT pps.user_id) FILTER (
				WHERE pps.qualified
				  AND pps.qualified_at >= $4::timestamptz AND pps.qualified_at < $5::timestamptz
			) AS prev_unique_listeners,
			COUNT(*) FILTER (
				WHERE pps.completed
				  AND pps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			) AS completed_sessions,
			COUNT(*) FILTER (
				WHERE pps.completed
				  AND pps.started_at >= $4::timestamptz AND pps.started_at < $5::timestamptz
			) AS prev_completed_sessions,
			COALESCE(SUM(pps.listened_ms) FILTER (
				WHERE pps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
			), 0) AS total_listened_ms,
			COALESCE(SUM(pps.listened_ms) FILTER (
				WHERE pps.started_at >= $4::timestamptz AND pps.started_at < $5::timestamptz
			), 0) AS prev_total_listened_ms
	` + creatorPodcastJoin + `
		  AND pe.id = $2
		  AND pps.started_at >= COALESCE($4::timestamptz, '-infinity'::timestamptz)
	`

	var comparisonTotals models.CreatorPodcastTotals

	err := r.DB.QueryRow(
		ctx,
		query,
		userID,
		episodeID,
		window.Since,
		window.CompareSince,
		window.CompareUntil,
	).Scan(
		&detail.Totals.SessionStarts,
		&comparisonTotals.SessionStarts,
		&detail.Totals.QualifiedPlays,
		&comparisonTotals.QualifiedPlays,
		&detail.Totals.UniqueListeners,
		&comparisonTotals.UniqueListeners,
		&detail.Totals.CompletedSessions,
		&comparisonTotals.CompletedSessions,
		&detail.Totals.TotalListenedMS,
		&comparisonTotals.TotalListenedMS,
	)

	if err != nil {
		return models.CreatorEpisodeDetail{}, err
	}

	detail.Comparison = &comparisonTotals

	timeseries, err := r.creatorEpisodeTimeseries(
		ctx,
		userID,
		episodeID,
		window,
	)

	if err != nil {
		return models.CreatorEpisodeDetail{}, err
	}

	detail.Timeseries = timeseries

	return detail, nil
}

// creatorEpisodeTimeseries returns the daily buckets for one
// owned episode.
func (r *CreatorAnalyticsRepository) creatorEpisodeTimeseries(
	ctx context.Context,
	userID int,
	episodeID int64,
	window models.CreatorAnalyticsWindow,
) ([]models.CreatorPodcastDailyPoint, error) {
	query := `
		SELECT
			date_trunc('day', pps.started_at) AS day,
			COUNT(*) AS session_starts,
			COUNT(*) FILTER (WHERE pps.qualified) AS qualified_plays,
			COUNT(DISTINCT pps.user_id) FILTER (WHERE pps.qualified) AS unique_listeners,
			COALESCE(SUM(pps.listened_ms), 0) AS total_listened_ms
	` + creatorPodcastJoin + `
		  AND pe.id = $2
		  AND pps.started_at >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
		GROUP BY day
		ORDER BY day ASC
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		userID,
		episodeID,
		window.Since,
	)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	points := make(
		[]models.CreatorPodcastDailyPoint,
		0,
	)

	for rows.Next() {
		var point models.CreatorPodcastDailyPoint

		err := rows.Scan(
			&point.Date,
			&point.SessionStarts,
			&point.QualifiedPlays,
			&point.UniqueListeners,
			&point.TotalListenedMS,
		)

		if err != nil {
			return nil, err
		}

		points = append(
			points,
			point,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return points, nil
}

// GetCreatorLiveSummary aggregates the creator's live sessions
// in the window. A session belongs to a window through
// COALESCE(started_at, scheduled_start_at); cancelled sessions
// never happened and are excluded. LiveNow and
// ScheduledUpcoming are current counts, not windowed.
//
// Listener metrics are intentionally absent: nothing persists
// live listeners yet, and they will not be invented here.
func (r *CreatorAnalyticsRepository) GetCreatorLiveSummary(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorLiveSummary, error) {
	// A live session "happened" at its start if it started, or
	// at its scheduled time if it never did.
	const happenedAt = "COALESCE(pls.started_at, pls.scheduled_start_at)"

	query := `
		SELECT
			COUNT(*) FILTER (
				WHERE ` + happenedAt + ` >= COALESCE($2::timestamptz, '-infinity'::timestamptz)
			) AS sessions,
			COUNT(*) FILTER (
				WHERE ` + happenedAt + ` >= $3::timestamptz AND ` + happenedAt + ` < $4::timestamptz
			) AS prev_sessions,
			COUNT(*) FILTER (
				WHERE pls.status = 'ENDED'
				  AND ` + happenedAt + ` >= COALESCE($2::timestamptz, '-infinity'::timestamptz)
			) AS ended_sessions,
			COUNT(*) FILTER (
				WHERE pls.status = 'ENDED'
				  AND ` + happenedAt + ` >= $3::timestamptz AND ` + happenedAt + ` < $4::timestamptz
			) AS prev_ended_sessions,
			COALESCE(SUM((EXTRACT(EPOCH FROM (pls.ended_at - pls.started_at)) * 1000)::BIGINT) FILTER (
				WHERE pls.status = 'ENDED'
				  AND ` + happenedAt + ` >= COALESCE($2::timestamptz, '-infinity'::timestamptz)
			), 0) AS total_broadcast_ms,
			COALESCE(SUM((EXTRACT(EPOCH FROM (pls.ended_at - pls.started_at)) * 1000)::BIGINT) FILTER (
				WHERE pls.status = 'ENDED'
				  AND ` + happenedAt + ` >= $3::timestamptz AND ` + happenedAt + ` < $4::timestamptz
			), 0) AS prev_total_broadcast_ms,
			(SELECT COUNT(*)
			   FROM podcast_live_sessions live
			  WHERE live.host_user_id = $1
			    AND live.status = 'LIVE') AS live_now,
			(SELECT COUNT(*)
			   FROM podcast_live_sessions upcoming
			  WHERE upcoming.host_user_id = $1
			    AND upcoming.status = 'SCHEDULED') AS scheduled_upcoming
		FROM podcast_live_sessions pls
		WHERE pls.host_user_id = $1
		  AND pls.status <> 'CANCELLED'
		  AND ` + happenedAt + ` >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
	`

	var summary models.CreatorLiveSummary

	err := r.DB.QueryRow(
		ctx,
		query,
		creatorWindowArgs(
			userID,
			window,
		)...,
	).Scan(
		&summary.Current.Sessions,
		&summary.Previous.Sessions,
		&summary.Current.EndedSessions,
		&summary.Previous.EndedSessions,
		&summary.Current.TotalBroadcastMS,
		&summary.Previous.TotalBroadcastMS,
		&summary.LiveNow,
		&summary.ScheduledUpcoming,
	)

	if err != nil {
		return models.CreatorLiveSummary{}, err
	}

	return summary, nil
}

// GetCreatorLiveListenerSummary aggregates the creator's live
// listener entries for the selected and comparison windows in
// one query.
//
// These are token-authorized entries from podcast_live_listeners
// — NOT verified provider participant joins. Unique
// authenticated listeners deduplicate by user_id (NULLs are
// ignored by COUNT(DISTINCT)); unique anonymous identities count
// distinct ephemeral token identities and are estimates.
//
// The host's own user_id is excluded in SQL as defense in depth
// on top of the write path never recording host entries. The
// listener row joins exactly one session row, so no row
// multiplication can distort the counts.
func (r *CreatorAnalyticsRepository) GetCreatorLiveListenerSummary(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorLiveSummary, error) {
	// Entry timestamps are the window key: an entry belongs to
	// the moment its token was issued.
	const entryAt = "pl.recorded_at"

	query := `
		SELECT
			COUNT(*) FILTER (
				WHERE ` + entryAt + ` >= COALESCE($2::timestamptz, '-infinity'::timestamptz)
			) AS listener_entries,
			COUNT(*) FILTER (
				WHERE ` + entryAt + ` >= $3::timestamptz AND ` + entryAt + ` < $4::timestamptz
			) AS prev_listener_entries,
			COUNT(DISTINCT pl.user_id) FILTER (
				WHERE ` + entryAt + ` >= COALESCE($2::timestamptz, '-infinity'::timestamptz)
			) AS unique_authenticated_listeners,
			COUNT(DISTINCT pl.user_id) FILTER (
				WHERE ` + entryAt + ` >= $3::timestamptz AND ` + entryAt + ` < $4::timestamptz
			) AS prev_unique_authenticated_listeners,
			COUNT(DISTINCT pl.anonymous_identity) FILTER (
				WHERE ` + entryAt + ` >= COALESCE($2::timestamptz, '-infinity'::timestamptz)
			) AS unique_anonymous_listeners,
			COUNT(DISTINCT pl.anonymous_identity) FILTER (
				WHERE ` + entryAt + ` >= $3::timestamptz AND ` + entryAt + ` < $4::timestamptz
			) AS prev_unique_anonymous_listeners
		FROM podcast_live_listeners pl
		JOIN podcast_live_sessions pls ON pls.id = pl.live_session_id
		WHERE pls.host_user_id = $1
		  AND (pl.user_id IS NULL OR pl.user_id <> pls.host_user_id)
		  AND ` + entryAt + ` >= COALESCE($3::timestamptz, '-infinity'::timestamptz)
	`

	var summary models.CreatorLiveSummary

	err := r.DB.QueryRow(
		ctx,
		query,
		creatorWindowArgs(
			userID,
			window,
		)...,
	).Scan(
		&summary.Current.ListenerEntries,
		&summary.Previous.ListenerEntries,
		&summary.Current.UniqueAuthenticatedListeners,
		&summary.Previous.UniqueAuthenticatedListeners,
		&summary.Current.UniqueAnonymousListeners,
		&summary.Previous.UniqueAnonymousListeners,
	)

	if err != nil {
		return models.CreatorLiveSummary{}, err
	}

	return summary, nil
}

// GetCreatorLiveTimeseries returns daily live activity for the
// selected analytics window.
//
// Broadcast activity is grouped by the time the session happened:
// started_at when present, otherwise scheduled_start_at.
//
// Listener activity is grouped independently by recorded_at.
// Aggregating sessions and listeners separately before joining the
// daily results prevents listener rows from multiplying session
// counts.
//
// Listener values are token-authorized entries, not confirmed
// provider participant joins.
func (r *CreatorAnalyticsRepository) GetCreatorLiveTimeseries(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) ([]models.CreatorLiveDailyPoint, error) {
	query := `
		WITH session_daily AS (
			SELECT
				date_trunc(
					'day',
					COALESCE(
						pls.started_at,
						pls.scheduled_start_at
					)
				) AS day,
				COUNT(*) AS sessions,
				COUNT(*) FILTER (
					WHERE pls.status = 'ENDED'
				) AS ended_sessions
			FROM podcast_live_sessions pls
			WHERE pls.host_user_id = $1
			  AND pls.status <> 'CANCELLED'
			  AND COALESCE(
					pls.started_at,
					pls.scheduled_start_at
				  ) >= COALESCE(
					$2::timestamptz,
					'-infinity'::timestamptz
				  )
			GROUP BY day
		),
		listener_daily AS (
			SELECT
				date_trunc(
					'day',
					pl.recorded_at
				) AS day,
				COUNT(*) AS listener_entries,
				COUNT(DISTINCT pl.user_id)
					+ COUNT(
						DISTINCT pl.anonymous_identity
					  ) AS estimated_unique_listeners
			FROM podcast_live_listeners pl
			JOIN podcast_live_sessions pls
			  ON pls.id = pl.live_session_id
			WHERE pls.host_user_id = $1
			  AND (
					pl.user_id IS NULL
					OR pl.user_id <> pls.host_user_id
				  )
			  AND pl.recorded_at >= COALESCE(
					$2::timestamptz,
					'-infinity'::timestamptz
				  )
			GROUP BY day
		),
		days AS (
			SELECT day
			FROM session_daily

			UNION

			SELECT day
			FROM listener_daily
		)
		SELECT
			d.day,
			COALESCE(
				s.sessions,
				0
			) AS sessions,
			COALESCE(
				s.ended_sessions,
				0
			) AS ended_sessions,
			COALESCE(
				l.listener_entries,
				0
			) AS listener_entries,
			COALESCE(
				l.estimated_unique_listeners,
				0
			) AS estimated_unique_listeners
		FROM days d
		LEFT JOIN session_daily s
		  ON s.day = d.day
		LEFT JOIN listener_daily l
		  ON l.day = d.day
		ORDER BY d.day ASC
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		userID,
		window.Since,
	)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	points := make(
		[]models.CreatorLiveDailyPoint,
		0,
	)

	for rows.Next() {
		var point models.CreatorLiveDailyPoint

		err := rows.Scan(
			&point.Date,
			&point.Sessions,
			&point.EndedSessions,
			&point.ListenerEntries,
			&point.EstimatedUniqueListeners,
		)

		if err != nil {
			return nil, err
		}

		points = append(
			points,
			point,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return points, nil
}

// ListRecentCreatorLiveSessions returns the creator's most
// recent non-cancelled live sessions with their episode and
// podcast titles. Provider room identifiers stay server-side.
//
// Per-session listener metrics are all-time for that one
// broadcast (not windowed) and are computed with correlated
// scalar subqueries inside the same query, so a LIMIT of 10
// costs no extra round trips. The host's own user_id is
// excluded, and only aggregate counts are returned — never
// listener identities.
func (r *CreatorAnalyticsRepository) ListRecentCreatorLiveSessions(
	ctx context.Context,
	userID int,
	limit int,
) ([]models.CreatorLiveSessionSummary, error) {
	// Shared shape of the per-session listener subqueries: the
	// session's own host never counts as a listener.
	const listenerRows = `
		FROM podcast_live_listeners pl
		WHERE pl.live_session_id = pls.id
		  AND (pl.user_id IS NULL OR pl.user_id <> pls.host_user_id)`

	query := `
		SELECT
			pls.id,
			pls.episode_id,
			p.title AS podcast_title,
			pe.title AS episode_title,
			pls.status,
			pls.scheduled_start_at,
			pls.started_at,
			pls.ended_at,
			CASE
				WHEN pls.status = 'ENDED'
					AND pls.started_at IS NOT NULL
					AND pls.ended_at IS NOT NULL
				THEN (EXTRACT(EPOCH FROM (pls.ended_at - pls.started_at)) * 1000)::BIGINT
				ELSE 0
			END AS broadcast_ms,
			(SELECT COUNT(*)` + listenerRows + `) AS listener_entries,
			(SELECT COUNT(DISTINCT pl.user_id)` + listenerRows + `) AS unique_authenticated_listeners,
			(SELECT COUNT(DISTINCT pl.anonymous_identity)` + listenerRows + `) AS unique_anonymous_listeners,
			(SELECT COUNT(DISTINCT pl.user_id) + COUNT(DISTINCT pl.anonymous_identity)` + listenerRows + `) AS estimated_unique_listeners
		FROM podcast_live_sessions pls
		JOIN podcast_episodes pe ON pe.id = pls.episode_id
		JOIN podcasts p ON p.id = pe.podcast_id
		WHERE pls.host_user_id = $1
		  AND pls.status <> 'CANCELLED'
		ORDER BY COALESCE(pls.started_at, pls.scheduled_start_at) DESC, pls.id DESC
		LIMIT $2
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		userID,
		limit,
	)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	sessions := make(
		[]models.CreatorLiveSessionSummary,
		0,
	)

	for rows.Next() {
		var session models.CreatorLiveSessionSummary

		err := rows.Scan(
			&session.ID,
			&session.EpisodeID,
			&session.PodcastTitle,
			&session.EpisodeTitle,
			&session.Status,
			&session.ScheduledStartAt,
			&session.StartedAt,
			&session.EndedAt,
			&session.BroadcastMS,
			&session.ListenerEntries,
			&session.UniqueAuthenticatedListeners,
			&session.UniqueAnonymousListeners,
			&session.EstimatedUniqueListeners,
		)

		if err != nil {
			return nil, err
		}

		sessions = append(
			sessions,
			session,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return sessions, nil
}

// GetCreatorFollowerSummary returns the creator's current
// follower total plus new followers in the selected and
// comparison windows.
//
// Unfollows hard-delete the row, so historical NET growth is
// not derivable — only new-follow counts are reported.
func (r *CreatorAnalyticsRepository) GetCreatorFollowerSummary(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorFollowerSummary, error) {
	query := `
		SELECT
			COUNT(*) AS total_followers,
			COUNT(*) FILTER (
				WHERE f.created_at >= COALESCE($2::timestamptz, '-infinity'::timestamptz)
			) AS new_followers,
			COUNT(*) FILTER (
				WHERE f.created_at >= $3::timestamptz AND f.created_at < $4::timestamptz
			) AS prev_new_followers
		FROM artist_follows f
		JOIN artists a ON a.id = f.artist_id
		WHERE a.user_id = $1
	`

	var summary models.CreatorFollowerSummary

	err := r.DB.QueryRow(
		ctx,
		query,
		creatorWindowArgs(
			userID,
			window,
		)...,
	).Scan(
		&summary.TotalFollowers,
		&summary.NewFollowers,
		&summary.PreviousNewFollowers,
	)

	if err != nil {
		return models.CreatorFollowerSummary{}, err
	}

	return summary, nil
}

// GetCreatorFollowerTimeseries returns new followers per day in
// the selected window.
func (r *CreatorAnalyticsRepository) GetCreatorFollowerTimeseries(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) ([]models.CreatorFollowerDailyPoint, error) {
	query := `
		SELECT
			date_trunc('day', f.created_at) AS day,
			COUNT(*) AS new_followers
		FROM artist_follows f
		JOIN artists a ON a.id = f.artist_id
		WHERE a.user_id = $1
		  AND f.created_at >= COALESCE($2::timestamptz, '-infinity'::timestamptz)
		GROUP BY day
		ORDER BY day ASC
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		userID,
		window.Since,
	)

	if err != nil {
		return nil, err
	}

	defer rows.Close()

	points := make(
		[]models.CreatorFollowerDailyPoint,
		0,
	)

	for rows.Next() {
		var point models.CreatorFollowerDailyPoint

		err := rows.Scan(
			&point.Date,
			&point.NewFollowers,
		)

		if err != nil {
			return nil, err
		}

		points = append(
			points,
			point,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return points, nil
}

// GetCreatorAudienceSegments computes the authenticated
// listener segments for the window: unique listeners per
// surface, the overlap between them, and returning listeners
// (2+ plays in the window). Only aggregate counts are returned —
// never listener identities.
func (r *CreatorAnalyticsRepository) GetCreatorAudienceSegments(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorAudienceSegments, error) {
	const since = "COALESCE($2::timestamptz, '-infinity'::timestamptz)"

	query := `
		SELECT
			(SELECT COUNT(DISTINCT ps.user_id)
			   FROM playback_sessions ps
			   JOIN music m ON m.id = ps.music_id
			   JOIN artists a ON a.id = m.artist_id
			  WHERE a.user_id = $1
			    AND ps.user_id <> $1
			    AND ps.qualified
			    AND ps.qualified_at >= ` + since + `
			) AS music_unique_listeners,
			(SELECT COUNT(DISTINCT pps.user_id)
			   FROM podcast_playback_sessions pps
			   JOIN podcast_episodes pe ON pe.id = pps.episode_id
			   JOIN podcasts p ON p.id = pe.podcast_id
			  WHERE p.owner_user_id = $1
			    AND pps.user_id <> $1
			    AND pps.qualified
			    AND pps.qualified_at >= ` + since + `
			) AS podcast_unique_listeners,
			(SELECT COUNT(*)
			   FROM (
			       SELECT ps.user_id
			         FROM playback_sessions ps
			         JOIN music m ON m.id = ps.music_id
			         JOIN artists a ON a.id = m.artist_id
			        WHERE a.user_id = $1
			          AND ps.user_id <> $1
			          AND ps.qualified
			          AND ps.qualified_at >= ` + since + `
			       INTERSECT
			       SELECT pps.user_id
			         FROM podcast_playback_sessions pps
			         JOIN podcast_episodes pe ON pe.id = pps.episode_id
			         JOIN podcasts p ON p.id = pe.podcast_id
			        WHERE p.owner_user_id = $1
			          AND pps.user_id <> $1
			          AND pps.qualified
			          AND pps.qualified_at >= ` + since + `
			   ) shared
			) AS shared_listeners,
			(SELECT COUNT(*)
			   FROM (
			       SELECT ps.user_id
			         FROM playback_sessions ps
			         JOIN music m ON m.id = ps.music_id
			         JOIN artists a ON a.id = m.artist_id
			        WHERE a.user_id = $1
			          AND ps.user_id <> $1
			          AND ps.qualified
			          AND ps.qualified_at >= ` + since + `
			        GROUP BY ps.user_id
			       HAVING COUNT(*) >= 2
			   ) music_returning
			) AS returning_music_listeners,
			(SELECT COUNT(*)
			   FROM (
			       SELECT pps.user_id
			         FROM podcast_playback_sessions pps
			         JOIN podcast_episodes pe ON pe.id = pps.episode_id
			         JOIN podcasts p ON p.id = pe.podcast_id
			        WHERE p.owner_user_id = $1
			          AND pps.user_id <> $1
			          AND pps.qualified
			          AND pps.qualified_at >= ` + since + `
			        GROUP BY pps.user_id
			       HAVING COUNT(*) >= 2
			   ) podcast_returning
			) AS returning_podcast_listeners
	`

	var segments models.CreatorAudienceSegments

	err := r.DB.QueryRow(
		ctx,
		query,
		userID,
		window.Since,
	).Scan(
		&segments.MusicUniqueListeners,
		&segments.PodcastUniqueListeners,
		&segments.SharedListeners,
		&segments.ReturningMusicListeners,
		&segments.ReturningPodcastListeners,
	)

	if err != nil {
		return models.CreatorAudienceSegments{}, err
	}

	return segments, nil
}
