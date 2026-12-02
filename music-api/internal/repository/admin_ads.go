package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

type AdminAdsRepository struct {
	pool *pgxpool.Pool
}

func NewAdminAdsRepository(pool *pgxpool.Pool) *AdminAdsRepository {
	return &AdminAdsRepository{pool: pool}
}

// GetOverview returns exact real-time aggregated advertising metrics across the platform.
func (r *AdminAdsRepository) GetOverview(ctx context.Context) (*models.AdminAdOverview, error) {
	query := `
		SELECT
			(SELECT COUNT(*) FROM advertisers),
			(SELECT COUNT(*) FROM ad_campaigns WHERE deleted_at IS NULL),
			(SELECT COUNT(*) FROM ad_campaigns WHERE status = 'pending_review' AND deleted_at IS NULL),
			(SELECT COUNT(*) FROM ad_campaigns WHERE status = 'active' AND deleted_at IS NULL),
			(SELECT COALESCE(SUM(amount), 0) FROM ad_payments WHERE status = 'paid' AND metadata->>'domain'='live'),
			(SELECT COUNT(*) FROM ad_payments WHERE status = 'pending'),
			(SELECT COUNT(*) FROM ad_creatives WHERE moderation_status = 'approved'),
			(SELECT COUNT(*) FROM ad_creatives WHERE moderation_status = 'rejected')
	`
	var ov models.AdminAdOverview
	err := r.pool.QueryRow(ctx, query).Scan(
		&ov.TotalAdvertisers,
		&ov.TotalCampaigns,
		&ov.PendingCampaigns,
		&ov.ActiveCampaigns,
		&ov.TotalRevenueMinor,
		&ov.PendingPayments,
		&ov.ApprovedCreatives,
		&ov.RejectedCreatives,
	)
	if err != nil {
		return nil, err
	}
	ov.GeneratedAt = time.Now().UTC()
	return &ov, nil
}

// ListCampaigns returns paginated campaigns for admin review with advertiser and funding details.
func (r *AdminAdsRepository) ListCampaigns(ctx context.Context, status string, search string, limit, offset int) ([]models.AdminCampaignSummary, int, error) {
	if limit <= 0 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}

	searchPattern := ""
	if search != "" {
		searchPattern = "%" + search + "%"
	}

	countQuery := `
		SELECT COUNT(*)
		FROM ad_campaigns c
		JOIN advertisers a ON c.advertiser_id = a.id
		WHERE c.deleted_at IS NULL
		  AND ($1 = '' OR c.status = $1)
		  AND ($2 = '' OR c.name ILIKE $2 OR a.display_name ILIKE $2 OR a.contact_email ILIKE $2)
	`
	var total int
	if err := r.pool.QueryRow(ctx, countQuery, status, searchPattern).Scan(&total); err != nil {
		return nil, 0, err
	}

	query := `
		SELECT
			c.id, c.advertiser_id, c.plan_id, c.name, c.objective, c.budget_amount,
			c.currency, c.start_date, c.end_date, c.status, c.rejection_reason,
			c.plan_snapshot, c.created_at, c.updated_at, c.deleted_at,
			a.display_name, a.contact_email, a.account_type,
			COALESCE(p.total_paid, 0),
			COALESCE(cr.creatives_count, 0),
			COALESCE(pl.placements_count, 0)
		FROM ad_campaigns c
		JOIN advertisers a ON c.advertiser_id = a.id
		LEFT JOIN (
			SELECT campaign_id, SUM(amount) AS total_paid
			FROM ad_payments
			WHERE status = 'paid'
			GROUP BY campaign_id
		) p ON p.campaign_id = c.id
		LEFT JOIN (
			SELECT campaign_id, COUNT(*) AS creatives_count
			FROM ad_creatives
			GROUP BY campaign_id
		) cr ON cr.campaign_id = c.id
		LEFT JOIN (
			SELECT campaign_id, COUNT(*) AS placements_count
			FROM ad_campaign_placements
			GROUP BY campaign_id
		) pl ON pl.campaign_id = c.id
		WHERE c.deleted_at IS NULL
		  AND ($1 = '' OR c.status = $1)
		  AND ($2 = '' OR c.name ILIKE $2 OR a.display_name ILIKE $2 OR a.contact_email ILIKE $2)
		ORDER BY c.created_at DESC
		LIMIT $3 OFFSET $4
	`
	rows, err := r.pool.Query(ctx, query, status, searchPattern, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var campaigns []models.AdminCampaignSummary
	for rows.Next() {
		var s models.AdminCampaignSummary
		var rawSnapshot []byte
		err := rows.Scan(
			&s.ID,
			&s.AdvertiserID,
			&s.PlanID,
			&s.Name,
			&s.Objective,
			&s.BudgetAmount,
			&s.Currency,
			&s.StartDate,
			&s.EndDate,
			&s.Status,
			&s.RejectionReason,
			&rawSnapshot,
			&s.CreatedAt,
			&s.UpdatedAt,
			&s.DeletedAt,
			&s.AdvertiserName,
			&s.AdvertiserEmail,
			&s.AccountType,
			&s.TotalPaidAmount,
			&s.CreativesCount,
			&s.PlacementsCount,
		)
		if err != nil {
			return nil, 0, err
		}
		if len(rawSnapshot) > 0 && string(rawSnapshot) != "{}" && string(rawSnapshot) != "null" {
			var snapshot models.PlanSnapshot
			if jsonErr := json.Unmarshal(rawSnapshot, &snapshot); jsonErr == nil {
				s.PlanSnapshot = &snapshot
			}
		}
		campaigns = append(campaigns, s)
	}
	if err = rows.Err(); err != nil {
		return nil, 0, err
	}
	if campaigns == nil {
		campaigns = []models.AdminCampaignSummary{}
	}
	return campaigns, total, nil
}

