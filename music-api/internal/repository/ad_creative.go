package repository

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

type AdCreativeRepository struct {
	pool *pgxpool.Pool
}

func NewAdCreativeRepository(pool *pgxpool.Pool) *AdCreativeRepository {
	return &AdCreativeRepository{pool: pool}
}

const adCreativeColumns = `
	id,
	campaign_id,
	name,
	media_type,
	mime_type,
	r2_key,
	r2_bucket,
	public_url,
	file_size_bytes,
	width,
	height,
	duration_seconds,
	destination_url,
	moderation_status,
	moderation_reason,
	moderated_at,
	moderated_by_user_id,
	created_at,
	updated_at
`

func scanAdCreative(scanner interface{ Scan(dest ...any) error }) (models.AdCreative, error) {
	var c models.AdCreative
	err := scanner.Scan(
		&c.ID,
		&c.CampaignID,
		&c.Name,
		&c.MediaType,
		&c.MIMEType,
		&c.R2Key,
		&c.R2Bucket,
		&c.PublicURL,
		&c.FileSizeBytes,
		&c.Width,
		&c.Height,
		&c.DurationSeconds,
		&c.DestinationURL,
		&c.ModerationStatus,
		&c.ModerationReason,
		&c.ModeratedAt,
		&c.ModeratedByUserID,
		&c.CreatedAt,
		&c.UpdatedAt,
	)
	return c, err
}

// Create inserts a new creative record associated with a campaign.
func (r *AdCreativeRepository) Create(ctx context.Context, creative *models.AdCreative) (*models.AdCreative, error) {
	query := `
		INSERT INTO ad_creatives (
			campaign_id, name, media_type, mime_type, r2_key,
			r2_bucket, public_url, file_size_bytes, width, height,
			duration_seconds, destination_url, moderation_status
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
		RETURNING ` + adCreativeColumns

	status := creative.ModerationStatus
	if status == "" {
		status = models.ModerationPending
	}

	row := r.pool.QueryRow(
		ctx,
		query,
		creative.CampaignID,
		creative.Name,
		creative.MediaType,
		creative.MIMEType,
		creative.R2Key,
		creative.R2Bucket,
		creative.PublicURL,
		creative.FileSizeBytes,
		creative.Width,
		creative.Height,
		creative.DurationSeconds,
		creative.DestinationURL,
		status,
	)

	created, err := scanAdCreative(row)
	if err != nil {
		return nil, err
	}
	return &created, nil
}

// GetByID retrieves a creative by its ID.
func (r *AdCreativeRepository) GetByID(ctx context.Context, id int64) (*models.AdCreative, error) {
	query := `SELECT ` + adCreativeColumns + ` FROM ad_creatives WHERE id = $1`
	row := r.pool.QueryRow(ctx, query, id)
	c, err := scanAdCreative(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdCreativeNotFound
		}
		return nil, err
	}
	return &c, nil
}

// ListByCampaignID retrieves all creatives belonging to a campaign.
func (r *AdCreativeRepository) ListByCampaignID(ctx context.Context, campaignID int64) ([]models.AdCreative, error) {
	query := `
		SELECT ` + adCreativeColumns + `
		FROM ad_creatives
		WHERE campaign_id = $1
		ORDER BY created_at ASC
	`
	rows, err := r.pool.Query(ctx, query, campaignID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var creatives []models.AdCreative
	for rows.Next() {
		c, err := scanAdCreative(rows)
		if err != nil {
			return nil, err
		}
		creatives = append(creatives, c)
	}

	if err = rows.Err(); err != nil {
		return nil, err
	}
	if creatives == nil {
		creatives = []models.AdCreative{}
	}
	return creatives, nil
}

// Update modifies permitted creative fields (name, destination_url).
func (r *AdCreativeRepository) Update(
	ctx context.Context,
	id int64,
	campaignID int64,
	input models.UpdateCreativeInput,
) (*models.AdCreative, error) {
	current, err := r.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if current.CampaignID != campaignID {
		return nil, ErrAdCreativeNotFound
	}

	newName := current.Name
	if input.Name != nil && len(*input.Name) > 0 {
		newName = *input.Name
	}
	newDestURL := current.DestinationURL
	if input.DestinationURL != nil && len(*input.DestinationURL) > 0 {
		newDestURL = *input.DestinationURL
	}

	query := `
		UPDATE ad_creatives
		SET name = $1,
		    destination_url = $2,
		    updated_at = NOW()
		WHERE id = $3 AND campaign_id = $4
		RETURNING ` + adCreativeColumns

	row := r.pool.QueryRow(ctx, query, newName, newDestURL, id, campaignID)
	updated, err := scanAdCreative(row)
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

// Delete removes a creative from a campaign.
func (r *AdCreativeRepository) Delete(ctx context.Context, id int64, campaignID int64) error {
	query := `DELETE FROM ad_creatives WHERE id = $1 AND campaign_id = $2`
	tag, err := r.pool.Exec(ctx, query, id, campaignID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrAdCreativeNotFound
	}
	return nil
}

// CountApprovedForCampaign returns the count of approved creatives for a campaign.
func (r *AdCreativeRepository) CountApprovedForCampaign(ctx context.Context, campaignID int64) (int, error) {
	query := `
		SELECT COUNT(*)
		FROM ad_creatives
		WHERE campaign_id = $1 AND moderation_status = $2
	`
	var count int
	err := r.pool.QueryRow(ctx, query, campaignID, models.ModerationApproved).Scan(&count)
	return count, err
}
