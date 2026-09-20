package repository

import (
	"context"
	"errors"
	"strconv"

	"music-api/internal/models"
)

var ErrCatalogReleaseAlreadyPublished = errors.New("catalog release already published")

type CatalogReleaseNotReadyError struct {
	Validation models.CatalogReleaseValidation
}

func (e *CatalogReleaseNotReadyError) Error() string {
	return "catalog release is not ready for publication"
}

func (r *AdminCatalogRepository) PublishReleaseForCatalog(
	ctx context.Context,
	actorUserID int,
	releaseID int,
) (
	models.Release,
	models.CatalogReleaseValidation,
	error,
) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.Release{},
			models.CatalogReleaseValidation{},
			err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var release models.Release

	err = tx.QueryRow(
		ctx,
		`
			SELECT
				id,
				artist_id,
				title,
				release_type,
				COALESCE(cover_image_url, ''),
				COALESCE(cover_image_public_id, ''),
				COALESCE(description, ''),
				release_date,
				is_published,
				created_at,
				updated_at
			FROM releases
			WHERE id = $1
			FOR UPDATE
		`,
		releaseID,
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
		return models.Release{},
			models.CatalogReleaseValidation{},
			err
	}

	if release.IsPublished {
		return models.Release{},
			models.CatalogReleaseValidation{},
			ErrCatalogReleaseAlreadyPublished
	}

	rows, err := tx.Query(
		ctx,
		`
			SELECT
				id,
				artist_id,
				release_id,
				track_number,
				artist_name,
				song_title,
				genre,
				COALESCE(image_url, ''),
				COALESCE(image_public_id, ''),
				COALESCE(audio_url, ''),
				COALESCE(audio_public_id, ''),
				COALESCE(audio_key, ''),
				likes,
				loves,
				rating,
				date_posted
			FROM music
			WHERE release_id = $1
			ORDER BY
				track_number ASC NULLS LAST,
				id ASC
		`,
		releaseID,
	)
	if err != nil {
		return models.Release{},
			models.CatalogReleaseValidation{},
			err
	}

	tracks := make(
		[]models.Music,
		0,
	)

	for rows.Next() {
		var music models.Music

		if err := rows.Scan(
			&music.ID,
			&music.ArtistID,
			&music.ReleaseID,
			&music.TrackNumber,
			&music.ArtistName,
			&music.SongTitle,
			&music.Genre,
			&music.ImageURL,
			&music.ImagePublicID,
			&music.AudioURL,
			&music.AudioPublicID,
			&music.AudioKey,
			&music.Likes,
			&music.Loves,
			&music.Rating,
			&music.DatePosted,
		); err != nil {
			rows.Close()

			return models.Release{},
				models.CatalogReleaseValidation{},
				err
		}

		tracks = append(
			tracks,
			music,
		)
	}

	if err := rows.Err(); err != nil {
		rows.Close()

		return models.Release{},
			models.CatalogReleaseValidation{},
			err
	}

	rows.Close()

	details := models.ReleaseDetails{
		Release: release,
		Tracks:  tracks,
	}

	validation :=
		models.ValidateCatalogReleaseReadiness(
			details,
		)

	if !validation.Valid {
		return models.Release{},
			validation,
			&CatalogReleaseNotReadyError{
				Validation: validation,
			}
	}

	err = tx.QueryRow(
		ctx,
		`
			UPDATE releases
			SET
				is_published = TRUE,
				updated_at = NOW()
			WHERE id = $1
			RETURNING
				id,
				artist_id,
				title,
				release_type,
				COALESCE(cover_image_url, ''),
				COALESCE(cover_image_public_id, ''),
				COALESCE(description, ''),
				release_date,
				is_published,
				created_at,
				updated_at
		`,
		releaseID,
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
		return models.Release{},
			models.CatalogReleaseValidation{},
			err
	}

	err = insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorUserID,

			Action: AuditActionCatalogReleasePublish,

			TargetType: AuditTargetRelease,

			TargetID: strconv.Itoa(release.ID),

			Metadata: map[string]string{
				"artist_id": strconv.Itoa(
					release.ArtistID,
				),

				"release_type": string(
					release.ReleaseType,
				),

				"track_count": strconv.Itoa(
					len(tracks),
				),
			},
		},
	)
	if err != nil {
		return models.Release{},
			models.CatalogReleaseValidation{},
			err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.Release{},
			models.CatalogReleaseValidation{},
			err
	}

	return release,
		validation,
		nil
}
