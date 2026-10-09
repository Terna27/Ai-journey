package repository

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"time"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrAdminUserNotFound = errors.New(
		"admin: user not found",
	)

	ErrAdminUserAlreadySuspended = errors.New(
		"admin: user is already suspended",
	)

	ErrAdminUserNotSuspended = errors.New(
		"admin: user is not suspended",
	)

	ErrAdminUserHasAuditHistory = errors.New(
		"admin: user has recorded admin audit history and cannot be deleted",
	)
)

// AdminRepository provides the queries behind the admin dashboard
// and user management endpoints.
type AdminRepository struct {
	DB *pgxpool.Pool
}

func NewAdminRepository(
	db *pgxpool.Pool,
) *AdminRepository {
	return &AdminRepository{
		DB: db,
	}
}

// GetOverview computes the dashboard counters. Every value is a
// real database COUNT — nothing is fabricated.
//
// "Open reports" counts the pending moderation queue: reports
// still OPEN or UNDER_REVIEW (resolved and dismissed ones are no
// longer awaiting action).
func (r *AdminRepository) GetOverview(
	ctx context.Context,
) (models.AdminOverview, error) {
	query := `
		SELECT
			(SELECT COUNT(*) FROM users) AS total_users,
			(SELECT COUNT(*) FROM users WHERE is_suspended) AS suspended_users,
			(SELECT COUNT(*) FROM artists) AS total_artists,
			(SELECT COUNT(*) FROM music) AS total_tracks,
			(SELECT COUNT(*) FROM releases) AS total_releases,
			(SELECT COUNT(*) FROM podcasts) AS total_podcasts,
			(SELECT COUNT(*) FROM podcast_episodes) AS total_episodes,
			(SELECT COUNT(*)
			   FROM podcast_live_sessions
			  WHERE status = 'LIVE') AS currently_live,
			(SELECT COUNT(*)
			   FROM podcast_live_sessions
			  WHERE status = 'SCHEDULED') AS scheduled_live,
			(SELECT COUNT(*)
			   FROM reports
			  WHERE status IN ('OPEN', 'UNDER_REVIEW')) AS open_reports
	`

	var overview models.AdminOverview

	err := r.DB.QueryRow(
		ctx,
		query,
	).Scan(
		&overview.TotalUsers,
		&overview.SuspendedUsers,
		&overview.TotalArtists,
		&overview.TotalTracks,
		&overview.TotalReleases,
		&overview.TotalPodcasts,
		&overview.TotalEpisodes,
		&overview.CurrentlyLive,
		&overview.ScheduledLive,
		&overview.OpenReports,
	)

	if err != nil {
		return models.AdminOverview{}, err
	}

	overview.GeneratedAt = time.Now().UTC()

	return overview, nil
}

// buildAdminUserFilterClause returns the shared WHERE clause and
// arguments for the admin user list and its count.
func buildAdminUserFilterClause(
	filters models.AdminUserListFilters,
) (string, []any) {
	conditions := []string{"TRUE"}
	args := []any{}

	search := strings.TrimSpace(
		strings.ToLower(
			filters.Search,
		),
	)

	if search != "" {
		args = append(args, "%"+search+"%")
		conditions = append(
			conditions,
			"(LOWER(u.name) ILIKE $"+
				strconv.Itoa(len(args))+
				" OR LOWER(u.email) ILIKE $"+
				strconv.Itoa(len(args))+
				")",
		)
	}

	switch filters.Role {
	case models.PlatformRoleUser,
		models.PlatformRoleAdmin,
		models.PlatformRoleSuperAdmin:
		args = append(args, filters.Role)
		conditions = append(
			conditions,
			"u.platform_role = $"+strconv.Itoa(len(args)),
		)
	case "":
		// No role filter.
	default:
		// Unknown roles match nothing rather than everything.
		conditions = append(conditions, "FALSE")
	}

	switch filters.Status {
	case "ACTIVE":
		conditions = append(
			conditions,
			"u.is_suspended = FALSE",
		)
	case "SUSPENDED":
		conditions = append(
			conditions,
			"u.is_suspended = TRUE",
		)
	case "":
		// No status filter.
	default:
		conditions = append(conditions, "FALSE")
	}

	return strings.Join(
			conditions,
			" AND ",
		),
		args
}

