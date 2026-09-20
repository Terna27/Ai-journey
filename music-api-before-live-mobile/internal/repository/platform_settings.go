package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

const platformSettingsSingletonID int64 = 1

// PlatformSettingsRepository owns persistence for the singleton platform
// identity record.
type PlatformSettingsRepository struct {
	db *pgxpool.Pool
}

func NewPlatformSettingsRepository(
	db *pgxpool.Pool,
) *PlatformSettingsRepository {
	return &PlatformSettingsRepository{
		db: db,
	}
}

// Get returns the current platform settings.
//
// Migration 0028 creates the singleton row, so a missing row indicates an
// invalid database state rather than "no settings configured".
func (r *PlatformSettingsRepository) Get(
	ctx context.Context,
) (models.PlatformSettings, error) {
	const query = `
		SELECT
			id,
			platform_name,
			logo_url,
			logo_public_id,
			updated_by,
			created_at,
			updated_at
		FROM platform_settings
		WHERE id = $1
	`

	var settings models.PlatformSettings

	err := r.db.QueryRow(
		ctx,
		query,
		platformSettingsSingletonID,
	).Scan(
		&settings.ID,
		&settings.PlatformName,
		&settings.LogoURL,
		&settings.LogoPublicID,
		&settings.UpdatedBy,
		&settings.CreatedAt,
		&settings.UpdatedAt,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.PlatformSettings{},
				fmt.Errorf(
					"platform settings singleton is missing: %w",
					err,
				)
		}

		return models.PlatformSettings{},
			fmt.Errorf(
				"get platform settings: %w",
				err,
			)
	}

	return settings, nil
}

// UpdatePlatformName atomically changes the singleton platform name and
// records the privileged mutation in the immutable admin audit log.
//
// The platform_settings row is locked first so concurrent branding updates
// cannot interleave. If audit insertion fails, the settings update is rolled
// back with the transaction.
func (r *PlatformSettingsRepository) UpdatePlatformName(
	ctx context.Context,
	actorUserID int,
	platformName string,
) (models.PlatformSettings, error) {
	if actorUserID <= 0 {
		return models.PlatformSettings{},
			fmt.Errorf(
				"platform settings actor user id must be positive",
			)
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.PlatformSettings{},
			fmt.Errorf(
				"begin platform settings name update: %w",
				err,
			)
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var previousName string

	err = tx.QueryRow(
		ctx,
		`
			SELECT platform_name
			FROM platform_settings
			WHERE id = $1
			FOR UPDATE
		`,
		platformSettingsSingletonID,
	).Scan(
		&previousName,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.PlatformSettings{},
				fmt.Errorf(
					"platform settings singleton is missing: %w",
					err,
				)
		}

		return models.PlatformSettings{},
			fmt.Errorf(
				"lock platform settings: %w",
				err,
			)
	}

	var settings models.PlatformSettings

	err = tx.QueryRow(
		ctx,
		`
			UPDATE platform_settings
			SET
				platform_name = $2,
				updated_by = $3,
				updated_at = NOW()
			WHERE id = $1
			RETURNING
				id,
				platform_name,
				logo_url,
				logo_public_id,
				updated_by,
				created_at,
				updated_at
		`,
		platformSettingsSingletonID,
		platformName,
		actorUserID,
	).Scan(
		&settings.ID,
		&settings.PlatformName,
		&settings.LogoURL,
		&settings.LogoPublicID,
		&settings.UpdatedBy,
		&settings.CreatedAt,
		&settings.UpdatedAt,
	)
	if err != nil {
		return models.PlatformSettings{},
			fmt.Errorf(
				"update platform name: %w",
				err,
			)
	}

	if err := insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionPlatformSettingsNameUpdate,
			TargetType:  AuditTargetPlatformSettings,
			TargetID:    "1",
			Metadata: map[string]string{
				"previous_name": previousName,
				"new_name":      settings.PlatformName,
			},
		},
	); err != nil {
		return models.PlatformSettings{},
			fmt.Errorf(
				"audit platform name update: %w",
				err,
			)
	}

	if err := tx.Commit(ctx); err != nil {
		return models.PlatformSettings{},
			fmt.Errorf(
				"commit platform name update: %w",
				err,
			)
	}

	return settings, nil
}

