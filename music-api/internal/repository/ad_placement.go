package repository

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

type AdPlacementRepository struct {
	pool *pgxpool.Pool
}

func NewAdPlacementRepository(pool *pgxpool.Pool) *AdPlacementRepository {
	return &AdPlacementRepository{pool: pool}
}

const adPlacementColumns = `
	id,
	name,
	identifier,
	description,
	location,
	supported_formats,
	is_active,
	created_at,
	updated_at
`

func scanAdPlacement(scanner interface{ Scan(dest ...any) error }) (models.AdPlacement, error) {
	var p models.AdPlacement
	err := scanner.Scan(
		&p.ID,
		&p.Name,
		&p.Identifier,
		&p.Description,
		&p.Location,
		&p.SupportedFormats,
		&p.IsActive,
		&p.CreatedAt,
		&p.UpdatedAt,
	)
	if err != nil {
		return p, err
	}
	if p.SupportedFormats == nil {
		p.SupportedFormats = []string{}
	}
	return p, nil
}

// ListActive retrieves all currently active ad placements.
func (r *AdPlacementRepository) ListActive(ctx context.Context) ([]models.AdPlacement, error) {
	query := `
		SELECT ` + adPlacementColumns + `
		FROM ad_placements
		WHERE is_active = TRUE
		ORDER BY location ASC, name ASC
	`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var placements []models.AdPlacement
	for rows.Next() {
		p, err := scanAdPlacement(rows)
		if err != nil {
			return nil, err
		}
		placements = append(placements, p)
	}

	if err = rows.Err(); err != nil {
		return nil, err
	}
	if placements == nil {
		placements = []models.AdPlacement{}
	}
	return placements, nil
}

// ListAll retrieves all advertising placements (both active and inactive).
func (r *AdPlacementRepository) ListAll(ctx context.Context) ([]models.AdPlacement, error) {
	query := `
		SELECT ` + adPlacementColumns + `
		FROM ad_placements
		ORDER BY location ASC, name ASC
	`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var placements []models.AdPlacement
	for rows.Next() {
		p, err := scanAdPlacement(rows)
		if err != nil {
			return nil, err
		}
		placements = append(placements, p)
	}

	if err = rows.Err(); err != nil {
		return nil, err
	}
	if placements == nil {
		placements = []models.AdPlacement{}
	}
	return placements, nil
}

// GetByID retrieves a placement by its primary key ID.
func (r *AdPlacementRepository) GetByID(ctx context.Context, id int64) (*models.AdPlacement, error) {
	query := `SELECT ` + adPlacementColumns + ` FROM ad_placements WHERE id = $1`
	row := r.pool.QueryRow(ctx, query, id)
	p, err := scanAdPlacement(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdPlacementNotFound
		}
		return nil, err
	}
	return &p, nil
}

// GetByIdentifier retrieves a placement by its unique text identifier.
func (r *AdPlacementRepository) GetByIdentifier(ctx context.Context, identifier string) (*models.AdPlacement, error) {
	query := `SELECT ` + adPlacementColumns + ` FROM ad_placements WHERE identifier = $1`
	row := r.pool.QueryRow(ctx, query, identifier)
	p, err := scanAdPlacement(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdPlacementNotFound
		}
		return nil, err
	}
	return &p, nil
}

// GetByIDs retrieves multiple placements by a slice of IDs.
func (r *AdPlacementRepository) GetByIDs(ctx context.Context, ids []int64) ([]models.AdPlacement, error) {
	if len(ids) == 0 {
		return []models.AdPlacement{}, nil
	}
	query := `
		SELECT ` + adPlacementColumns + `
		FROM ad_placements
		WHERE id = ANY($1)
		ORDER BY id ASC
	`
	rows, err := r.pool.Query(ctx, query, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var placements []models.AdPlacement
	for rows.Next() {
		p, err := scanAdPlacement(rows)
		if err != nil {
			return nil, err
		}
		placements = append(placements, p)
	}

	if err = rows.Err(); err != nil {
		return nil, err
	}
	return placements, nil
}

// CountActiveForCampaign counts the active placements associated with a campaign.
func (r *AdPlacementRepository) CountActiveForCampaign(ctx context.Context, campaignID int64) (int, error) {
	query := `
		SELECT COUNT(*)
		FROM ad_campaign_placements cp
		JOIN ad_placements p ON p.id = cp.placement_id
		WHERE cp.campaign_id = $1 AND p.is_active = TRUE
	`
	var count int
	err := r.pool.QueryRow(ctx, query, campaignID).Scan(&count)
	return count, err
}
