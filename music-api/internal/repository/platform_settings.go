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

const platformSettingsSelectColumns = `
	id,
	platform_name,
	logo_url,
	logo_public_id,
	favicon_url,
	favicon_public_id,
	updated_by,
	created_at,
	updated_at
`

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

// EnsureFaviconSchema idempotently ensures the favicon columns exist on
// platform_settings so deployments succeed before manual SQL migrations run.
func (r *PlatformSettingsRepository) EnsureFaviconSchema(
	ctx context.Context,
) error {
	const ddl = `
		ALTER TABLE platform_settings
			ADD COLUMN IF NOT EXISTS favicon_url TEXT,
			ADD COLUMN IF NOT EXISTS favicon_public_id TEXT;
	`

	_, err := r.db.Exec(ctx, ddl)
	if err != nil {
		return fmt.Errorf("ensure platform_settings favicon columns: %w", err)
	}

	return nil
}

func scanPlatformSettings(row pgx.Row) (models.PlatformSettings, error) {
	var settings models.PlatformSettings
	err := row.Scan(
		&settings.ID,
		&settings.PlatformName,
		&settings.LogoURL,
		&settings.LogoPublicID,
		&settings.FaviconURL,
		&settings.FaviconPublicID,
		&settings.UpdatedBy,
		&settings.CreatedAt,
		&settings.UpdatedAt,
	)
	return settings, err
}

// Get returns the current platform settings.
//
// Migration 0028 creates the singleton row, so a missing row indicates an
// invalid database state rather than "no settings configured".
func (r *PlatformSettingsRepository) Get(
	ctx context.Context,
) (models.PlatformSettings, error) {
	query := `
		SELECT ` + platformSettingsSelectColumns + `
		FROM platform_settings
		WHERE id = $1
	`

	settings, err := scanPlatformSettings(
		r.db.QueryRow(ctx, query, platformSettingsSingletonID),
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.PlatformSettings{},
				fmt.Errorf("platform settings singleton is missing: %w", err)
		}

		return models.PlatformSettings{},
			fmt.Errorf("get platform settings: %w", err)
	}

	return settings, nil
}

// UpdatePlatformName atomically changes the singleton platform name and
// records the privileged mutation in the immutable admin audit log.
func (r *PlatformSettingsRepository) UpdatePlatformName(
	ctx context.Context,
	actorUserID int,
	platformName string,
) (models.PlatformSettings, error) {
	if actorUserID <= 0 {
		return models.PlatformSettings{},
			fmt.Errorf("platform settings actor user id must be positive")
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.PlatformSettings{},
			fmt.Errorf("begin platform settings name update: %w", err)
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
	).Scan(&previousName)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.PlatformSettings{},
				fmt.Errorf("platform settings singleton is missing: %w", err)
		}

		return models.PlatformSettings{},
			fmt.Errorf("lock platform settings: %w", err)
	}

	settings, err := scanPlatformSettings(
		tx.QueryRow(
			ctx,
			`
				UPDATE platform_settings
				SET
					platform_name = $2,
					updated_by = $3,
					updated_at = NOW()
				WHERE id = $1
				RETURNING ` + platformSettingsSelectColumns,
			platformSettingsSingletonID,
			platformName,
			actorUserID,
		),
	)
	if err != nil {
		return models.PlatformSettings{},
			fmt.Errorf("update platform name: %w", err)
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
			fmt.Errorf("audit platform name update: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return models.PlatformSettings{},
			fmt.Errorf("commit platform name update: %w", err)
	}

	return settings, nil
}

// PlatformLogoUpdateResult contains the committed platform settings and the
// previous media identifier required for post-commit cleanup.
type PlatformLogoUpdateResult struct {
	Settings             models.PlatformSettings
	PreviousLogoPublicID *string
}

// UpdatePlatformLogo atomically replaces the platform logo and records the
// privileged mutation in the immutable admin audit log.
func (r *PlatformSettingsRepository) UpdatePlatformLogo(
	ctx context.Context,
	actorUserID int,
	logoURL string,
	logoPublicID string,
) (PlatformLogoUpdateResult, error) {
	if actorUserID <= 0 {
		return PlatformLogoUpdateResult{},
			fmt.Errorf("platform settings actor user id must be positive")
	}

	logoURL = strings.TrimSpace(logoURL)
	logoPublicID = strings.TrimSpace(logoPublicID)

	if logoURL == "" || logoPublicID == "" {
		return PlatformLogoUpdateResult{},
			fmt.Errorf("platform logo URL and public ID are required")
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return PlatformLogoUpdateResult{},
			fmt.Errorf("begin platform logo update: %w", err)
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
	).Scan(&previousLogoPublicID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return PlatformLogoUpdateResult{},
				fmt.Errorf("platform settings singleton is missing: %w", err)
		}

		return PlatformLogoUpdateResult{},
			fmt.Errorf("lock platform settings for logo update: %w", err)
	}

	settings, err := scanPlatformSettings(
		tx.QueryRow(
			ctx,
			`
				UPDATE platform_settings
				SET
					logo_url = $2,
					logo_public_id = $3,
					updated_by = $4,
					updated_at = NOW()
				WHERE id = $1
				RETURNING ` + platformSettingsSelectColumns,
			platformSettingsSingletonID,
			logoURL,
			logoPublicID,
			actorUserID,
		),
	)
	if err != nil {
		return PlatformLogoUpdateResult{},
			fmt.Errorf("update platform logo: %w", err)
	}

	metadata := map[string]string{
		"new_logo_public_id": logoPublicID,
	}

	if previousLogoPublicID != nil &&
		strings.TrimSpace(*previousLogoPublicID) != "" {
		metadata["previous_logo_public_id"] = *previousLogoPublicID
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
			fmt.Errorf("audit platform logo update: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return PlatformLogoUpdateResult{},
			fmt.Errorf("commit platform logo update: %w", err)
	}

	return PlatformLogoUpdateResult{
		Settings:             settings,
		PreviousLogoPublicID: previousLogoPublicID,
	}, nil
}