// PlatformLogoUpdateResult contains the committed platform settings and the
// previous Cloudinary logo identifier required for post-commit cleanup.
type PlatformLogoUpdateResult struct {
	Settings             models.PlatformSettings
	PreviousLogoPublicID *string
}

// UpdatePlatformLogo atomically replaces the platform logo and records the
// privileged mutation in the immutable admin audit log.
//
// Cloudinary itself cannot participate in the PostgreSQL transaction. The
// caller therefore uploads first, calls this transaction, removes the new
// asset if this transaction fails, and removes the previous asset only after
// this transaction commits.
func (r *PlatformSettingsRepository) UpdatePlatformLogo(
	ctx context.Context,
	actorUserID int,
	logoURL string,
	logoPublicID string,
) (PlatformLogoUpdateResult, error) {
	if actorUserID <= 0 {
		return PlatformLogoUpdateResult{},
			fmt.Errorf(
				"platform settings actor user id must be positive",
			)
	}

	logoURL = strings.TrimSpace(logoURL)
	logoPublicID = strings.TrimSpace(logoPublicID)

	if logoURL == "" || logoPublicID == "" {
		return PlatformLogoUpdateResult{},
			fmt.Errorf(
				"platform logo URL and public ID are required",
			)
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return PlatformLogoUpdateResult{},
			fmt.Errorf(
				"begin platform logo update: %w",
				err,
			)
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var previousLogoPublicID *string

	err = tx.QueryRow(
		ctx,
		`
			SELECT logo_public_id
			FROM platform_settings
			WHERE id = $1
			FOR UPDATE
		`,
		platformSettingsSingletonID,
	).Scan(
		&previousLogoPublicID,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return PlatformLogoUpdateResult{},
				fmt.Errorf(
					"platform settings singleton is missing: %w",
					err,
				)
		}

		return PlatformLogoUpdateResult{},
			fmt.Errorf(
				"lock platform settings for logo update: %w",
				err,
			)
	}

	var settings models.PlatformSettings

	err = tx.QueryRow(
		ctx,
		`
			UPDATE platform_settings
			SET
				logo_url = $2,
				logo_public_id = $3,
				updated_by = $4,
				updated_at = NOW()
			WHERE id = $1
			RETURNING
				id,
				platform_name,
				logo_url,
				logo_public_id,
				updated_by,
				created_at,
				updated_at
		`,
		platformSettingsSingletonID,
		logoURL,
		logoPublicID,
		actorUserID,
	).Scan(
		&settings.ID,
		&settings.PlatformName,
		&settings.LogoURL,
		&settings.LogoPublicID,
		&settings.UpdatedBy,
		&settings.CreatedAt,
		&settings.UpdatedAt,
	)
	if err != nil {
		return PlatformLogoUpdateResult{},
			fmt.Errorf(
				"update platform logo: %w",
				err,
			)
	}

	metadata := map[string]string{
		"new_logo_public_id": logoPublicID,
	}

	if previousLogoPublicID != nil &&
		strings.TrimSpace(*previousLogoPublicID) != "" {
		metadata["previous_logo_public_id"] =
			*previousLogoPublicID
	}

	if err := insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionPlatformSettingsLogoUpdate,
			TargetType:  AuditTargetPlatformSettings,
			TargetID:    "1",
			Metadata:    metadata,
		},
	); err != nil {
		return PlatformLogoUpdateResult{},
			fmt.Errorf(
				"audit platform logo update: %w",
				err,
			)
	}

	if err := tx.Commit(ctx); err != nil {
		return PlatformLogoUpdateResult{},
			fmt.Errorf(
				"commit platform logo update: %w",
				err,
			)
	}

	return PlatformLogoUpdateResult{
		Settings:             settings,
		PreviousLogoPublicID: previousLogoPublicID,
	}, nil
}
