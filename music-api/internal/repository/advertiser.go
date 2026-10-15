package repository

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

type AdvertiserRepository struct {
	pool *pgxpool.Pool
}

func NewAdvertiserRepository(pool *pgxpool.Pool) *AdvertiserRepository {
	return &AdvertiserRepository{pool: pool}
}

const advertiserColumns = `
	id,
	user_id,
	account_type,
	display_name,
	company_name,
	contact_email,
	contact_phone,
	website_url,
	tax_id,
	business_address,
	verification_status,
	status,
	verified_at,
	created_at,
	updated_at
`

func scanAdvertiser(scanner interface{ Scan(dest ...any) error }) (models.Advertiser, error) {
	var a models.Advertiser
	err := scanner.Scan(
		&a.ID,
		&a.UserID,
		&a.AccountType,
		&a.DisplayName,
		&a.CompanyName,
		&a.ContactEmail,
		&a.ContactPhone,
		&a.WebsiteURL,
		&a.TaxID,
		&a.BusinessAddress,
		&a.VerificationStatus,
		&a.Status,
		&a.VerifiedAt,
		&a.CreatedAt,
		&a.UpdatedAt,
	)
	return a, err
}

// Create inserts a new advertiser record and sets up the primary owner in advertiser_members.
func (r *AdvertiserRepository) Create(ctx context.Context, adv *models.Advertiser) (*models.Advertiser, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback(ctx)

	var existingID int64
	checkErr := tx.QueryRow(ctx, `SELECT id FROM advertisers WHERE user_id = $1 LIMIT 1`, adv.UserID).Scan(&existingID)
	if checkErr == nil {
		return nil, ErrAdvertiserAlreadyExists
	} else if !errors.Is(checkErr, pgx.ErrNoRows) {
		return nil, checkErr
	}

	query := `
		INSERT INTO advertisers (
			user_id, account_type, display_name, company_name,
			contact_email, contact_phone, website_url, tax_id,
			business_address, verification_status, status
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
		RETURNING ` + advertiserColumns

	row := tx.QueryRow(
		ctx,
		query,
		adv.UserID,
		adv.AccountType,
		adv.DisplayName,
		adv.CompanyName,
		adv.ContactEmail,
		adv.ContactPhone,
		adv.WebsiteURL,
		adv.TaxID,
		adv.BusinessAddress,
		adv.VerificationStatus,
		adv.Status,
	)

	created, err := scanAdvertiser(row)
	if err != nil {
		return nil, err
	}

	// Insert owner membership
	_, err = tx.Exec(
		ctx,
		`INSERT INTO advertiser_members (advertiser_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
		created.ID,
		created.UserID,
		models.AdvertiserRoleOwner,
	)
	if err != nil {
		return nil, err
	}

	if err = tx.Commit(ctx); err != nil {
		return nil, err
	}

	return &created, nil
}

// GetByID retrieves an advertiser by primary key ID.
func (r *AdvertiserRepository) GetByID(ctx context.Context, id int64) (*models.Advertiser, error) {
	query := `SELECT ` + advertiserColumns + ` FROM advertisers WHERE id = $1`
	row := r.pool.QueryRow(ctx, query, id)
	adv, err := scanAdvertiser(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdvertiserNotFound
		}
		return nil, err
	}
	return &adv, nil
}

// GetByUserID retrieves the advertiser associated with the given user (either owner or member).
func (r *AdvertiserRepository) GetByUserID(ctx context.Context, userID int) (*models.Advertiser, error) {
	query := `
		SELECT a.id, a.user_id, a.account_type, a.display_name, a.company_name,
		       a.contact_email, a.contact_phone, a.website_url, a.tax_id,
		       a.business_address, a.verification_status, a.status,
		       a.verified_at, a.created_at, a.updated_at
		FROM advertisers a
		WHERE a.user_id = $1
		   OR EXISTS (
		       SELECT 1 FROM advertiser_members m
		       WHERE m.advertiser_id = a.id AND m.user_id = $1
		   )
		ORDER BY (a.user_id = $1) DESC, a.created_at ASC
		LIMIT 1
	`
	row := r.pool.QueryRow(ctx, query, userID)
	adv, err := scanAdvertiser(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, ErrAdvertiserNotFound
		}
		return nil, err
	}
	return &adv, nil
}

// IsAuthorized verifies whether a user is an owner or authorized member of the advertiser.
func (r *AdvertiserRepository) IsAuthorized(ctx context.Context, advertiserID int64, userID int) (bool, string, error) {
	var role string
	query := `
		SELECT role FROM advertiser_members
		WHERE advertiser_id = $1 AND user_id = $2
	`
	err := r.pool.QueryRow(ctx, query, advertiserID, userID).Scan(&role)
	if err == nil {
		return true, role, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return false, "", err
	}

	// Fallback to checking owner directly on advertisers table
	var ownerID int64
	err = r.pool.QueryRow(ctx, `SELECT user_id FROM advertisers WHERE id = $1`, advertiserID).Scan(&ownerID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return false, "", ErrAdvertiserNotFound
		}
		return false, "", err
	}

	if ownerID == int64(userID) {
		return true, models.AdvertiserRoleOwner, nil
	}

	return false, "", nil
}

// AddMember adds a team member to an advertiser account.
func (r *AdvertiserRepository) AddMember(ctx context.Context, advertiserID int64, userID int64, role string) error {
	query := `
		INSERT INTO advertiser_members (advertiser_id, user_id, role)
		VALUES ($1, $2, $3)
		ON CONFLICT (advertiser_id, user_id)
		DO UPDATE SET role = EXCLUDED.role
	`
	_, err := r.pool.Exec(ctx, query, advertiserID, userID, role)
	return err
}