// ApproveCampaign transitions a campaign to approved status with audit logging.
func (r *AdminAdsRepository) ApproveCampaign(ctx context.Context, campaignID int64, actorUserID int) (*models.AdCampaign, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var current models.AdCampaign
	var rawSnapshot []byte
	err = tx.QueryRow(ctx, `
		SELECT id, advertiser_id, plan_id, name, objective, budget_amount, currency,
		       start_date, end_date, status, rejection_reason, plan_snapshot,
		       created_at, updated_at, deleted_at, payment_exempt
		FROM ad_campaigns
		WHERE id = $1 AND deleted_at IS NULL
	`, campaignID).Scan(
		&current.ID, &current.AdvertiserID, &current.PlanID, &current.Name, &current.Objective,
		&current.BudgetAmount, &current.Currency, &current.StartDate, &current.EndDate,
		&current.Status, &current.RejectionReason, &rawSnapshot,
		&current.CreatedAt, &current.UpdatedAt, &current.DeletedAt, &current.PaymentExempt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdCampaignNotFound
		}
		return nil, err
	}

	if !current.CanAdminTransitionTo(models.CampaignStatusApproved) {
		return nil, fmt.Errorf("%w: cannot transition from %s to %s", ErrInvalidStatusTransition, current.Status, models.CampaignStatusApproved)
	}

	var updated models.AdCampaign
	err = tx.QueryRow(ctx, `
		UPDATE ad_campaigns
		SET status = $2, rejection_reason = NULL, updated_at = NOW()
		WHERE id = $1
		RETURNING id, advertiser_id, plan_id, name, objective, budget_amount, currency,
		          start_date, end_date, status, rejection_reason, plan_snapshot,
		          created_at, updated_at, deleted_at, payment_exempt
	`, campaignID, models.CampaignStatusApproved).Scan(
		&updated.ID, &updated.AdvertiserID, &updated.PlanID, &updated.Name, &updated.Objective,
		&updated.BudgetAmount, &updated.Currency, &updated.StartDate, &updated.EndDate,
		&updated.Status, &updated.RejectionReason, &rawSnapshot,
		&updated.CreatedAt, &updated.UpdatedAt, &updated.DeletedAt, &updated.PaymentExempt,
	)
	if err != nil {
		return nil, err
	}

	if actorUserID > 0 {
		auditErr := insertAuditEntry(ctx, tx, AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionAdCampaignApprove,
			TargetType:  AuditTargetAdCampaign,
			TargetID:    strconv.FormatInt(campaignID, 10),
			Metadata: map[string]string{
				"previous_status": current.Status,
				"name":            updated.Name,
			},
		})
		if auditErr != nil {
			return nil, fmt.Errorf("failed to write audit log: %w", auditErr)
		}
	}

	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &updated, nil
}

