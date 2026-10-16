package repository

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

type AdPaymentRepository struct {
	pool *pgxpool.Pool
}

func NewAdPaymentRepository(pool *pgxpool.Pool) *AdPaymentRepository {
	return &AdPaymentRepository{pool: pool}
}

const adPaymentColumns = `
	id,
	advertiser_id,
	campaign_id,
	provider,
	reference,
	amount,
	currency,
	status,
	paid_at,
	metadata,
	created_at,
	updated_at
`

func scanAdPayment(scanner interface{ Scan(dest ...any) error }) (models.AdPayment, error) {
	var p models.AdPayment
	var rawMetadata []byte
	err := scanner.Scan(
		&p.ID,
		&p.AdvertiserID,
		&p.CampaignID,
		&p.Provider,
		&p.Reference,
		&p.Amount,
		&p.Currency,
		&p.Status,
		&p.PaidAt,
		&rawMetadata,
		&p.CreatedAt,
		&p.UpdatedAt,
	)
	if err != nil {
		return p, err
	}
	if len(rawMetadata) > 0 && string(rawMetadata) != "{}" && string(rawMetadata) != "null" {
		_ = json.Unmarshal(rawMetadata, &p.Metadata)
	}
	if p.Metadata == nil {
		p.Metadata = make(map[string]any)
	}
	return p, nil
}

// Create inserts a new payment record after validating advertiser consistency.
func (r *AdPaymentRepository) Create(ctx context.Context, payment *models.AdPayment) (*models.AdPayment, error) {
	// Enforce consistency between ad_payments.advertiser_id and the advertiser owning the referenced campaign
	var campaignAdvertiserID int64
	err := r.pool.QueryRow(ctx, `SELECT advertiser_id FROM ad_campaigns WHERE id = $1 AND deleted_at IS NULL`, payment.CampaignID).Scan(&campaignAdvertiserID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdCampaignNotFound
		}
		return nil, err
	}
	if campaignAdvertiserID != payment.AdvertiserID {
		return nil, ErrInconsistentPaymentAdvertiser
	}

	metadataBytes, err := json.Marshal(payment.Metadata)
	if err != nil || len(metadataBytes) == 0 {
		metadataBytes = []byte("{}")
	}

	provider := payment.Provider
	if provider == "" {
		provider = models.PaymentProviderPaystack
	}
	status := payment.Status
	if status == "" {
		status = models.PaymentStatusPending
	}
	currency := payment.Currency
	if currency == "" {
		currency = "NGN"
	}

	query := `
		INSERT INTO ad_payments (
			advertiser_id, campaign_id, provider, reference,
			amount, currency, status, paid_at, metadata
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		RETURNING ` + adPaymentColumns

	row := r.pool.QueryRow(
		ctx,
		query,
		payment.AdvertiserID,
		payment.CampaignID,
		provider,
		payment.Reference,
		payment.Amount,
		currency,
		status,
		payment.PaidAt,
		string(metadataBytes),
	)

	created, err := scanAdPayment(row)
	if err != nil {
		return nil, err
	}
	return &created, nil
}

// GetTotalVerifiedPaidForCampaign returns the total verified paid amount for a campaign.
func (r *AdPaymentRepository) GetTotalVerifiedPaidForCampaign(ctx context.Context, campaignID int64, domain string) (int64, error) {
	var total int64
	query := `SELECT COALESCE(SUM(amount), 0) FROM ad_payments WHERE campaign_id = $1 AND status = 'paid' AND metadata->>'domain'=$2`
	err := r.pool.QueryRow(ctx, query, campaignID, domain).Scan(&total)
	return total, err
}

// GetByID retrieves a payment record by ID.
func (r *AdPaymentRepository) GetByID(ctx context.Context, id int64) (*models.AdPayment, error) {
	query := `SELECT ` + adPaymentColumns + ` FROM ad_payments WHERE id = $1`
	row := r.pool.QueryRow(ctx, query, id)
	p, err := scanAdPayment(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdPaymentNotFound
		}
		return nil, err
	}
	return &p, nil
}

// GetByReference retrieves a payment record by its unique reference string.
func (r *AdPaymentRepository) GetByReference(ctx context.Context, reference string) (*models.AdPayment, error) {
	query := `SELECT ` + adPaymentColumns + ` FROM ad_payments WHERE reference = $1`
	row := r.pool.QueryRow(ctx, query, reference)
	p, err := scanAdPayment(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdPaymentNotFound
		}
		return nil, err
	}
	return &p, nil
}

// ListByCampaignID retrieves all payment records for a campaign.
func (r *AdPaymentRepository) ListByCampaignID(ctx context.Context, campaignID int64) ([]models.AdPayment, error) {
	query := `
		SELECT ` + adPaymentColumns + `
		FROM ad_payments
		WHERE campaign_id = $1
		ORDER BY created_at DESC
	`
	rows, err := r.pool.Query(ctx, query, campaignID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var payments []models.AdPayment
	for rows.Next() {
		p, err := scanAdPayment(rows)
		if err != nil {
			return nil, err
		}
		payments = append(payments, p)
	}

	if err = rows.Err(); err != nil {
		return nil, err
	}
	if payments == nil {
		payments = []models.AdPayment{}
	}
	return payments, nil
}

// ListByAdvertiserID retrieves all payment records for an advertiser.
func (r *AdPaymentRepository) ListByAdvertiserID(ctx context.Context, advertiserID int64) ([]models.AdPayment, error) {
	query := `
		SELECT ` + adPaymentColumns + `
		FROM ad_payments
		WHERE advertiser_id = $1
		ORDER BY created_at DESC
	`
	rows, err := r.pool.Query(ctx, query, advertiserID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var payments []models.AdPayment
	for rows.Next() {
		p, err := scanAdPayment(rows)
		if err != nil {
			return nil, err
		}
		payments = append(payments, p)
	}

	if err = rows.Err(); err != nil {
		return nil, err
	}
	if payments == nil {
		payments = []models.AdPayment{}
	}
	return payments, nil
}

// UpdateStatus reconciles payment status and timestamps from verified provider events.
func (r *AdPaymentRepository) UpdateStatus(
	ctx context.Context,
	reference string,
	status string,
	paidAt *time.Time,
	metadata map[string]any,
) (*models.AdPayment, error) {
	metadataBytes, err := json.Marshal(metadata)
	if err != nil || len(metadataBytes) == 0 {
		metadataBytes = []byte("{}")
	}

	query := `
		UPDATE ad_payments
		SET status = $1,
		    paid_at = $2,
		    metadata = $3,
		    updated_at = NOW()
		WHERE reference = $4
		RETURNING ` + adPaymentColumns

	row := r.pool.QueryRow(ctx, query, status, paidAt, metadataBytes, reference)
	updated, err := scanAdPayment(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdPaymentNotFound
		}
		return nil, err
	}
	return &updated, nil
}
