package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

var (
	ErrAdPlacementInactive = errors.New("ad placement is inactive or not found")
	ErrDuplicateAdEvent    = errors.New("duplicate ad event ignored")
)

type AdDeliveryRepository struct {
	pool *pgxpool.Pool
}

func NewAdDeliveryRepository(pool *pgxpool.Pool) *AdDeliveryRepository {
	return &AdDeliveryRepository{pool: pool}
}

// GetEligibleAds retrieves approved creatives from active campaigns for a specific placement.
// Enforces:
// 1. Placement exists, matches identifier, and is_active = true.
// 2. Campaign is active (status = 'active') and not soft-deleted.
// 3. Current time is within campaign schedule (start_date <= NOW and end_date >= NOW).
// 4. Advertiser account is active (status = 'active').
// 5. Creative moderation_status = 'approved'.
// 6. Creative media_type is format-compatible with placement supported_formats.
// 7. Funding eligibility:
//    - payment_exempt = true (super-admin exemption)
//    - OR verified payments total (status = 'paid' for current domain) >= campaign required budget.
// 8. Excludes specified campaign IDs to support pagination without duplicates.
func (r *AdDeliveryRepository) GetEligibleAds(
	ctx context.Context,
	placement string,
	domain string,
	excludeCampaignIDs []int64,
	limit int,
) ([]models.AdDeliveryItem, error) {
	if limit <= 0 {
		limit = 1
	}
	if limit > 20 {
		limit = 20
	}

	cleanPlacement := strings.TrimSpace(placement)
	if cleanPlacement == "" {
		return nil, errors.New("placement identifier is required")
	}

	query := `
		SELECT
			c.id AS campaign_id,
			cr.id AS creative_id,
			p.id AS placement_id,
			p.identifier AS placement,
			cr.name,
			cr.media_type,
			cr.mime_type,
			cr.public_url AS media_url,
			cr.width,
			cr.height,
			cr.duration_seconds,
			cr.destination_url,
			COALESCE(NULLIF(TRIM(a.display_name), ''), a.company_name, 'Sponsored') AS advertiser_name
		FROM ad_campaigns c
		JOIN advertisers a ON c.advertiser_id = a.id
		JOIN ad_campaign_placements cp ON cp.campaign_id = c.id
		JOIN ad_placements p ON p.id = cp.placement_id
		JOIN ad_creatives cr ON cr.campaign_id = c.id
		WHERE c.deleted_at IS NULL
		  AND c.status = 'active'
		  AND p.identifier = $1
		  AND p.is_active = TRUE
		  AND a.status = 'active'
		  AND cr.moderation_status = 'approved'
		  AND cr.media_type = ANY(p.supported_formats)
		  AND (c.start_date IS NULL OR c.start_date <= NOW())
		  AND (c.end_date IS NULL OR c.end_date >= NOW())
		  AND (
		      c.payment_exempt = TRUE
		      OR (
		          SELECT COALESCE(SUM(amount), 0)
		          FROM ad_payments
		          WHERE campaign_id = c.id
		            AND status = 'paid'
		            AND (metadata->>'domain' = $2 OR (metadata->>'domain' IS NULL AND $2 = 'test'))
		      ) >= CASE
		              WHEN c.plan_snapshot->>'price_amount' IS NOT NULL AND (c.plan_snapshot->>'price_amount')::bigint > 0
		              THEN (c.plan_snapshot->>'price_amount')::bigint
		              ELSE c.budget_amount
		           END
		  )
		  AND ($3::bigint[] IS NULL OR NOT (c.id = ANY($3)))
		ORDER BY RANDOM()
		LIMIT $4
	`

	rows, err := r.pool.Query(ctx, query, cleanPlacement, domain, excludeCampaignIDs, limit)
	if err != nil {
		return nil, fmt.Errorf("failed to query eligible ads: %w", err)
	}
	defer rows.Close()

	var items []models.AdDeliveryItem
	for rows.Next() {
		var item models.AdDeliveryItem
		err := rows.Scan(
			&item.CampaignID,
			&item.CreativeID,
			&item.PlacementID,
			&item.Placement,
			&item.Name,
			&item.MediaType,
			&item.MIMEType,
			&item.MediaURL,
			&item.Width,
			&item.Height,
			&item.DurationSeconds,
			&item.DestinationURL,
			&item.AdvertiserName,
		)
		if err != nil {
			return nil, fmt.Errorf("failed to scan ad delivery item: %w", err)
		}
		item.AdID = fmt.Sprintf("ad_%d_%d", item.CampaignID, item.CreativeID)
		items = append(items, item)
	}

	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("error iterating ad delivery items: %w", err)
	}

	if items == nil {
		items = []models.AdDeliveryItem{}
	}

	return items, nil
}

// RecordEvent records an impression or click event into ad_delivery_events with idempotency protection.
func (r *AdDeliveryRepository) RecordEvent(
	ctx context.Context,
	input models.AdDeliveryEventInput,
	userID *int64,
) error {
	var placementID *int64 = input.PlacementID
	if placementID == nil && strings.TrimSpace(input.Placement) != "" {
		var id int64
		err := r.pool.QueryRow(ctx, `SELECT id FROM ad_placements WHERE identifier = $1`, strings.TrimSpace(input.Placement)).Scan(&id)
		if err == nil {
			placementID = &id
		}
	}

	metadata := input.Metadata
	if metadata == nil {
		metadata = make(map[string]any)
	}
	if input.VisibilityPercentage != nil {
		metadata["visibility_percentage"] = *input.VisibilityPercentage
	}
	if input.DurationMS != nil {
		metadata["duration_ms"] = *input.DurationMS
	}
	if input.Placement != "" {
		metadata["placement"] = input.Placement
	}

	metaBytes, err := json.Marshal(metadata)
	if err != nil {
		metaBytes = []byte("{}")
	}

	query := `
		INSERT INTO ad_delivery_events (
			campaign_id, creative_id, placement_id, event_type,
			session_id, idempotency_key, user_id, metadata, created_at
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
		ON CONFLICT (idempotency_key) DO NOTHING
	`

	res, err := r.pool.Exec(
		ctx,
		query,
		input.CampaignID,
		input.CreativeID,
		placementID,
		input.EventType,
		input.SessionID,
		input.IdempotencyKey,
		userID,
		string(metaBytes),
	)
	if err != nil {
		return fmt.Errorf("failed to insert ad delivery event: %w", err)
	}

	if res.RowsAffected() == 0 {
		return ErrDuplicateAdEvent
	}

	return nil
}

// GetPlacementByIdentifier looks up an ad placement by its slug identifier.
func (r *AdDeliveryRepository) GetPlacementByIdentifier(ctx context.Context, identifier string) (*models.AdPlacement, error) {
	query := `SELECT id, name, identifier, description, location, supported_formats, is_active, created_at, updated_at FROM ad_placements WHERE identifier = $1`
	var p models.AdPlacement
	err := r.pool.QueryRow(ctx, query, strings.TrimSpace(identifier)).Scan(
		&p.ID, &p.Name, &p.Identifier, &p.Description, &p.Location, &p.SupportedFormats, &p.IsActive, &p.CreatedAt, &p.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdPlacementInactive
		}
		return nil, err
	}
	return &p, nil
}