// RejectCampaign transitions a campaign to rejected status with a mandatory rejection reason.
func (r *AdminAdsRepository) RejectCampaign(ctx context.Context, campaignID int64, reason string, actorUserID int) (*models.AdCampaign, error) {
	if reason == "" {
		return nil, errors.New("rejection reason cannot be blank")
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var current models.AdCampaign
	var rawSnapshot []byte
	err = tx.QueryRow(ctx, `
		SELECT id, advertiser_id, plan_id, name, objective, budget_amount, currency,
		       start_date, end_date, status, rejection_reason, plan_snapshot,
		       created_at, updated_at, deleted_at, payment_exempt
		FROM ad_campaigns
		WHERE id = $1 AND deleted_at IS NULL
	`, campaignID).Scan(
		&current.ID, &current.AdvertiserID, &current.PlanID, &current.Name, &current.Objective,
		&current.BudgetAmount, &current.Currency, &current.StartDate, &current.EndDate,
		&current.Status, &current.RejectionReason, &rawSnapshot,
		&current.CreatedAt, &current.UpdatedAt, &current.DeletedAt, &current.PaymentExempt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdCampaignNotFound
		}
		return nil, err
	}

	if !current.CanAdminTransitionTo(models.CampaignStatusRejected) {
		return nil, fmt.Errorf("%w: cannot transition from %s to %s", ErrInvalidStatusTransition, current.Status, models.CampaignStatusRejected)
	}

	var updated models.AdCampaign
	err = tx.QueryRow(ctx, `
		UPDATE ad_campaigns
		SET status = $2, rejection_reason = $3, updated_at = NOW()
		WHERE id = $1
		RETURNING id, advertiser_id, plan_id, name, objective, budget_amount, currency,
		          start_date, end_date, status, rejection_reason, plan_snapshot,
		          created_at, updated_at, deleted_at, payment_exempt
	`, campaignID, models.CampaignStatusRejected, reason).Scan(
		&updated.ID, &updated.AdvertiserID, &updated.PlanID, &updated.Name, &updated.Objective,
		&updated.BudgetAmount, &updated.Currency, &updated.StartDate, &updated.EndDate,
		&updated.Status, &updated.RejectionReason, &rawSnapshot,
		&updated.CreatedAt, &updated.UpdatedAt, &updated.DeletedAt, &updated.PaymentExempt,
	)
	if err != nil {
		return nil, err
	}

	if actorUserID > 0 {
		auditErr := insertAuditEntry(ctx, tx, AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionAdCampaignReject,
			TargetType:  AuditTargetAdCampaign,
			TargetID:    strconv.FormatInt(campaignID, 10),
			Metadata: map[string]string{
				"previous_status": current.Status,
				"name":            updated.Name,
				"reason":          reason,
			},
		})
		if auditErr != nil {
			return nil, fmt.Errorf("failed to write audit log: %w", auditErr)
		}
	}

	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &updated, nil
}

