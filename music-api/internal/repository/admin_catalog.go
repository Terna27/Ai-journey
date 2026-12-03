package repository

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrReleasePublishedLocked = errors.New("published release is locked")

// AdminCatalogRepository owns persistence operations for privileged catalog
// ingestion.
//
// It is deliberately separate from the normal artist-facing repositories
// because catalog ingestion is performed by a SUPER_ADMIN on behalf of an
// artist and every mutation must be audit attributable.
type AdminCatalogRepository struct {
	db *pgxpool.Pool
}

// NewAdminCatalogRepository creates the privileged catalog repository.
func NewAdminCatalogRepository(
	db *pgxpool.Pool,
) *AdminCatalogRepository {
	return &AdminCatalogRepository{
		db: db,
	}
}

// GetArtistForCatalog resolves the canonical artist record selected by the
// admin.
//
// The admin API never accepts an arbitrary artist name for catalog ownership;
// artist identity always comes from this database record.
func (r *AdminCatalogRepository) GetArtistForCatalog(
	ctx context.Context,
	artistID int,
) (models.Artist, error) {
	var artist models.Artist

	err := r.db.QueryRow(
		ctx,
		`
			SELECT
				id,
				user_id,
				name,
				email,
				password_hash,
				bio,
				profile_image_url,
				profile_image_public_id,
				hero_video_url,
				hero_video_public_id,
				hero_video_poster_url,
				hero_video_poster_public_id,
				created_at,
				updated_at
			FROM artists
			WHERE id = $1
		`,
		artistID,
	).Scan(
		&artist.ID,
		&artist.UserID,
		&artist.Name,
		&artist.Email,
		&artist.PasswordHash,
		&artist.Bio,
		&artist.ProfileImageURL,
		&artist.ProfileImagePublicID,
		&artist.HeroVideoURL,
		&artist.HeroVideoPublicID,
		&artist.HeroVideoPosterURL,
		&artist.HeroVideoPosterPublicID,
		&artist.CreatedAt,
		&artist.UpdatedAt,
	)
	if err != nil {
		return models.Artist{}, err
	}

	// The service only needs canonical catalog identity and public
	// presentation fields. Never propagate the credential hash farther than
	// the persistence boundary.
	artist.PasswordHash = ""

	return artist, nil
}

// CreateReleaseForCatalog creates a release and its immutable admin audit
// event in one PostgreSQL transaction.
//
// If release persistence succeeds but audit insertion fails, the transaction
// is rolled back. An admin catalog mutation that cannot be audited therefore
// never becomes visible in the catalog.
func (r *AdminCatalogRepository) CreateReleaseForCatalog(
	ctx context.Context,
	actorUserID int,
	release models.Release,
) (models.Release, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.Release{}, err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	err = tx.QueryRow(
		ctx,
		`
			INSERT INTO releases (
				artist_id,
				title,
				release_type,
				cover_image_url,
				cover_image_public_id,
				description,
				release_date,
				is_published
			)
			VALUES (
				$1,
				$2,
				$3,
				$4,
				$5,
				$6,
				$7,
				$8
			)
			RETURNING
				id,
				artist_id,
				title,
				release_type,
				cover_image_url,
				cover_image_public_id,
				description,
				release_date,
				is_published,
				created_at,
				updated_at
		`,
		release.ArtistID,
		release.Title,
		release.ReleaseType,
		release.CoverImageURL,
		release.CoverImagePublicID,
		release.Description,
		release.ReleaseDate,
		release.IsPublished,
	).Scan(
		&release.ID,
		&release.ArtistID,
		&release.Title,
		&release.ReleaseType,
		&release.CoverImageURL,
		&release.CoverImagePublicID,
		&release.Description,
		&release.ReleaseDate,
		&release.IsPublished,
		&release.CreatedAt,
		&release.UpdatedAt,
	)
	if err != nil {
		return models.Release{}, err
	}

	err = insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorUserID,

			Action: AuditActionCatalogReleaseCreate,

			TargetType: AuditTargetRelease,

			TargetID: strconv.Itoa(
				release.ID,
			),

			Metadata: map[string]string{
				"artist_id": strconv.Itoa(
					release.ArtistID,
				),

				"title": release.Title,

				"release_type": string(
					release.ReleaseType,
				),

				"is_published": strconv.FormatBool(
					release.IsPublished,
				),
			},
		},
	)
	if err != nil {
		return models.Release{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.Release{}, err
	}

	return release, nil
}

