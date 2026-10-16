package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"sync"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

type AdvertisingPlanRepository struct {
	pool *pgxpool.Pool

	columnsMu     sync.RWMutex
	checkedCols   bool
	hasExtColumns bool
}

func NewAdvertisingPlanRepository(pool *pgxpool.Pool) *AdvertisingPlanRepository {
	return &AdvertisingPlanRepository{pool: pool}
}

func (r *AdvertisingPlanRepository) hasExtendedColumns(ctx context.Context) bool {
	r.columnsMu.RLock()
	if r.checkedCols {
		val := r.hasExtColumns
		r.columnsMu.RUnlock()
		return val
	}
	r.columnsMu.RUnlock()

	r.columnsMu.Lock()
	defer r.columnsMu.Unlock()
	if r.checkedCols {
		return r.hasExtColumns
	}

	var exists bool
	err := r.pool.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM information_schema.columns
			WHERE table_name = 'advertising_plans' AND column_name = 'is_featured'
		)
	`).Scan(&exists)
	if err == nil && exists {
		r.hasExtColumns = true
		r.checkedCols = true
		return true
	}
	// If false, keep false but don't lock forever in case migration is run
	return false
}

func (r *AdvertisingPlanRepository) selectColumns(ctx context.Context) (string, string) {
	if r.hasExtendedColumns(ctx) {
		cols := `
			id,
			name,
			slug,
			description,
			price_amount,
			currency,
			duration_days,
			features,
			is_active,
			is_featured,
			sort_order,
			created_at,
			updated_at
		`
		order := `ORDER BY sort_order ASC, price_amount ASC, id ASC`
		return cols, order
	}

	cols := `
		id,
		name,
		slug,
		description,
		price_amount,
		currency,
		duration_days,
		features,
		is_active,
		FALSE AS is_featured,
		0 AS sort_order,
		created_at,
		updated_at
	`
	order := `ORDER BY price_amount ASC, id ASC`
	return cols, order
}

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
		&p.IsFeatured,
		&p.SortOrder,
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

// ListActive retrieves all currently active plans ordered by sort_order and price.
func (r *AdvertisingPlanRepository) ListActive(ctx context.Context) ([]models.AdvertisingPlan, error) {
	cols, order := r.selectColumns(ctx)
	query := `
		SELECT ` + cols + `
		FROM advertising_plans
		WHERE is_active = TRUE
		` + order + `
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