// PauseCampaign pauses an active campaign.
func (r *AdminAdsRepository) PauseCampaign(ctx context.Context, campaignID int64, actorUserID int) (*models.AdCampaign, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var current models.AdCampaign
	var rawSnapshot []byte
	err = tx.QueryRow(ctx, `
		SELECT id, advertiser_id, plan_id, name, objective, budget_amount, currency,
		       start_date, end_date, status, rejection_reason, plan_snapshot,
		       created_at, updated_at, deleted_at, payment_exempt
		FROM ad_campaigns
		WHERE id = $1 AND deleted_at IS NULL
	`, campaignID).Scan(
		&current.ID, &current.AdvertiserID, &current.PlanID, &current.Name, &current.Objective,
		&current.BudgetAmount, &current.Currency, &current.StartDate, &current.EndDate,
		&current.Status, &current.RejectionReason, &rawSnapshot,
		&current.CreatedAt, &current.UpdatedAt, &current.DeletedAt, &current.PaymentExempt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdCampaignNotFound
		}
		return nil, err
	}

	if !current.CanAdminTransitionTo(models.CampaignStatusPaused) {
		return nil, fmt.Errorf("%w: cannot transition from %s to %s", ErrInvalidStatusTransition, current.Status, models.CampaignStatusPaused)
	}

	var updated models.AdCampaign
	err = tx.QueryRow(ctx, `
		UPDATE ad_campaigns
		SET status = $2, updated_at = NOW()
		WHERE id = $1
		RETURNING id, advertiser_id, plan_id, name, objective, budget_amount, currency,
		          start_date, end_date, status, rejection_reason, plan_snapshot,
		          created_at, updated_at, deleted_at, payment_exempt
	`, campaignID, models.CampaignStatusPaused).Scan(
		&updated.ID, &updated.AdvertiserID, &updated.PlanID, &updated.Name, &updated.Objective,
		&updated.BudgetAmount, &updated.Currency, &updated.StartDate, &updated.EndDate,
		&updated.Status, &updated.RejectionReason, &rawSnapshot,
		&updated.CreatedAt, &updated.UpdatedAt, &updated.DeletedAt, &updated.PaymentExempt,
	)
	if err != nil {
		return nil, err
	}

	if actorUserID > 0 {
		auditErr := insertAuditEntry(ctx, tx, AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionAdCampaignPause,
			TargetType:  AuditTargetAdCampaign,
			TargetID:    strconv.FormatInt(campaignID, 10),
			Metadata: map[string]string{
				"previous_status": current.Status,
				"name":            updated.Name,
			},
		})
		if auditErr != nil {
			return nil, fmt.Errorf("failed to write audit log: %w", auditErr)
		}
	}

	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &updated, nil
}

// ListCreatives returns paginated creative assets with campaign and advertiser information.
func (r *AdminAdsRepository) ListCreatives(ctx context.Context, moderationStatus string, limit, offset int) ([]models.AdminCreativeSummary, int, error) {
	if limit <= 0 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}

	countQuery := `
		SELECT COUNT(*)
		FROM ad_creatives cr
		WHERE ($1 = '' OR cr.moderation_status = $1)
	`
	var total int
	if err := r.pool.QueryRow(ctx, countQuery, moderationStatus).Scan(&total); err != nil {
		return nil, 0, err
	}

	query := `
		SELECT
			cr.id, cr.campaign_id, cr.name, cr.media_type, cr.mime_type,
			cr.r2_key, cr.r2_bucket, cr.public_url, cr.file_size_bytes,
			cr.width, cr.height, cr.duration_seconds, cr.destination_url,
			cr.moderation_status, cr.moderation_reason, cr.moderated_at,
			cr.moderated_by_user_id, cr.created_at, cr.updated_at,
			c.name AS campaign_name,
			a.display_name AS advertiser_name
		FROM ad_creatives cr
		JOIN ad_campaigns c ON cr.campaign_id = c.id
		JOIN advertisers a ON c.advertiser_id = a.id
		WHERE ($1 = '' OR cr.moderation_status = $1)
		ORDER BY cr.created_at DESC
		LIMIT $2 OFFSET $3
	`
	rows, err := r.pool.Query(ctx, query, moderationStatus, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var creatives []models.AdminCreativeSummary
	for rows.Next() {
		var cs models.AdminCreativeSummary
		err := rows.Scan(
			&cs.ID,
			&cs.CampaignID,
			&cs.Name,
			&cs.MediaType,
			&cs.MIMEType,
			&cs.R2Key,
			&cs.R2Bucket,
			&cs.PublicURL,
			&cs.FileSizeBytes,
			&cs.Width,
			&cs.Height,
			&cs.DurationSeconds,
			&cs.DestinationURL,
			&cs.ModerationStatus,
			&cs.ModerationReason,
			&cs.ModeratedAt,
			&cs.ModeratedByUserID,
			&cs.CreatedAt,
			&cs.UpdatedAt,
			&cs.CampaignName,
			&cs.AdvertiserName,
		)
		if err != nil {
			return nil, 0, err
		}
		creatives = append(creatives, cs)
	}
	if err = rows.Err(); err != nil {
		return nil, 0, err
	}
	if creatives == nil {
		creatives = []models.AdminCreativeSummary{}
	}
	return creatives, total, nil
}

