package repository

import (
	"context"
	"encoding/json"
	"strconv"
	"strings"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
)

// Audit actions recorded by the admin surface. Every mutation on
// this list is written to audit_log in the SAME transaction as
// the change itself.
const (
	AuditActionUserDelete                  = "user.delete"
	AuditActionUserSuspend                 = "user.suspend"
	AuditActionUserRestore                 = "user.restore"
	AuditActionUserRoleChange              = "user.role_change"
	AuditActionPlatformSettingsNameUpdate    = "platform.settings.name_update"
	AuditActionPlatformSettingsLogoUpdate    = "platform.settings.logo_update"
	AuditActionPlatformSettingsFaviconUpdate = "platform.settings.favicon_update"
	AuditActionPlatformSettingsFaviconReset  = "platform.settings.favicon_reset"
	AuditActionTrackDelete                 = "music.delete"
	AuditActionTrackHide                   = "moderation.track.hide"
	AuditActionTrackRestore                = "moderation.track.restore"
	AuditActionReleaseHide                 = "moderation.release.hide"
	AuditActionReleaseRestore              = "moderation.release.restore"
	AuditActionArtistHide                  = "moderation.artist.hide"
	AuditActionArtistRestore               = "moderation.artist.restore"
	AuditActionPodcastHide                 = "moderation.podcast.hide"
	AuditActionPodcastRestore              = "moderation.podcast.restore"
	AuditActionEpisodeHide                 = "moderation.episode.hide"
	AuditActionEpisodeRestore              = "moderation.episode.restore"
	AuditActionLiveForceEnd                = "live.force_end"
	AuditActionReportReview                = "report.review"
	AuditActionReportResolve               = "report.resolve"
	AuditActionReportDismiss               = "report.dismiss"
	AuditActionCatalogReleaseCreate        = "catalog.release.create"
	AuditActionCatalogReleaseRollback      = "catalog.release.rollback"
	AuditActionCatalogReleaseArtworkUpdate = "catalog.release.artwork.update"
	AuditActionCatalogArtistMediaUpdate    = "CATALOG_ARTIST_MEDIA_UPDATE"
	AuditActionCatalogTrackCreate          = "catalog.track.create"
	AuditActionCatalogReleasePublish       = "catalog.release.publish"
	AuditActionCatalogImportCreate         = "catalog.import.create"
	AuditActionCatalogImportPreflight      = "catalog.import.preflight"
	AuditActionCatalogImportExecutionBegin = "catalog.import.execution.begin"
	AuditActionCatalogImportExecutionEnd   = "catalog.import.execution.end"
	AuditActionAdPlanCreate                = "ad_plan.create"
	AuditActionAdPlanUpdate                = "ad_plan.update"
	AuditActionAdPlanActivate              = "ad_plan.activate"
	AuditActionAdPlanDeactivate            = "ad_plan.deactivate"
	AuditActionAdPlanDelete                = "ad_plan.delete"
	AuditActionAdCampaignApprove           = "ad_campaign.approve"
	AuditActionAdCampaignReject            = "ad_campaign.reject"
	AuditActionAdCampaignPause             = "ad_campaign.pause"
	AuditActionAdCampaignActivate          = "ad_campaign.activate"
	AuditActionAdCreativeApprove           = "ad_creative.approve"
	AuditActionAdCreativeReject            = "ad_creative.reject"
	AuditActionAdPlacementToggle           = "ad_placement.toggle"
)

// AuditTarget types name what an action was applied to. They
// mirror the report target types plus a few admin-specific ones.
const (
	AuditTargetUser             = "USER"
	AuditTargetPlatformSettings = "PLATFORM_SETTINGS"
	AuditTargetTrack            = "TRACK"
	AuditTargetRelease          = "RELEASE"
	AuditTargetArtist           = "ARTIST"
	AuditTargetPodcast          = "PODCAST"
	AuditTargetPodcastEpisode   = "PODCAST_EPISODE"
	AuditTargetLiveBroadcast    = "LIVE_BROADCAST"
	AuditTargetReport           = "REPORT"
	AuditTargetCatalogImport    = "CATALOG_IMPORT"
	AuditTargetAdPlan           = "AD_PLAN"
	AuditTargetAdCampaign       = "AD_CAMPAIGN"
	AuditTargetAdCreative       = "AD_CREATIVE"
	AuditTargetAdPlacement      = "AD_PLACEMENT"
)

