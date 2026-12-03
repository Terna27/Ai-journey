package repository

import (
	"context"
	"fmt"
	"time"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ChartsRepository aggregates Salem-X Top Songs and Top Artists charts
// from server-qualified music playback sessions.
type ChartsRepository struct {
	DB *pgxpool.Pool
}

// NewChartsRepository returns a new ChartsRepository backed by db.
func NewChartsRepository(db *pgxpool.Pool) *ChartsRepository {
	return &ChartsRepository{DB: db}
}

// visibleChartTrackClause keeps song and artist charts aligned with catalog
// visibility, moderation, and release-date rules as of the chart snapshot time.
func visibleChartTrackClause(alias, asOfParam string) string {
	return fmt.Sprintf(`NOT %[1]s.is_moderated
		AND NULLIF(BTRIM(%[1]s.audio_url), '') IS NOT NULL
		AND (
			%[1]s.release_id IS NULL
			OR EXISTS (
				SELECT 1
				FROM releases r
				WHERE r.id = %[1]s.release_id
					AND r.is_published = TRUE
					AND NOT r.is_moderated
					AND (r.release_date IS NULL OR r.release_date <= %[2]s)
			)
		)
		AND (
			%[1]s.artist_id IS NULL
			OR EXISTS (
				SELECT 1
				FROM artists av
				WHERE av.id = %[1]s.artist_id
					AND NOT av.is_moderated
			)
		)`, alias, asOfParam)
}

func normalizeChartsLimit(limit int) int {
	if limit <= 0 {
		return models.DefaultChartsLimit
	}
	if limit > models.MaxChartsLimit {
		return models.MaxChartsLimit
	}
	return limit
}

// GetCharts computes Top Songs and Top Artists over a single consistent
// rolling 7-day snapshot ending at asOf (or DB NOW() when asOf is zero).
func (r *ChartsRepository) GetCharts(
	ctx context.Context,
	asOf time.Time,
	limit int,
) (models.ChartsResult, error) {
	resolvedLimit := normalizeChartsLimit(limit)

	tx, err := r.DB.BeginTx(ctx, pgx.TxOptions{
		IsoLevel:   pgx.RepeatableRead,
		AccessMode: pgx.ReadOnly,
	})
	if err != nil {
		return models.ChartsResult{}, err
	}
	defer tx.Rollback(ctx)

	if asOf.IsZero() {
		if err := tx.QueryRow(ctx, `SELECT NOW()`).Scan(&asOf); err != nil {
			return models.ChartsResult{}, err
		}
	}

	windowEnd := asOf.UTC()
	windowStart := windowEnd.Add(-time.Duration(models.ChartsWindowDays) * 24 * time.Hour)

	topSongs, err := queryTopChartSongs(ctx, tx, windowStart, windowEnd, resolvedLimit)
	if err != nil {
		return models.ChartsResult{}, err
	}

	topArtists, err := queryTopChartArtists(ctx, tx, windowStart, windowEnd, resolvedLimit)
	if err != nil {
		return models.ChartsResult{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.ChartsResult{}, err
	}

	return models.ChartsResult{
		AsOf:        windowEnd,
		WindowStart: windowStart,
		WindowEnd:   windowEnd,
		WindowDays:  models.ChartsWindowDays,
		ScopeLabel:  models.ChartsScopeLabel,
		TopSongs:    topSongs,
		TopArtists:  topArtists,
	}, nil
}

func queryTopChartSongs(
	ctx context.Context,
	tx pgx.Tx,
	windowStart time.Time,
	windowEnd time.Time,
	limit int,
) ([]models.ChartSongEntry, error) {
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
			COUNT(ps.id)::BIGINT AS stream_count,
			COALESCE(SUM(GREATEST(ps.listened_ms, 0)), 0)::BIGINT AS total_listened_ms
		FROM playback_sessions ps
		JOIN music m ON m.id = ps.music_id
		WHERE ps.qualified = TRUE
			AND ps.qualified_at IS NOT NULL
			AND ps.qualified_at >= $1
			AND ps.qualified_at <= $2
			AND ` + visibleChartTrackClause("m", "$2") + `
		GROUP BY m.id
		HAVING COUNT(ps.id) > 0
		ORDER BY stream_count DESC, total_listened_ms DESC, m.id ASC
		LIMIT $3
	`

	rows, err := tx.Query(ctx, query, windowStart, windowEnd, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	entries := []models.ChartSongEntry{}
	for rows.Next() {
		var entry models.ChartSongEntry
		if err := rows.Scan(
			&entry.Track.ID,
			&entry.Track.ArtistID,
			&entry.Track.ReleaseID,
			&entry.Track.TrackNumber,
			&entry.Track.ArtistName,
			&entry.Track.SongTitle,
			&entry.Track.Genre,
			&entry.Track.ImageURL,
			&entry.Track.ImagePublicID,
			&entry.Track.AudioURL,
			&entry.Track.AudioPublicID,
			&entry.Track.AudioKey,
			&entry.Track.Likes,
			&entry.Track.Loves,
			&entry.Track.Rating,
			&entry.Track.DatePosted,
			&entry.StreamCount,
			&entry.TotalListenedMS,
		); err != nil {
			return nil, err
		}
		entry.Rank = len(entries) + 1
		entries = append(entries, entry)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return entries, nil
}

func queryTopChartArtists(
	ctx context.Context,
	tx pgx.Tx,
	windowStart time.Time,
	windowEnd time.Time,
	limit int,
) ([]models.ChartArtistEntry, error) {
	query := `
		SELECT
			a.id,
			a.name,
			COALESCE(a.profile_image_url, ''),
			COUNT(ps.id)::BIGINT AS stream_count,
			COALESCE(SUM(GREATEST(ps.listened_ms, 0)), 0)::BIGINT AS total_listened_ms
		FROM playback_sessions ps
		JOIN music m ON m.id = ps.music_id
		JOIN artists a ON a.id = m.artist_id
		WHERE ps.qualified = TRUE
			AND ps.qualified_at IS NOT NULL
			AND ps.qualified_at >= $1
			AND ps.qualified_at <= $2
			AND m.artist_id IS NOT NULL
			AND NOT a.is_moderated
			AND ` + visibleChartTrackClause("m", "$2") + `
		GROUP BY a.id, a.name, COALESCE(a.profile_image_url, '')
		HAVING COUNT(ps.id) > 0
		ORDER BY stream_count DESC, total_listened_ms DESC, a.id ASC
		LIMIT $3
	`

	rows, err := tx.Query(ctx, query, windowStart, windowEnd, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	entries := []models.ChartArtistEntry{}
	for rows.Next() {
		var entry models.ChartArtistEntry
		if err := rows.Scan(
			&entry.Artist.ID,
			&entry.Artist.Name,
			&entry.Artist.ProfileImageURL,
			&entry.StreamCount,
			&entry.TotalListenedMS,
		); err != nil {
			return nil, err
		}
		entry.Rank = len(entries) + 1
		entries = append(entries, entry)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return entries, nil
}