// ApproveCreative sets creative moderation status to approved.
func (r *AdminAdsRepository) ApproveCreative(ctx context.Context, creativeID int64, actorUserID int) (*models.AdCreative, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var cr models.AdCreative
	err = tx.QueryRow(ctx, `
		UPDATE ad_creatives
		SET moderation_status = 'approved',
		    moderation_reason = NULL,
		    moderated_at = NOW(),
		    moderated_by_user_id = $2,
		    updated_at = NOW()
		WHERE id = $1
		RETURNING
			id, campaign_id, name, media_type, mime_type, r2_key, r2_bucket,
			public_url, file_size_bytes, width, height, duration_seconds,
			destination_url, moderation_status, moderation_reason,
			moderated_at, moderated_by_user_id, created_at, updated_at
	`, creativeID, actorUserID).Scan(
		&cr.ID, &cr.CampaignID, &cr.Name, &cr.MediaType, &cr.MIMEType,
		&cr.R2Key, &cr.R2Bucket, &cr.PublicURL, &cr.FileSizeBytes,
		&cr.Width, &cr.Height, &cr.DurationSeconds, &cr.DestinationURL,
		&cr.ModerationStatus, &cr.ModerationReason, &cr.ModeratedAt,
		&cr.ModeratedByUserID, &cr.CreatedAt, &cr.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdCreativeNotFound
		}
		return nil, err
	}

	if actorUserID > 0 {
		auditErr := insertAuditEntry(ctx, tx, AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionAdCreativeApprove,
			TargetType:  AuditTargetAdCreative,
			TargetID:    strconv.FormatInt(creativeID, 10),
			Metadata: map[string]string{
				"name":        cr.Name,
				"campaign_id": strconv.FormatInt(cr.CampaignID, 10),
			},
		})
		if auditErr != nil {
			return nil, fmt.Errorf("failed to write audit log: %w", auditErr)
		}
	}

	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &cr, nil
}

// RejectCreative sets creative moderation status to rejected with a reason.
func (r *AdminAdsRepository) RejectCreative(ctx context.Context, creativeID int64, reason string, actorUserID int) (*models.AdCreative, error) {
	if reason == "" {
		return nil, errors.New("rejection reason cannot be blank")
	}

	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var cr models.AdCreative
	err = tx.QueryRow(ctx, `
		UPDATE ad_creatives
		SET moderation_status = 'rejected',
		    moderation_reason = $2,
		    moderated_at = NOW(),
		    moderated_by_user_id = $3,
		    updated_at = NOW()
		WHERE id = $1
		RETURNING
			id, campaign_id, name, media_type, mime_type, r2_key, r2_bucket,
			public_url, file_size_bytes, width, height, duration_seconds,
			destination_url, moderation_status, moderation_reason,
			moderated_at, moderated_by_user_id, created_at, updated_at
	`, creativeID, reason, actorUserID).Scan(
		&cr.ID, &cr.CampaignID, &cr.Name, &cr.MediaType, &cr.MIMEType,
		&cr.R2Key, &cr.R2Bucket, &cr.PublicURL, &cr.FileSizeBytes,
		&cr.Width, &cr.Height, &cr.DurationSeconds, &cr.DestinationURL,
		&cr.ModerationStatus, &cr.ModerationReason, &cr.ModeratedAt,
		&cr.ModeratedByUserID, &cr.CreatedAt, &cr.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdCreativeNotFound
		}
		return nil, err
	}

	if actorUserID > 0 {
		auditErr := insertAuditEntry(ctx, tx, AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionAdCreativeReject,
			TargetType:  AuditTargetAdCreative,
			TargetID:    strconv.FormatInt(creativeID, 10),
			Metadata: map[string]string{
				"name":        cr.Name,
				"campaign_id": strconv.FormatInt(cr.CampaignID, 10),
				"reason":      reason,
			},
		})
		if auditErr != nil {
			return nil, fmt.Errorf("failed to write audit log: %w", auditErr)
		}
	}

	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &cr, nil
}