// AuditEntry is the write-side audit record. It is inserted
// inside the same transaction as the change it describes.
type AuditEntry struct {
	ActorUserID int

	Action     string
	TargetType string
	TargetID   string

	Metadata map[string]string
}

// insertAuditEntry writes one audit row on the given transaction.
// The table is append-only (enforced by trigger), so an audit
// failure rolls the WHOLE admin action back: an action that
// cannot be audited does not happen.
func insertAuditEntry(
	ctx context.Context,
	tx pgx.Tx,
	entry AuditEntry,
) error {
	metadata, err := json.Marshal(
		entry.Metadata,
	)

	if err != nil {
		return err
	}

	_, err = tx.Exec(
		ctx,
		`
			INSERT INTO audit_log (
				actor_user_id,
				action,
				target_type,
				target_id,
				metadata
			)
			VALUES ($1, $2, $3, $4, $5)
		`,
		entry.ActorUserID,
		entry.Action,
		entry.TargetType,
		entry.TargetID,
		string(metadata),
	)

	return err
}

// buildAuditFilterClause translates the audit list filters into a
// WHERE fragment and its arguments.
func buildAuditFilterClause(
	filters models.AdminAuditListFilters,
) (string, []any) {
	conditions := []string{"TRUE"}
	args := []any{}

	if filters.Action != "" {
		args = append(
			args,
			filters.Action,
		)
		conditions = append(
			conditions,
			"a.action = $"+
				strconv.Itoa(len(args)),
		)
	}

	if filters.TargetType != "" {
		args = append(
			args,
			filters.TargetType,
		)
		conditions = append(
			conditions,
			"a.target_type = $"+
				strconv.Itoa(len(args)),
		)
	}

	return strings.Join(
			conditions,
			" AND ",
		),
		args
}

// ListAuditEntries returns one page of the audit log, newest
// first, with the acting admin's display fields.
func (r *AdminRepository) ListAuditEntries(
	ctx context.Context,
	filters models.AdminAuditListFilters,
) ([]models.AdminAuditEntry, error) {
	where, args :=
		buildAuditFilterClause(filters)

	offset := (filters.Page - 1) * filters.Limit

	args = append(
		args,
		filters.Limit,
		offset,
	)

	query := `
		SELECT
			a.id,
			a.actor_user_id,
			u.name,
			u.email,
			a.action,
			a.target_type,
			a.target_id,
			a.metadata,
			a.created_at
		FROM audit_log a
		INNER JOIN users u
			ON u.id = a.actor_user_id
		WHERE ` + where + `
		ORDER BY a.created_at DESC, a.id DESC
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

	entries := []models.AdminAuditEntry{}

	for rows.Next() {
		entry := models.AdminAuditEntry{}
		var metadata []byte

		err := rows.Scan(
			&entry.ID,
			&entry.ActorUserID,
			&entry.ActorName,
			&entry.ActorEmail,
			&entry.Action,
			&entry.TargetType,
			&entry.TargetID,
			&metadata,
			&entry.CreatedAt,
		)

		if err != nil {
			return nil, err
		}

		if len(metadata) > 0 {
			decoded := map[string]any{}

			if err := json.Unmarshal(
				metadata,
				&decoded,
			); err != nil {
				return nil, err
			}

			entry.Metadata = decoded
		}

		entries = append(
			entries,
			entry,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return entries, nil
}

// CountAuditEntries counts audit rows matching the same filters
// used by ListAuditEntries.
func (r *AdminRepository) CountAuditEntries(
	ctx context.Context,
	filters models.AdminAuditListFilters,
) (int64, error) {
	where, args :=
		buildAuditFilterClause(filters)

	query := `
		SELECT COUNT(*)
		FROM audit_log a
		WHERE ` + where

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
