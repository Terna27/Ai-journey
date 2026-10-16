package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

type AdCampaignRepository struct {
	pool *pgxpool.Pool
}

func NewAdCampaignRepository(pool *pgxpool.Pool) *AdCampaignRepository {
	return &AdCampaignRepository{pool: pool}
}

const adCampaignColumns = `
	id,
	advertiser_id,
	plan_id,
	name,
	objective,
	budget_amount,
	currency,
	start_date,
	end_date,
	status,
	rejection_reason,
	plan_snapshot,
	created_at,
	updated_at,
	deleted_at,
 payment_exempt
`

func scanAdCampaign(scanner interface{ Scan(dest ...any) error }) (models.AdCampaign, error) {
	var c models.AdCampaign
	var rawSnapshot []byte
	err := scanner.Scan(
		&c.ID,
		&c.AdvertiserID,
		&c.PlanID,
		&c.Name,
		&c.Objective,
		&c.BudgetAmount,
		&c.Currency,
		&c.StartDate,
		&c.EndDate,
		&c.Status,
		&c.RejectionReason,
		&rawSnapshot,
		&c.CreatedAt,
		&c.UpdatedAt,
		&c.DeletedAt,
		&c.PaymentExempt,
	)
	if err != nil {
		return c, err
	}

	if len(rawSnapshot) > 0 && string(rawSnapshot) != "{}" && string(rawSnapshot) != "null" {
		var snapshot models.PlanSnapshot
		if jsonErr := json.Unmarshal(rawSnapshot, &snapshot); jsonErr == nil {
			c.PlanSnapshot = &snapshot
		}
	}
	return c, nil
}

// Create inserts a new campaign and associates requested placements inside a transaction.
func (r *AdCampaignRepository) Create(ctx context.Context, campaign *models.AdCampaign, placementIDs []int64) (*models.AdCampaign, error) {
	return r.CreateForUser(ctx, campaign, placementIDs, 0)
}

// Exemption decisions use the authenticated actor and current database role, never client input.
func (r *AdCampaignRepository) CreateForUser(ctx context.Context, campaign *models.AdCampaign, placementIDs []int64, actor int) (*models.AdCampaign, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	if campaign.BudgetAmount <= 0 {
		return nil, fmt.Errorf("%w: budget amount must be positive", ErrInvalidInput)
	}
	if campaign.StartDate != nil && campaign.EndDate != nil && !campaign.EndDate.After(*campaign.StartDate) {
		return nil, fmt.Errorf("%w: end date must be after start date", ErrInvalidDateRange)
	}

	var exempt bool
	if actor > 0 {
		if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM users u JOIN advertisers a ON a.user_id=u.id WHERE u.id=$1 AND u.platform_role='SUPER_ADMIN' AND a.id=$2)`, actor, campaign.AdvertiserID).Scan(&exempt); err != nil {
			return nil, err
		}
	}
	var exemptionActor any
	if exempt {
		exemptionActor = actor
	}
	var snapshotBytes []byte
	if campaign.PlanSnapshot != nil {
		snapshotBytes, err = json.Marshal(campaign.PlanSnapshot)
		if err != nil {
			return nil, fmt.Errorf("failed to serialize plan snapshot: %w", err)
		}
	} else {
		snapshotBytes = []byte("{}")
	}

	query := `
		INSERT INTO ad_campaigns (
			advertiser_id, plan_id, name, objective,
			budget_amount, currency, start_date, end_date,
			status, plan_snapshot, payment_exempt, payment_exempt_by, payment_exempt_at
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10,$11,$12,CASE WHEN $11 THEN NOW() ELSE NULL END)
		RETURNING ` + adCampaignColumns

	status := campaign.Status
	if status == "" {
		status = models.CampaignStatusDraft
	}
	currency := campaign.Currency
	if currency == "" {
		currency = "NGN"
	}

	row := tx.QueryRow(
		ctx,
		query,
		campaign.AdvertiserID,
		campaign.PlanID,
		campaign.Name,
		campaign.Objective,
		campaign.BudgetAmount,
		currency,
		campaign.StartDate,
		campaign.EndDate,
		status,
		string(snapshotBytes),
		exempt, exemptionActor,
	)

	created, err := scanAdCampaign(row)
	if err != nil {
		return nil, err
	}

	if exempt {
		if err = insertAuditEntry(ctx, tx, AuditEntry{ActorUserID: actor, Action: "AD_CAMPAIGN_PAYMENT_EXEMPT", TargetType: "AD_CAMPAIGN", TargetID: fmt.Sprint(created.ID), Metadata: map[string]string{"reason": "super_admin_own_campaign", "revenue": "0"}}); err != nil {
			return nil, err
		}
	}
	// Insert campaign placement associations
	if len(placementIDs) > 0 {
		for _, pID := range placementIDs {
			_, err = tx.Exec(
				ctx,
				`INSERT INTO ad_campaign_placements (campaign_id, placement_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
				created.ID,
				pID,
			)
			if err != nil {
				return nil, fmt.Errorf("failed to attach placement %d: %w", pID, err)
			}
		}
	}

	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}

	return &created, nil
}