// ListUsers returns one page of users matching the filters, with a
// flag for the existence of an artist profile. Results are ordered
// by newest account first.
func (r *AdminRepository) ListUsers(
	ctx context.Context,
	filters models.AdminUserListFilters,
) ([]models.AdminUserSummary, error) {
	where, args :=
		buildAdminUserFilterClause(filters)

	offset := (filters.Page - 1) * filters.Limit

	query := `
		SELECT
			u.id,
			u.name,
			u.email,
			u.password_hash,
			u.email_verified,
			u.email_verified_at,
			u.platform_role,
			u.is_suspended,
			u.suspended_at,
			u.suspended_reason,
			u.created_at,
			u.updated_at,
			EXISTS (
				SELECT 1
				FROM artists a
				WHERE a.user_id = u.id
			) AS has_artist_profile
		FROM users u
		WHERE ` + where + `
		ORDER BY u.created_at DESC, u.id DESC
		LIMIT ` + strconv.Itoa(filters.Limit) + `
		OFFSET ` + strconv.Itoa(offset) + `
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

	summaries := []models.AdminUserSummary{}

	for rows.Next() {
		summary := models.AdminUserSummary{}

		err := rows.Scan(
			&summary.ID,
			&summary.Name,
			&summary.Email,
			&summary.PasswordHash,
			&summary.EmailVerified,
			&summary.EmailVerifiedAt,
			&summary.PlatformRole,
			&summary.IsSuspended,
			&summary.SuspendedAt,
			&summary.SuspendedReason,
			&summary.CreatedAt,
			&summary.UpdatedAt,
			&summary.HasArtistProfile,
		)

		if err != nil {
			return nil, err
		}

		summaries = append(
			summaries,
			summary,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return summaries, nil
}

// CountUsers counts the users matching the same filters used by
// ListUsers, for pagination totals.
func (r *AdminRepository) CountUsers(
	ctx context.Context,
	filters models.AdminUserListFilters,
) (int64, error) {
	where, args :=
		buildAdminUserFilterClause(filters)

	query := `
		SELECT COUNT(*)
		FROM users u
		WHERE ` + where + `
	`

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

// ListArtists returns one page of canonical artist profiles for the
// super-admin catalog selector. Artist identity always comes from the
// artists table; callers never provide a free-form artist name.
//
// The owning user is joined so the admin UI can avoid accidentally
// ingesting new catalog content for a suspended account.
//
// Content counts are included because they are useful context when
// multiple artists have similar names.
func (r *AdminRepository) ListArtists(
	ctx context.Context,
	search string,
	page int,
	limit int,
) ([]models.AdminManagedArtist, error) {
	search = strings.TrimSpace(strings.ToLower(search))
	offset := (page - 1) * limit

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
		WHERE (
			$1 = ''
			OR LOWER(a.name) ILIKE '%' || $1 || '%'
			OR LOWER(a.email) ILIKE '%' || $1 || '%'
			OR LOWER(u.email) ILIKE '%' || $1 || '%'
		)
		ORDER BY a.name ASC, a.id ASC
		LIMIT $2
		OFFSET $3
	`

	rows, err := r.DB.Query(
		ctx,
		query,
		search,
		limit,
		offset,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	artists := []models.AdminManagedArtist{}

	for rows.Next() {
		var artist models.AdminManagedArtist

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

		// Password hashes must never leave the repository through an
		// administrative response, even though the legacy Artist model
		// contains the field.
		artist.PasswordHash = ""

		artists = append(artists, artist)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return artists, nil
}

// CountArtists counts the canonical artists matching the same search
// used by ListArtists so pagination totals remain consistent.
func (r *AdminRepository) CountArtists(
	ctx context.Context,
	search string,
) (int64, error) {
	search = strings.TrimSpace(strings.ToLower(search))

	query := `
		SELECT COUNT(*)
		FROM artists a
		INNER JOIN users u
			ON u.id = a.user_id
		WHERE (
			$1 = ''
			OR LOWER(a.name) ILIKE '%' || $1 || '%'
			OR LOWER(a.email) ILIKE '%' || $1 || '%'
			OR LOWER(u.email) ILIKE '%' || $1 || '%'
		)
	`

	var total int64

	err := r.DB.QueryRow(
		ctx,
		query,
		search,
	).Scan(&total)

	if err != nil {
		return 0, err
	}

	return total, nil
}

// GetUserContentCounts counts the content owned by one user across
// the four content types. Music and releases are counted through the
// user's artist profile; podcasts and episodes through the user
// account itself.
func (r *AdminRepository) GetUserContentCounts(
	ctx context.Context,
	userID int,
) (models.AdminUserContentCounts, error) {
	query := `
		SELECT
			(SELECT COUNT(*)
			   FROM music m
			   JOIN artists a ON a.id = m.artist_id
			  WHERE a.user_id = $1) AS tracks,
			(SELECT COUNT(*)
			   FROM releases rel
			   JOIN artists a ON a.id = rel.artist_id
			  WHERE a.user_id = $1) AS releases,
			(SELECT COUNT(*)
			   FROM podcasts p
			  WHERE p.owner_user_id = $1) AS podcasts,
			(SELECT COUNT(*)
			   FROM podcast_episodes e
			   JOIN podcasts p ON p.id = e.podcast_id
			  WHERE p.owner_user_id = $1) AS episodes
	`

	var counts models.AdminUserContentCounts

	err := r.DB.QueryRow(
		ctx,
		query,
		userID,
	).Scan(
		&counts.Tracks,
		&counts.Releases,
		&counts.Podcasts,
		&counts.Episodes,
	)

	if err != nil {
		return models.AdminUserContentCounts{}, err
	}

	return counts, nil
}

// SetUserSuspended suspends or restores a user account in one
// transaction. The user row is locked first so the suspended/not
// suspended state check and the update cannot race. The action is
// audited in the same transaction: if the audit write fails, the
// suspension does not happen.
func (r *AdminRepository) SetUserSuspended(
	ctx context.Context,
	userID int,
	suspend bool,
	reason string,
	actorID int,
) (models.User, error) {
	tx, err := r.DB.Begin(
		ctx,
	)
	if err != nil {
		return models.User{}, err
	}

	defer tx.Rollback(
		ctx,
	)

	lockQuery := `
		SELECT
			id,
			name,
			email,
			password_hash,
			email_verified,
			email_verified_at,
			platform_role,
			is_suspended,
			suspended_at,
			suspended_reason,
			created_at,
			updated_at
		FROM users
		WHERE id = $1
		FOR UPDATE
	`

	var user models.User

	err = tx.QueryRow(
		ctx,
		lockQuery,
		userID,
	).Scan(
		&user.ID,
		&user.Name,
		&user.Email,
		&user.PasswordHash,
		&user.EmailVerified,
		&user.EmailVerifiedAt,
		&user.PlatformRole,
		&user.IsSuspended,
		&user.SuspendedAt,
		&user.SuspendedReason,
		&user.CreatedAt,
		&user.UpdatedAt,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.User{}, ErrAdminUserNotFound
		}

		return models.User{}, err
	}

	if suspend && user.IsSuspended {
		return models.User{}, ErrAdminUserAlreadySuspended
	}

	if !suspend && !user.IsSuspended {
		return models.User{}, ErrAdminUserNotSuspended
	}

	updateQuery := `
		UPDATE users
		SET is_suspended = $2,
		    suspended_at = CASE WHEN $2 THEN NOW() ELSE NULL END,
		    suspended_reason = CASE WHEN $2 THEN NULLIF($3, '') ELSE NULL END,
		    updated_at = NOW()
		WHERE id = $1
		RETURNING
			id,
			name,
			email,
			password_hash,
			email_verified,
			email_verified_at,
			platform_role,
			is_suspended,
			suspended_at,
			suspended_reason,
			created_at,
			updated_at
	`

	err = tx.QueryRow(
		ctx,
		updateQuery,
		userID,
		suspend,
		reason,
	).Scan(
		&user.ID,
		&user.Name,
		&user.Email,
		&user.PasswordHash,
		&user.EmailVerified,
		&user.EmailVerifiedAt,
		&user.PlatformRole,
		&user.IsSuspended,
		&user.SuspendedAt,
		&user.SuspendedReason,
		&user.CreatedAt,
		&user.UpdatedAt,
	)

	if err != nil {
		return models.User{}, err
	}

	auditAction := AuditActionUserSuspend

	if !suspend {
		auditAction = AuditActionUserRestore
	}

	if err := insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorID,
			Action:      auditAction,
			TargetType:  AuditTargetUser,
			TargetID: strconv.Itoa(
				userID,
			),
			Metadata: map[string]string{
				"reason": reason,
			},
		},
	); err != nil {
		return models.User{}, err
	}

	if err := tx.Commit(
		ctx,
	); err != nil {
		return models.User{}, err
	}

	return user, nil
}