// ListAll retrieves all advertising plans (both active and inactive) ordered by sort_order and price.
func (r *AdvertisingPlanRepository) ListAll(ctx context.Context) ([]models.AdvertisingPlan, error) {
	cols, order := r.selectColumns(ctx)
	query := `
		SELECT ` + cols + `
		FROM advertising_plans
		` + order + `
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
	cols, _ := r.selectColumns(ctx)
	query := `SELECT ` + cols + ` FROM advertising_plans WHERE id = $1`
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
	cols, _ := r.selectColumns(ctx)
	query := `SELECT ` + cols + ` FROM advertising_plans WHERE slug = $1`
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

// Create inserts a new advertising plan and records the audit log in the same transaction.
func (r *AdvertisingPlanRepository) Create(ctx context.Context, plan *models.AdvertisingPlan, actorUserID int) (*models.AdvertisingPlan, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	featJSON, err := json.Marshal(plan.Features)
	if err != nil {
		return nil, fmt.Errorf("failed to encode features: %w", err)
	}

	hasExt := r.hasExtendedColumns(ctx)
	var query string
	var row pgx.Row

	if hasExt {
		query = `
			INSERT INTO advertising_plans (
				name, slug, description, price_amount, currency,
				duration_days, features, is_active, is_featured, sort_order
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
			RETURNING
				id, name, slug, description, price_amount, currency,
				duration_days, features, is_active, is_featured, sort_order,
				created_at, updated_at
		`
		row = tx.QueryRow(ctx, query,
			plan.Name, plan.Slug, plan.Description, plan.PriceAmount, plan.Currency,
			plan.DurationDays, featJSON, plan.IsActive, plan.IsFeatured, plan.SortOrder,
		)
	} else {
		query = `
			INSERT INTO advertising_plans (
				name, slug, description, price_amount, currency,
				duration_days, features, is_active
			)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
			RETURNING
				id, name, slug, description, price_amount, currency,
				duration_days, features, is_active, FALSE AS is_featured, 0 AS sort_order,
				created_at, updated_at
		`
		row = tx.QueryRow(ctx, query,
			plan.Name, plan.Slug, plan.Description, plan.PriceAmount, plan.Currency,
			plan.DurationDays, featJSON, plan.IsActive,
		)
	}

	created, err := scanAdvertisingPlan(row)
	if err != nil {
		return nil, err
	}

	// Insert audit entry inside the same transaction
	if actorUserID > 0 {
		auditErr := insertAuditEntry(ctx, tx, AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionAdPlanCreate,
			TargetType:  AuditTargetAdPlan,
			TargetID:    strconv.FormatInt(created.ID, 10),
			Metadata: map[string]string{
				"name":         created.Name,
				"slug":         created.Slug,
				"price_amount": strconv.FormatInt(created.PriceAmount, 10),
				"currency":     created.Currency,
			},
		})
		if auditErr != nil {
			return nil, fmt.Errorf("failed to write audit log: %w", auditErr)
		}
	}

	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}
	return &created, nil
}

// Update modifies an existing plan and writes to audit_log in the same transaction.
func (r *AdvertisingPlanRepository) Update(ctx context.Context, plan *models.AdvertisingPlan, actorUserID int) (*models.AdvertisingPlan, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	featJSON, err := json.Marshal(plan.Features)
	if err != nil {
		return nil, fmt.Errorf("failed to encode features: %w", err)
	}

	hasExt := r.hasExtendedColumns(ctx)
	var query string
	var row pgx.Row

	if hasExt {
		query = `
			UPDATE advertising_plans
			SET name = $2,
			    description = $3,
			    price_amount = $4,
			    duration_days = $5,
			    features = $6,
			    is_active = $7,
			    is_featured = $8,
			    sort_order = $9,
			    updated_at = NOW()
			WHERE id = $1
			RETURNING
				id, name, slug, description, price_amount, currency,
				duration_days, features, is_active, is_featured, sort_order,
				created_at, updated_at
		`
		row = tx.QueryRow(ctx, query,
			plan.ID, plan.Name, plan.Description, plan.PriceAmount,
			plan.DurationDays, featJSON, plan.IsActive, plan.IsFeatured, plan.SortOrder,
		)
	} else {
		query = `
			UPDATE advertising_plans
			SET name = $2,
			    description = $3,
			    price_amount = $4,
			    duration_days = $5,
			    features = $6,
			    is_active = $7,
			    updated_at = NOW()
			WHERE id = $1
			RETURNING
				id, name, slug, description, price_amount, currency,
				duration_days, features, is_active, FALSE AS is_featured, 0 AS sort_order,
				created_at, updated_at
		`
		row = tx.QueryRow(ctx, query,
			plan.ID, plan.Name, plan.Description, plan.PriceAmount,
			plan.DurationDays, featJSON, plan.IsActive,
		)
	}

	updated, err := scanAdvertisingPlan(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdvertisingPlanNotFound
		}
		return nil, err
	}

	if actorUserID > 0 {
		auditErr := insertAuditEntry(ctx, tx, AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionAdPlanUpdate,
			TargetType:  AuditTargetAdPlan,
			TargetID:    strconv.FormatInt(updated.ID, 10),
			Metadata: map[string]string{
				"name":         updated.Name,
				"price_amount": strconv.FormatInt(updated.PriceAmount, 10),
				"is_active":    strconv.FormatBool(updated.IsActive),
				"is_featured":  strconv.FormatBool(updated.IsFeatured),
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

// SetActive activates or deactivates an advertising plan.
func (r *AdvertisingPlanRepository) SetActive(ctx context.Context, id int64, isActive bool, actorUserID int) (*models.AdvertisingPlan, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	cols, _ := r.selectColumns(ctx)
	query := `
		UPDATE advertising_plans
		SET is_active = $2, updated_at = NOW()
		WHERE id = $1
		RETURNING ` + cols + `
	`
	row := tx.QueryRow(ctx, query, id, isActive)
	updated, err := scanAdvertisingPlan(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdvertisingPlanNotFound
		}
		return nil, err
	}

	action := AuditActionAdPlanActivate
	if !isActive {
		action = AuditActionAdPlanDeactivate
	}

	if actorUserID > 0 {
		auditErr := insertAuditEntry(ctx, tx, AuditEntry{
			ActorUserID: actorUserID,
			Action:      action,
			TargetType:  AuditTargetAdPlan,
			TargetID:    strconv.FormatInt(updated.ID, 10),
			Metadata: map[string]string{
				"name":      updated.Name,
				"is_active": strconv.FormatBool(isActive),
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

// CountReferencingCampaigns returns the number of campaigns that reference this plan.
func (r *AdvertisingPlanRepository) CountReferencingCampaigns(ctx context.Context, planID int64) (int, error) {
	var count int
	query := `SELECT COUNT(*) FROM ad_campaigns WHERE plan_id = $1`
	err := r.pool.QueryRow(ctx, query, planID).Scan(&count)
	return count, err
}

// Delete permanently removes a plan ONLY if no existing campaigns reference it.
func (r *AdvertisingPlanRepository) Delete(ctx context.Context, id int64, actorUserID int) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	// Check if referenced by campaigns
	var referencingCampaigns int
	err = tx.QueryRow(ctx, `SELECT COUNT(*) FROM ad_campaigns WHERE plan_id = $1`, id).Scan(&referencingCampaigns)
	if err != nil {
		return err
	}
	if referencingCampaigns > 0 {
		return ErrPlanHasCampaigns
	}

	var planName string
	err = tx.QueryRow(ctx, `DELETE FROM advertising_plans WHERE id = $1 RETURNING name`, id).Scan(&planName)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrAdvertisingPlanNotFound
		}
		return err
	}

	if actorUserID > 0 {
		auditErr := insertAuditEntry(ctx, tx, AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionAdPlanDelete,
			TargetType:  AuditTargetAdPlan,
			TargetID:    strconv.FormatInt(id, 10),
			Metadata: map[string]string{
				"name": planName,
			},
		})
		if auditErr != nil {
			return fmt.Errorf("failed to write audit log: %w", auditErr)
		}
	}

	return tx.Commit(ctx)
}