// PlatformFaviconUpdateResult contains the committed platform settings and the
// previous R2 favicon object key required for post-commit cleanup.
type PlatformFaviconUpdateResult struct {
	Settings                models.PlatformSettings
	PreviousFaviconPublicID *string
}

// UpdatePlatformFavicon atomically replaces the site favicon and records the
// privileged mutation in the immutable admin audit log.
func (r *PlatformSettingsRepository) UpdatePlatformFavicon(
	ctx context.Context,
	actorUserID int,
	faviconURL string,
	faviconPublicID string,
) (PlatformFaviconUpdateResult, error) {
	if actorUserID <= 0 {
		return PlatformFaviconUpdateResult{},
			fmt.Errorf("platform settings actor user id must be positive")
	}

	faviconURL = strings.TrimSpace(faviconURL)
	faviconPublicID = strings.TrimSpace(faviconPublicID)

	if faviconURL == "" || faviconPublicID == "" {
		return PlatformFaviconUpdateResult{},
			fmt.Errorf("platform favicon URL and public ID are required")
	}

	return r.mutateFavicon(
		ctx,
		actorUserID,
		&faviconURL,
		&faviconPublicID,
		AuditActionPlatformSettingsFaviconUpdate,
	)
}

// ResetPlatformFavicon atomically clears the custom site favicon and records
// the reset in the immutable admin audit log.
func (r *PlatformSettingsRepository) ResetPlatformFavicon(
	ctx context.Context,
	actorUserID int,
) (PlatformFaviconUpdateResult, error) {
	if actorUserID <= 0 {
		return PlatformFaviconUpdateResult{},
			fmt.Errorf("platform settings actor user id must be positive")
	}

	return r.mutateFavicon(
		ctx,
		actorUserID,
		nil,
		nil,
		AuditActionPlatformSettingsFaviconReset,
	)
}

func (r *PlatformSettingsRepository) mutateFavicon(
	ctx context.Context,
	actorUserID int,
	faviconURL *string,
	faviconPublicID *string,
	auditAction string,
) (PlatformFaviconUpdateResult, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return PlatformFaviconUpdateResult{},
			fmt.Errorf("begin platform favicon update: %w", err)
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var previousFaviconPublicID *string

	err = tx.QueryRow(
		ctx,
		`
			SELECT favicon_public_id
			FROM platform_settings
			WHERE id = $1
			FOR UPDATE
		`,
		platformSettingsSingletonID,
	).Scan(&previousFaviconPublicID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return PlatformFaviconUpdateResult{},
				fmt.Errorf("platform settings singleton is missing: %w", err)
		}

		return PlatformFaviconUpdateResult{},
			fmt.Errorf("lock platform settings for favicon update: %w", err)
	}

	settings, err := scanPlatformSettings(
		tx.QueryRow(
			ctx,
			`
				UPDATE platform_settings
				SET
					favicon_url = $2,
					favicon_public_id = $3,
					updated_by = $4,
					updated_at = NOW()
				WHERE id = $1
				RETURNING ` + platformSettingsSelectColumns,
			platformSettingsSingletonID,
			faviconURL,
			faviconPublicID,
			actorUserID,
		),
	)
	if err != nil {
		return PlatformFaviconUpdateResult{},
			fmt.Errorf("update platform favicon: %w", err)
	}

	metadata := map[string]string{}
	if faviconPublicID != nil && strings.TrimSpace(*faviconPublicID) != "" {
		metadata["new_favicon_public_id"] = *faviconPublicID
	}
	if previousFaviconPublicID != nil &&
		strings.TrimSpace(*previousFaviconPublicID) != "" {
		metadata["previous_favicon_public_id"] = *previousFaviconPublicID
	}

	if err := insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorUserID,
			Action:      auditAction,
			TargetType:  AuditTargetPlatformSettings,
			TargetID:    "1",
			Metadata:    metadata,
		},
	); err != nil {
		return PlatformFaviconUpdateResult{},
			fmt.Errorf("audit platform favicon update: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return PlatformFaviconUpdateResult{},
			fmt.Errorf("commit platform favicon update: %w", err)
	}

	return PlatformFaviconUpdateResult{
		Settings:                settings,
		PreviousFaviconPublicID: previousFaviconPublicID,
	}, nil
}
