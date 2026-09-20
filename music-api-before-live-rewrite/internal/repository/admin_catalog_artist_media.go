package repository

import (
	"context"
	"strconv"

	"music-api/internal/models"
)

// AdminCatalogArtistMediaUpdate contains managed Cloudinary references that
// should replace the corresponding artist presentation assets.
//
// Nil means "leave the existing asset unchanged". This distinction is
// important because an admin may replace only one of the three media assets.
type AdminCatalogArtistMediaUpdate struct {
	ProfileImageURL      *string
	ProfileImagePublicID *string

	HeroVideoURL      *string
	HeroVideoPublicID *string

	HeroVideoPosterURL      *string
	HeroVideoPosterPublicID *string
}

// AdminCatalogPreviousArtistMedia contains the management IDs that were active
// before a successful catalog media update.
//
// These values are returned only so the caller can remove replaced Cloudinary
// objects after the PostgreSQL transaction commits.
type AdminCatalogPreviousArtistMedia struct {
	ProfileImagePublicID    string
	HeroVideoPublicID       string
	HeroVideoPosterPublicID string
}

// UpdateArtistMediaForCatalog atomically updates selected artist media
// references and writes the privileged mutation to the immutable audit log.
//
// Cloudinary itself cannot participate in this transaction. Previous public
// IDs are therefore returned for post-commit cleanup.
func (r *AdminCatalogRepository) UpdateArtistMediaForCatalog(
	ctx context.Context,
	actorUserID int,
	artistID int,
	update AdminCatalogArtistMediaUpdate,
) (
	models.Artist,
	AdminCatalogPreviousArtistMedia,
	error,
) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.Artist{},
			AdminCatalogPreviousArtistMedia{},
			err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var previous AdminCatalogPreviousArtistMedia

	err = tx.QueryRow(
		ctx,
		`
			SELECT
				COALESCE(profile_image_public_id, ''),
				COALESCE(hero_video_public_id, ''),
				COALESCE(hero_video_poster_public_id, '')
			FROM artists
			WHERE id = $1
			FOR UPDATE
		`,
		artistID,
	).Scan(
		&previous.ProfileImagePublicID,
		&previous.HeroVideoPublicID,
		&previous.HeroVideoPosterPublicID,
	)
	if err != nil {
		return models.Artist{},
			AdminCatalogPreviousArtistMedia{},
			err
	}

	var artist models.Artist

	err = tx.QueryRow(
		ctx,
		`
			UPDATE artists
			SET
				profile_image_url =
					CASE
						WHEN $2::text IS NULL
							THEN profile_image_url
						ELSE $2
					END,
				profile_image_public_id =
					CASE
						WHEN $3::text IS NULL
							THEN profile_image_public_id
						ELSE $3
					END,
				hero_video_url =
					CASE
						WHEN $4::text IS NULL
							THEN hero_video_url
						ELSE $4
					END,
				hero_video_public_id =
					CASE
						WHEN $5::text IS NULL
							THEN hero_video_public_id
						ELSE $5
					END,
				hero_video_poster_url =
					CASE
						WHEN $6::text IS NULL
							THEN hero_video_poster_url
						ELSE $6
					END,
				hero_video_poster_public_id =
					CASE
						WHEN $7::text IS NULL
							THEN hero_video_poster_public_id
						ELSE $7
					END,
				updated_at = NOW()
			WHERE id = $1
			RETURNING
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
		`,
		artistID,
		update.ProfileImageURL,
		update.ProfileImagePublicID,
		update.HeroVideoURL,
		update.HeroVideoPublicID,
		update.HeroVideoPosterURL,
		update.HeroVideoPosterPublicID,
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
		return models.Artist{},
			AdminCatalogPreviousArtistMedia{},
			err
	}

	artist.PasswordHash = ""

	metadata := map[string]string{
		"artist_id": strconv.Itoa(artist.ID),

		"profile_image_updated": strconv.FormatBool(
			update.ProfileImageURL != nil,
		),

		"hero_video_updated": strconv.FormatBool(
			update.HeroVideoURL != nil,
		),

		"hero_video_poster_updated": strconv.FormatBool(
			update.HeroVideoPosterURL != nil,
		),

		"replaced_existing_profile_image": strconv.FormatBool(
			update.ProfileImageURL != nil &&
				previous.ProfileImagePublicID != "",
		),

		"replaced_existing_hero_video": strconv.FormatBool(
			update.HeroVideoURL != nil &&
				previous.HeroVideoPublicID != "",
		),

		"replaced_existing_hero_video_poster": strconv.FormatBool(
			update.HeroVideoPosterURL != nil &&
				previous.HeroVideoPosterPublicID != "",
		),
	}

	err = insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorUserID,

			Action: AuditActionCatalogArtistMediaUpdate,

			TargetType: AuditTargetArtist,

			TargetID: strconv.Itoa(artist.ID),

			Metadata: metadata,
		},
	)
	if err != nil {
		return models.Artist{},
			AdminCatalogPreviousArtistMedia{},
			err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.Artist{},
			AdminCatalogPreviousArtistMedia{},
			err
	}

	return artist, previous, nil
}