// UpdateReleaseArtworkForCatalog atomically replaces a release's managed
// artwork references and records the privileged mutation in the admin audit
// log.
//
// previousPublicID is returned only for post-commit Cloudinary cleanup.
func (r *AdminCatalogRepository) UpdateReleaseArtworkForCatalog(
	ctx context.Context,
	actorUserID int,
	releaseID int,
	coverImageURL string,
	coverImagePublicID string,
) (models.Release, string, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.Release{}, "", err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var previousPublicID string
	var isPublished bool

	err = tx.QueryRow(
		ctx,
		`
			SELECT
				COALESCE(
					cover_image_public_id,
					''
				),
				is_published
			FROM releases
			WHERE id = $1
			FOR UPDATE
		`,
		releaseID,
	).Scan(
		&previousPublicID,
		&isPublished,
	)
	if err != nil {
		return models.Release{}, "", err
	}

	if isPublished {
		return models.Release{}, "", ErrReleasePublishedLocked
	}

	var release models.Release

	err = tx.QueryRow(
		ctx,
		`
			UPDATE releases
			SET
				cover_image_url = $2,
				cover_image_public_id = $3,
				updated_at = NOW()
			WHERE id = $1
			RETURNING
				id,
				artist_id,
				title,
				release_type,
				cover_image_url,
				cover_image_public_id,
				description,
				release_date,
				is_published,
				created_at,
				updated_at
		`,
		releaseID,
		coverImageURL,
		coverImagePublicID,
	).Scan(
		&release.ID,
		&release.ArtistID,
		&release.Title,
		&release.ReleaseType,
		&release.CoverImageURL,
		&release.CoverImagePublicID,
		&release.Description,
		&release.ReleaseDate,
		&release.IsPublished,
		&release.CreatedAt,
		&release.UpdatedAt,
	)
	if err != nil {
		return models.Release{}, "", err
	}

	err = insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorUserID,

			Action: AuditActionCatalogReleaseArtworkUpdate,

			TargetType: AuditTargetRelease,

			TargetID: strconv.Itoa(
				release.ID,
			),

			Metadata: map[string]string{
				"artist_id": strconv.Itoa(
					release.ArtistID,
				),

				"title": release.Title,

				"replaced_existing_artwork": strconv.FormatBool(
					previousPublicID != "",
				),
			},
		},
	)
	if err != nil {
		return models.Release{}, "", err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.Release{}, "", err
	}

	return release, previousPublicID, nil
}

// CatalogReleaseRollbackAssets contains managed media references that must be
// deleted from Cloudinary only AFTER the database rollback has committed.
//
// Database state is authoritative. Returning the asset identifiers instead of
// deleting remote media inside the transaction keeps external network calls
// outside PostgreSQL transactions.
type CatalogReleaseRollbackAssets struct {
	CoverImagePublicID string
	AudioPublicIDs     []string
}