// GetByID retrieves a campaign along with its associated placements and creatives.
func (r *AdCampaignRepository) GetByID(ctx context.Context, id int64) (*models.AdCampaignWithDetails, error) {
	query := `
		SELECT ` + adCampaignColumns + `
		FROM ad_campaigns
		WHERE id = $1 AND deleted_at IS NULL
	`
	row := r.pool.QueryRow(ctx, query, id)
	campaign, err := scanAdCampaign(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdCampaignNotFound
		}
		return nil, err
	}

	// Fetch placements
	placementQuery := `
		SELECT p.id, p.name, p.identifier, p.description, p.location,
		       p.supported_formats, p.is_active, p.created_at, p.updated_at
		FROM ad_placements p
		JOIN ad_campaign_placements cp ON cp.placement_id = p.id
		WHERE cp.campaign_id = $1
		ORDER BY p.name ASC
	`
	pRows, err := r.pool.Query(ctx, placementQuery, id)
	if err != nil {
		return nil, err
	}
	defer pRows.Close()

	var placements []models.AdPlacement
	for pRows.Next() {
		p, err := scanAdPlacement(pRows)
		if err != nil {
			return nil, err
		}
		placements = append(placements, p)
	}
	if err = pRows.Err(); err != nil {
		return nil, err
	}
	if placements == nil {
		placements = []models.AdPlacement{}
	}

	// Fetch creatives
	creativeQuery := `
		SELECT id, campaign_id, name, media_type, mime_type, r2_key,
		       r2_bucket, public_url, file_size_bytes, width, height,
		       duration_seconds, destination_url, moderation_status,
		       moderation_reason, moderated_at, moderated_by_user_id,
		       created_at, updated_at
		FROM ad_creatives
		WHERE campaign_id = $1
		ORDER BY created_at ASC
	`
	cRows, err := r.pool.Query(ctx, creativeQuery, id)
	if err != nil {
		return nil, err
	}
	defer cRows.Close()

	var creatives []models.AdCreative
	for cRows.Next() {
		c, err := scanAdCreative(cRows)
		if err != nil {
			return nil, err
		}
		creatives = append(creatives, c)
	}
	if err = cRows.Err(); err != nil {
		return nil, err
	}
	if creatives == nil {
		creatives = []models.AdCreative{}
	}

	return &models.AdCampaignWithDetails{
		AdCampaign: campaign,
		Placements: placements,
		Creatives:  creatives,
	}, nil
}

