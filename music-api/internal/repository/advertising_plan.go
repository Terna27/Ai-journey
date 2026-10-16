package repository

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

type AdvertisingPlanRepository struct {
	pool *pgxpool.Pool
}

func NewAdvertisingPlanRepository(pool *pgxpool.Pool) *AdvertisingPlanRepository {
	return &AdvertisingPlanRepository{pool: pool}
}

const advertisingPlanColumns = `
	id,
	name,
	slug,
	description,
	price_amount,
	currency,
	duration_days,
	features,
	is_active,
	created_at,
	updated_at
`

func scanAdvertisingPlan(scanner interface{ Scan(dest ...any) error }) (models.AdvertisingPlan, error) {
	var p models.AdvertisingPlan
	var rawFeatures []byte
	err := scanner.Scan(
		&p.ID,
		&p.Name,
		&p.Slug,
		&p.Description,
		&p.PriceAmount,
		&p.Currency,
		&p.DurationDays,
		&rawFeatures,
		&p.IsActive,
		&p.CreatedAt,
		&p.UpdatedAt,
	)
	if err != nil {
		return p, err
	}
	p.Features, _ = models.ParseFeaturesJSON(rawFeatures)
	if p.Features == nil {
		p.Features = []string{}
	}
	return p, nil
}

// ListActive retrieves all currently active plans ordered by price ascending.
func (r *AdvertisingPlanRepository) ListActive(ctx context.Context) ([]models.AdvertisingPlan, error) {
	query := `
		SELECT ` + advertisingPlanColumns + `
		FROM advertising_plans
		WHERE is_active = TRUE
		ORDER BY price_amount ASC, id ASC
	`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var plans []models.AdvertisingPlan
	for rows.Next() {
		p, err := scanAdvertisingPlan(rows)
		if err != nil {
			return nil, err
		}
		plans = append(plans, p)
	}

	if err = rows.Err(); err != nil {
		return nil, err
	}
	if plans == nil {
		plans = []models.AdvertisingPlan{}
	}
	return plans, nil
}

// ListAll retrieves all advertising plans (both active and inactive) ordered by price ascending.
func (r *AdvertisingPlanRepository) ListAll(ctx context.Context) ([]models.AdvertisingPlan, error) {
	query := `
		SELECT ` + advertisingPlanColumns + `
		FROM advertising_plans
		ORDER BY price_amount ASC, id ASC
	`
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var plans []models.AdvertisingPlan
	for rows.Next() {
		p, err := scanAdvertisingPlan(rows)
		if err != nil {
			return nil, err
		}
		plans = append(plans, p)
	}

	if err = rows.Err(); err != nil {
		return nil, err
	}
	if plans == nil {
		plans = []models.AdvertisingPlan{}
	}
	return plans, nil
}

// GetByID retrieves a single plan by its ID.
func (r *AdvertisingPlanRepository) GetByID(ctx context.Context, id int64) (*models.AdvertisingPlan, error) {
	query := `SELECT ` + advertisingPlanColumns + ` FROM advertising_plans WHERE id = $1`
	row := r.pool.QueryRow(ctx, query, id)
	p, err := scanAdvertisingPlan(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdvertisingPlanNotFound
		}
		return nil, err
	}
	return &p, nil
}

// GetBySlug retrieves a plan by its unique slug identifier.
func (r *AdvertisingPlanRepository) GetBySlug(ctx context.Context, slug string) (*models.AdvertisingPlan, error) {
	query := `SELECT ` + advertisingPlanColumns + ` FROM advertising_plans WHERE slug = $1`
	row := r.pool.QueryRow(ctx, query, slug)
	p, err := scanAdvertisingPlan(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdvertisingPlanNotFound
		}
		return nil, err
	}
	return &p, nil
}