// RollbackDraftReleaseForCatalog atomically removes one partially imported
// DRAFT release and all music rows created beneath it.
//
// This operation exists specifically for catalog-import compensation. It is
// intentionally stricter than ordinary release deletion:
//
//   - the release must belong to the expected artist;
//   - the release must still be unpublished/DRAFT;
//   - every track belonging to the release is deleted;
//   - the release itself is deleted;
//   - the compensation is recorded in audit_log in the same transaction.
//
// Cloudinary assets are NOT deleted here. Their public IDs are returned to the
// service/execution layer for best-effort post-commit cleanup.
func (r *AdminCatalogRepository) RollbackDraftReleaseForCatalog(
	ctx context.Context,
	actorUserID int,
	artistID int,
	releaseID int,
) (CatalogReleaseRollbackAssets, error) {
	var assets CatalogReleaseRollbackAssets

	if actorUserID <= 0 {
		return assets, fmt.Errorf(
			"catalog rollback actor user id must be positive",
		)
	}

	if artistID <= 0 {
		return assets, fmt.Errorf(
			"catalog rollback artist id must be positive",
		)
	}

	if releaseID <= 0 {
		return assets, fmt.Errorf(
			"catalog rollback release id must be positive",
		)
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assets, err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var actualArtistID int
	var title string
	var isPublished bool

	err = tx.QueryRow(
		ctx,
		`
			SELECT
				artist_id,
				title,
				is_published,
				COALESCE(
					cover_image_public_id,
					''
				)
			FROM releases
			WHERE id = $1
			FOR UPDATE
		`,
		releaseID,
	).Scan(
		&actualArtistID,
		&title,
		&isPublished,
		&assets.CoverImagePublicID,
	)
	if err != nil {
		return CatalogReleaseRollbackAssets{}, err
	}

	if actualArtistID != artistID {
		return CatalogReleaseRollbackAssets{}, fmt.Errorf(
			"release %d does not belong to artist %d",
			releaseID,
			artistID,
		)
	}

	if isPublished {
		return CatalogReleaseRollbackAssets{}, fmt.Errorf(
			"published release %d cannot be rolled back by catalog import",
			releaseID,
		)
	}

	rows, err := tx.Query(
		ctx,
		`
			SELECT
				COALESCE(audio_public_id, ''),
				COALESCE(data_saver_audio_public_id, '')
			FROM music
			WHERE release_id = $1
			ORDER BY
				track_number ASC NULLS LAST,
				id ASC
			FOR UPDATE
		`,
		releaseID,
	)
	if err != nil {
		return CatalogReleaseRollbackAssets{}, err
	}

	for rows.Next() {
		var publicID, dataSaverPublicID string

		if err := rows.Scan(&publicID, &dataSaverPublicID); err != nil {
			rows.Close()
			return CatalogReleaseRollbackAssets{}, err
		}

		for _, candidate := range []string{publicID, dataSaverPublicID} {
			candidate = strings.TrimSpace(candidate)
			if candidate != "" {
				assets.AudioPublicIDs = append(
					assets.AudioPublicIDs,
					candidate,
				)
			}
		}
	}

	if err := rows.Err(); err != nil {
		rows.Close()
		return CatalogReleaseRollbackAssets{}, err
	}

	rows.Close()

	commandTag, err := tx.Exec(
		ctx,
		`
			DELETE FROM music
			WHERE release_id = $1
		`,
		releaseID,
	)
	if err != nil {
		return CatalogReleaseRollbackAssets{}, err
	}

	deletedTracks := commandTag.RowsAffected()

	commandTag, err = tx.Exec(
		ctx,
		`
			DELETE FROM releases
			WHERE id = $1
			  AND artist_id = $2
			  AND is_published = FALSE
		`,
		releaseID,
		artistID,
	)
	if err != nil {
		return CatalogReleaseRollbackAssets{}, err
	}

	if commandTag.RowsAffected() != 1 {
		return CatalogReleaseRollbackAssets{}, fmt.Errorf(
			"catalog rollback could not delete draft release %d",
			releaseID,
		)
	}

	err = insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionCatalogReleaseRollback,
			TargetType:  AuditTargetRelease,
			TargetID:    strconv.Itoa(releaseID),
			Metadata: map[string]string{
				"artist_id": strconv.Itoa(
					artistID,
				),
				"title": title,
				"deleted_tracks": strconv.FormatInt(
					deletedTracks,
					10,
				),
				"had_artwork": strconv.FormatBool(
					strings.TrimSpace(
						assets.CoverImagePublicID,
					) != "",
				),
				"audio_assets": strconv.Itoa(
					len(assets.AudioPublicIDs),
				),
				"reason": "catalog_import_compensation",
			},
		},
	)
	if err != nil {
		return CatalogReleaseRollbackAssets{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return CatalogReleaseRollbackAssets{}, err
	}

	return assets, nil
}