// SetUserPlatformRole changes a user's platform role. The row is
// locked first so concurrent role changes cannot interleave, and
// the change (old role included) is audited in the same
// transaction.
func (r *AdminRepository) SetUserPlatformRole(
	ctx context.Context,
	userID int,
	role string,
	actorID int,
) (models.User, error) {
	tx, err := r.DB.Begin(
		ctx,
	)
	if err != nil {
		return models.User{}, err
	}

	defer tx.Rollback(
		ctx,
	)

	lockQuery := `
		SELECT
			id,
			platform_role
		FROM users
		WHERE id = $1
		FOR UPDATE
	`

	var existingID int

	var previousRole string

	err = tx.QueryRow(
		ctx,
		lockQuery,
		userID,
	).Scan(
		&existingID,
		&previousRole,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.User{}, ErrAdminUserNotFound
		}

		return models.User{}, err
	}

	updateQuery := `
		UPDATE users
		SET platform_role = $2,
		    updated_at = NOW()
		WHERE id = $1
		RETURNING
			id,
			name,
			email,
			password_hash,
			email_verified,
			email_verified_at,
			platform_role,
			is_suspended,
			suspended_at,
			suspended_reason,
			created_at,
			updated_at
	`

	var user models.User

	err = tx.QueryRow(
		ctx,
		updateQuery,
		userID,
		role,
	).Scan(
		&user.ID,
		&user.Name,
		&user.Email,
		&user.PasswordHash,
		&user.EmailVerified,
		&user.EmailVerifiedAt,
		&user.PlatformRole,
		&user.IsSuspended,
		&user.SuspendedAt,
		&user.SuspendedReason,
		&user.CreatedAt,
		&user.UpdatedAt,
	)

	if err != nil {
		return models.User{}, err
	}

	if err := insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorID,
			Action:      AuditActionUserRoleChange,
			TargetType:  AuditTargetUser,
			TargetID: strconv.Itoa(
				userID,
			),
			Metadata: map[string]string{
				"from_role": previousRole,
				"to_role":   role,
			},
		},
	); err != nil {
		return models.User{}, err
	}

	if err := tx.Commit(
		ctx,
	); err != nil {
		return models.User{}, err
	}

	return user, nil
}