// ListByAdvertiserID retrieves non-deleted campaigns for a given advertiser.
func (r *AdCampaignRepository) ListByAdvertiserID(ctx context.Context, advertiserID int64) ([]models.AdCampaign, error) {
	query := `
		SELECT ` + adCampaignColumns + `
		FROM ad_campaigns
		WHERE advertiser_id = $1 AND deleted_at IS NULL
		ORDER BY created_at DESC
	`
	rows, err := r.pool.Query(ctx, query, advertiserID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var campaigns []models.AdCampaign
	for rows.Next() {
		c, err := scanAdCampaign(rows)
		if err != nil {
			return nil, err
		}
		campaigns = append(campaigns, c)
	}

	if err = rows.Err(); err != nil {
		return nil, err
	}
	if campaigns == nil {
		campaigns = []models.AdCampaign{}
	}
	return campaigns, nil
}

// UpdatePermitted updates allowed fields of an eligible campaign under concurrency locks.
func (r *AdCampaignRepository) UpdatePermitted(
	ctx context.Context,
	id int64,
	advertiserID int64,
	input models.UpdateCampaignInput,
) (*models.AdCampaign, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	// Lock the campaign row for update
	lockQuery := `
		SELECT ` + adCampaignColumns + `
		FROM ad_campaigns
		WHERE id = $1 AND advertiser_id = $2 AND deleted_at IS NULL
		FOR UPDATE
	`
	row := tx.QueryRow(ctx, lockQuery, id, advertiserID)
	current, err := scanAdCampaign(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdCampaignNotFound
		}
		return nil, err
	}

	// Status transitions (e.g. pause/resume) can be performed if permitted by CanAdvertiserTransitionTo.
	// Metadata updates (name, objective, dates, budget) require CanBeUpdated.
	isMetadataUpdate := (input.Name != nil && *input.Name != current.Name) ||
		(input.Objective != nil && *input.Objective != current.Objective) ||
		(input.BudgetAmount != nil && *input.BudgetAmount != current.BudgetAmount) ||
		(input.StartDate != nil) || (input.EndDate != nil)

	if isMetadataUpdate && !current.CanBeUpdated() {
		return nil, ErrCampaignNotEligibleUpdate
	}

	if !isMetadataUpdate && (input.Status == nil || *input.Status == "") && !current.CanBeUpdated() {
		return nil, ErrCampaignNotEligibleUpdate
	}

	// Validate status transition if requested
	newStatus := current.Status
	if input.Status != nil && *input.Status != "" {
		if !current.CanAdvertiserTransitionTo(*input.Status) {
			return nil, fmt.Errorf("%w: advertiser cannot transition from %s to %s",
				ErrInvalidStatusTransition, current.Status, *input.Status)
		}
		newStatus = *input.Status
	}

	newName := current.Name
	if input.Name != nil && len(*input.Name) > 0 {
		newName = *input.Name
	}

	newObjective := current.Objective
	if input.Objective != nil && models.IsValidCampaignObjective(*input.Objective) {
		newObjective = *input.Objective
	}

	newStartDate := current.StartDate
	if input.StartDate != nil {
		newStartDate = input.StartDate
	}

	newEndDate := current.EndDate
	if input.EndDate != nil {
		newEndDate = input.EndDate
	}

	if newStartDate != nil && newEndDate != nil && !newEndDate.After(*newStartDate) {
		return nil, ErrInvalidDateRange
	}

	newBudget := current.BudgetAmount
	if input.BudgetAmount != nil && *input.BudgetAmount > 0 {
		newBudget = *input.BudgetAmount
	}

	updateQuery := `
		UPDATE ad_campaigns
		SET name = $1,
		    objective = $2,
		    budget_amount = $3,
		    start_date = $4,
		    end_date = $5,
		    status = $6,
		    updated_at = NOW()
		WHERE id = $7
		RETURNING ` + adCampaignColumns

	updateRow := tx.QueryRow(
		ctx,
		updateQuery,
		newName,
		newObjective,
		newBudget,
		newStartDate,
		newEndDate,
		newStatus,
		id,
	)

	updated, err := scanAdCampaign(updateRow)
	if err != nil {
		return nil, err
	}

	// Update placements if provided and campaign is in draft
	if input.PlacementIDs != nil && current.Status == models.CampaignStatusDraft {
		_, err = tx.Exec(ctx, `DELETE FROM ad_campaign_placements WHERE campaign_id = $1`, id)
		if err != nil {
			return nil, err
		}
		for _, pID := range input.PlacementIDs {
			_, err = tx.Exec(
				ctx,
				`INSERT INTO ad_campaign_placements (campaign_id, placement_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
				id,
				pID,
			)
			if err != nil {
				return nil, err
			}
		}
	}

	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}

	return &updated, nil
}

// DeleteDraftOrSoftDelete implements the campaign deletion policy:
// 1. If campaign is in 'draft' and has no payments, it is hard-deleted.
// 2. Otherwise (has payments or is non-draft), it is soft-deleted (deleted_at = NOW(), status = 'archived').
func (r *AdCampaignRepository) DeleteDraftOrSoftDelete(
	ctx context.Context,
	id int64,
	advertiserID int64,
) (deleted bool, softDeleted bool, err error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return false, false, err
	}
	defer tx.Rollback(ctx)

	lockQuery := `
		SELECT ` + adCampaignColumns + `
		FROM ad_campaigns
		WHERE id = $1 AND advertiser_id = $2 AND deleted_at IS NULL
		FOR UPDATE
	`
	row := tx.QueryRow(ctx, lockQuery, id, advertiserID)
	current, err := scanAdCampaign(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return false, false, ErrAdCampaignNotFound
		}
		return false, false, err
	}

	var paymentCount int
	err = tx.QueryRow(ctx, `SELECT COUNT(*) FROM ad_payments WHERE campaign_id = $1`, id).Scan(&paymentCount)
	if err != nil {
		return false, false, err
	}

	if current.CanBeDraftDeleted() && paymentCount == 0 {
		// Hard delete draft campaign and related associations
		_, err = tx.Exec(ctx, `DELETE FROM ad_campaign_placements WHERE campaign_id = $1`, id)
		if err != nil {
			return false, false, err
		}
		_, err = tx.Exec(ctx, `DELETE FROM ad_creatives WHERE campaign_id = $1`, id)
		if err != nil {
			return false, false, err
		}
		_, err = tx.Exec(ctx, `DELETE FROM ad_campaigns WHERE id = $1`, id)
		if err != nil {
			return false, false, err
		}
		if err = tx.Commit(ctx); err != nil {
			return false, false, err
		}
		return true, false, nil
	}

	// Soft delete: set deleted_at and transition to archived
	softDeleteQuery := `
		UPDATE ad_campaigns
		SET deleted_at = NOW(),
		    status = $1,
		    updated_at = NOW()
		WHERE id = $2
	`
	_, err = tx.Exec(ctx, softDeleteQuery, models.CampaignStatusArchived, id)
	if err != nil {
		return false, false, err
	}

	if err = tx.Commit(ctx); err != nil {
		return false, false, err
	}

	return false, true, nil
}

// Activate transitions an approved or paused campaign to active under transactional concurrency locks.
// It handles idempotent calls safely (if already active, returns current campaign without error)
// and records an audit log entry.
func (r *AdCampaignRepository) Activate(
	ctx context.Context,
	id int64,
	advertiserID int64,
	actorUserID int,
) (*models.AdCampaign, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	lockQuery := `
		SELECT ` + adCampaignColumns + `
		FROM ad_campaigns
		WHERE id = $1 AND advertiser_id = $2 AND deleted_at IS NULL
		FOR UPDATE
	`
	row := tx.QueryRow(ctx, lockQuery, id, advertiserID)
	current, err := scanAdCampaign(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdCampaignNotFound
		}
		return nil, err
	}

	// Idempotent: if already active, return cleanly
	if current.Status == models.CampaignStatusActive {
		return &current, nil
	}

	// Validate status transition
	switch current.Status {
	case models.CampaignStatusDraft:
		return nil, fmt.Errorf("%w: campaign is in draft status and must be submitted for review and approved before activation", ErrInvalidStatusTransition)
	case models.CampaignStatusPendingReview:
		return nil, fmt.Errorf("%w: campaign is pending review and must be approved by an administrator before activation", ErrInvalidStatusTransition)
	case models.CampaignStatusRejected:
		return nil, fmt.Errorf("%w: campaign was rejected and cannot be activated directly; please revise and resubmit for review", ErrInvalidStatusTransition)
	case models.CampaignStatusApproved, models.CampaignStatusPaused:
		// Eligible transitions
	default:
		return nil, fmt.Errorf("%w: cannot transition from status '%s' to active", ErrInvalidStatusTransition, current.Status)
	}

	updateQuery := `
		UPDATE ad_campaigns
		SET status = $3,
		    rejection_reason = NULL,
		    updated_at = NOW()
		WHERE id = $1 AND advertiser_id = $2
		RETURNING ` + adCampaignColumns
	updateRow := tx.QueryRow(ctx, updateQuery, id, advertiserID, models.CampaignStatusActive)
	updated, err := scanAdCampaign(updateRow)
	if err != nil {
		return nil, err
	}

	if actorUserID > 0 {
		auditErr := insertAuditEntry(ctx, tx, AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionAdCampaignActivate,
			TargetType:  AuditTargetAdCampaign,
			TargetID:    strconv.FormatInt(id, 10),
			Metadata: map[string]string{
				"previous_status": current.Status,
				"new_status":      models.CampaignStatusActive,
				"name":            updated.Name,
				"advertiser_id":   strconv.FormatInt(advertiserID, 10),
			},
		})
		if auditErr != nil {
			return nil, fmt.Errorf("failed to write audit log: %w", auditErr)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return nil, err
	}

	return &updated, nil
}
