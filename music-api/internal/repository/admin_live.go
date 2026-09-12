package repository

import (
	"context"
	"errors"
	"strconv"
	"strings"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
)

// ListAdminLiveSessions returns one page of live sessions for the
// admin live listing, joined with episode, podcast, and host
// account. Cancelled sessions are excluded; everything else
// (scheduled, live, and ended) stays visible for moderation.
func (r *AdminRepository) ListAdminLiveSessions(
	ctx context.Context,
	filters models.AdminLiveListFilters,
) ([]models.AdminLiveSessionSummary, error) {
	args := []any{}
	conditions := []string{
		"l.status <> 'CANCELLED'",
	}

	switch filters.Status {
	case "":
		// No status filter.
	case "SCHEDULED", "LIVE", "ENDED":
		args = append(
			args,
			filters.Status,
		)
		conditions = append(
			conditions,
			"l.status = $"+
				strconv.Itoa(len(args)),
		)
	default:
		// Unknown filters match nothing rather than everything.
		conditions = append(
			conditions,
			"FALSE",
		)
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
				" OR LOWER(e.title) ILIKE $"+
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
			l.id::text,
			l.episode_id,
			l.host_user_id,
			l.status,
			l.scheduled_start_at,
			l.started_at,
			l.ended_at,
			l.recording_status,
			l.created_at,
			l.updated_at,
			p.title,
			e.title,
			e.status,
			u.name,
			u.email,
			u.is_suspended
		FROM podcast_live_sessions l
		INNER JOIN podcast_episodes e
			ON e.id = l.episode_id
		INNER JOIN podcasts p
			ON p.id = e.podcast_id
		INNER JOIN users u
			ON u.id = l.host_user_id
		WHERE ` + strings.Join(
		conditions,
		" AND ",
	) + `
		ORDER BY
			CASE l.status
				WHEN 'LIVE' THEN 0
				WHEN 'SCHEDULED' THEN 1
				ELSE 2
			END,
			l.updated_at DESC,
			l.id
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

	sessions := []models.AdminLiveSessionSummary{}

	for rows.Next() {
		session := models.AdminLiveSessionSummary{}

		err := rows.Scan(
			&session.ID,
			&session.EpisodeID,
			&session.HostUserID,
			&session.Status,
			&session.ScheduledStartAt,
			&session.StartedAt,
			&session.EndedAt,
			&session.RecordingStatus,
			&session.CreatedAt,
			&session.UpdatedAt,
			&session.PodcastTitle,
			&session.EpisodeTitle,
			&session.EpisodeStatus,
			&session.HostName,
			&session.HostEmail,
			&session.HostIsSuspended,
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

// CountAdminLiveSessions counts live sessions matching the same
// filters used by ListAdminLiveSessions.
func (r *AdminRepository) CountAdminLiveSessions(
	ctx context.Context,
	filters models.AdminLiveListFilters,
) (int64, error) {
	args := []any{}
	conditions := []string{
		"l.status <> 'CANCELLED'",
	}

	switch filters.Status {
	case "":
		// No status filter.
	case "SCHEDULED", "LIVE", "ENDED":
		args = append(
			args,
			filters.Status,
		)
		conditions = append(
			conditions,
			"l.status = $"+
				strconv.Itoa(len(args)),
		)
	default:
		conditions = append(
			conditions,
			"FALSE",
		)
	}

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
			"(LOWER(p.title) ILIKE $"+
				strconv.Itoa(len(args))+
				" OR LOWER(e.title) ILIKE $"+
				strconv.Itoa(len(args))+
				" OR LOWER(u.email) ILIKE $"+
				strconv.Itoa(len(args))+
				")",
		)
	}

	query := `
		SELECT COUNT(*)
		FROM podcast_live_sessions l
		INNER JOIN podcast_episodes e
			ON e.id = l.episode_id
		INNER JOIN podcasts p
			ON p.id = e.podcast_id
		INNER JOIN users u
			ON u.id = l.host_user_id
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

// ForceEndLiveSession ends a running broadcast without a host
// ownership check. It reuses the exact state machine of
// EndLiveSession — session LIVE -> ENDED and episode LIVE -> ENDED
// in one transaction — so podcast_live_sessions and
// podcast_episodes can never disagree.
//
// LIMITATION: the live audio provider abstraction only mints
// participant tokens; it exposes no room-termination API. The
// provider room itself therefore stays open until its participants
// disconnect or their tokens expire. The database state is the
// source of truth: once ENDED, the public API stops minting
// listener tokens for the room.
func (r *AdminRepository) ForceEndLiveSession(
	ctx context.Context,
	sessionID string,
	actorID int,
) (models.PodcastLiveSession, error) {
	tx, err := r.DB.Begin(
		ctx,
	)
	if err != nil {
		return models.PodcastLiveSession{}, err
	}

	defer tx.Rollback(
		ctx,
	)

	lockQuery := `
		SELECT
	` + podcastLiveSessionColumns + `
		FROM podcast_live_sessions
		WHERE id = $1::uuid
		FOR UPDATE
	`

	current, err := scanPodcastLiveSession(
		tx.QueryRow(
			ctx,
			lockQuery,
			sessionID,
		),
	)

	if err != nil {
		return models.PodcastLiveSession{},
			mapPodcastLiveNotFound(err)
	}

	if current.Status != models.PodcastLiveStatusLive {
		return models.PodcastLiveSession{},
			ErrPodcastLiveSessionNotLive
	}

	updated, err := scanPodcastLiveSession(
		tx.QueryRow(
			ctx,
			`
				UPDATE podcast_live_sessions
				SET
					status = 'ENDED',
					ended_at = NOW(),
					updated_at = NOW()
				WHERE id = $1::uuid
				  AND status = 'LIVE'
				RETURNING
			`+podcastLiveSessionColumns,
			sessionID,
		),
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.PodcastLiveSession{},
				ErrPodcastLiveSessionNotLive
		}

		return models.PodcastLiveSession{}, err
	}

	tag, err := tx.Exec(
		ctx,
		`
			UPDATE podcast_episodes
			SET
				status = 'ENDED',
				updated_at = NOW()
			WHERE id = $1
			  AND status = 'LIVE'
		`,
		current.EpisodeID,
	)

	if err != nil {
		return models.PodcastLiveSession{}, err
	}

	if tag.RowsAffected() == 0 {
		return models.PodcastLiveSession{},
			ErrPodcastLiveEpisodeInconsistent
	}

	if err := insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorID,
			Action:      AuditActionLiveForceEnd,
			TargetType:  AuditTargetLiveBroadcast,
			TargetID:    sessionID,
			Metadata: map[string]string{
				"episode_id": strconv.FormatInt(
					current.EpisodeID,
					10,
				),
			},
		},
	); err != nil {
		return models.PodcastLiveSession{}, err
	}

	if err := tx.Commit(
		ctx,
	); err != nil {
		return models.PodcastLiveSession{}, err
	}

	return updated, nil
}