// SetPlacementActive enables or disables an advertising inventory slot with audit logging.
func (r *AdminAdsRepository) SetPlacementActive(ctx context.Context, placementID int64, isActive bool, actorUserID int) (*models.AdPlacement, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var pl models.AdPlacement
	err = tx.QueryRow(ctx, `
		UPDATE ad_placements
		SET is_active = $2, updated_at = NOW()
		WHERE id = $1
		RETURNING id, name, identifier, description, location, supported_formats, is_active, created_at, updated_at
	`, placementID, isActive).Scan(
		&pl.ID, &pl.Name, &pl.Identifier, &pl.Description,
		&pl.Location, &pl.SupportedFormats, &pl.IsActive,
		&pl.CreatedAt, &pl.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdPlacementNotFound
		}
		return nil, err
	}

	if actorUserID > 0 {
		auditErr := insertAuditEntry(ctx, tx, AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionAdPlacementToggle,
			TargetType:  AuditTargetAdPlacement,
			TargetID:    strconv.FormatInt(placementID, 10),
			Metadata: map[string]string{
				"identifier": pl.Identifier,
				"is_active":  strconv.FormatBool(isActive),
			},
		})
		if auditErr != nil {
			return nil, fmt.Errorf("failed to write audit log: %w", auditErr)
		}
	}

	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &pl, nil
}

// ListPayments returns paginated platform ad payments for admin reconciliation.
func (r *AdminAdsRepository) ListPayments(ctx context.Context, status string, limit, offset int) ([]models.AdminPaymentSummary, int, error) {
	if limit <= 0 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}

	countQuery := `
		SELECT COUNT(*)
		FROM ad_payments p
		WHERE ($1 = '' OR p.status = $1)
	`
	var total int
	if err := r.pool.QueryRow(ctx, countQuery, status).Scan(&total); err != nil {
		return nil, 0, err
	}

	query := `
		SELECT
			p.id, p.advertiser_id, p.campaign_id, p.provider, p.reference,
			p.amount, p.currency, p.status, p.paid_at, p.metadata,
			p.created_at, p.updated_at,
			c.name AS campaign_name,
			a.display_name AS advertiser_name,
			a.contact_email AS advertiser_email
		FROM ad_payments p
		JOIN ad_campaigns c ON p.campaign_id = c.id
		JOIN advertisers a ON p.advertiser_id = a.id
		WHERE ($1 = '' OR p.status = $1)
		ORDER BY p.created_at DESC
		LIMIT $2 OFFSET $3
	`
	rows, err := r.pool.Query(ctx, query, status, limit, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var payments []models.AdminPaymentSummary
	for rows.Next() {
		var ps models.AdminPaymentSummary
		var rawMeta []byte
		err := rows.Scan(
			&ps.ID,
			&ps.AdvertiserID,
			&ps.CampaignID,
			&ps.Provider,
			&ps.Reference,
			&ps.Amount,
			&ps.Currency,
			&ps.Status,
			&ps.PaidAt,
			&rawMeta,
			&ps.CreatedAt,
			&ps.UpdatedAt,
			&ps.CampaignName,
			&ps.AdvertiserName,
			&ps.AdvertiserEmail,
		)
		if err != nil {
			return nil, 0, err
		}
		if len(rawMeta) > 0 {
			_ = json.Unmarshal(rawMeta, &ps.Metadata)
		}
		payments = append(payments, ps)
	}
	if err = rows.Err(); err != nil {
		return nil, 0, err
	}
	if payments == nil {
		payments = []models.AdminPaymentSummary{}
	}
	return payments, total, nil
}