// DeleteUser permanently deletes a user account in one transaction.
// The user row is locked first. If the user has audit log entries as an actor,
// deletion is blocked to preserve audit log integrity.
// Any records in tables with ON DELETE RESTRICT (such as reels, reel_comments,
// and catalog_imports) associated with this user are removed within the transaction
// before deleting the user row, which cascades to all other user tables.
// The deletion action is audited in the same transaction.
func (r *AdminRepository) DeleteUser(
	ctx context.Context,
	userID int,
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
		SELECT
			id,
			name,
			email,
			platform_role
		FROM users
		WHERE id = $1
		FOR UPDATE
	`

	var user struct {
		ID           int
		Name         string
		Email        string
		PlatformRole string
	}

	err = tx.QueryRow(
		ctx,
		lockQuery,
		userID,
	).Scan(
		&user.ID,
		&user.Name,
		&user.Email,
		&user.PlatformRole,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrAdminUserNotFound
		}

		return err
	}

	// Ensure user has not recorded audit log entries as actor.
	var auditCount int64
	err = tx.QueryRow(
		ctx,
		`SELECT COUNT(*) FROM audit_log WHERE actor_user_id = $1`,
		userID,
	).Scan(&auditCount)
	if err != nil {
		return err
	}
	if auditCount > 0 {
		return ErrAdminUserHasAuditHistory
	}

	// 1. Clean up catalog imports associated with user or user's artist profile
	// (catalog_imports has ON DELETE RESTRICT on created_by_user_id and artist_id)
	_, err = tx.Exec(
		ctx,
		`DELETE FROM catalog_imports
		 WHERE created_by_user_id = $1
		    OR artist_id IN (SELECT id FROM artists WHERE user_id = $1)`,
		userID,
	)
	if err != nil {
		return err
	}

	// 2. Clean up reel comments written by this user on any reels
	// (reel_comments has ON DELETE RESTRICT on user_id)
	_, err = tx.Exec(
		ctx,
		`DELETE FROM reel_comments WHERE user_id = $1`,
		userID,
	)
	if err != nil {
		return err
	}

	// 3. Clean up reels created by this user
	// (reels has ON DELETE RESTRICT on creator_user_id)
	_, err = tx.Exec(
		ctx,
		`DELETE FROM reels WHERE creator_user_id = $1`,
		userID,
	)
	if err != nil {
		return err
	}

	// Record audit entry before deleting the user row.
	if err := insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorID,
			Action:      AuditActionUserDelete,
			TargetType:  AuditTargetUser,
			TargetID: strconv.Itoa(
				userID,
			),
			Metadata: map[string]string{
				"email":  user.Email,
				"name":   user.Name,
				"role":   user.PlatformRole,
				"reason": reason,
			},
		},
	); err != nil {
		return err
	}

	// Delete user row; all remaining dependent tables cascade automatically.
	res, err := tx.Exec(
		ctx,
		`DELETE FROM users WHERE id = $1`,
		userID,
	)
	if err != nil {
		return err
	}

	if res.RowsAffected() == 0 {
		return ErrAdminUserNotFound
	}

	return tx.Commit(
		ctx,
	)
}
