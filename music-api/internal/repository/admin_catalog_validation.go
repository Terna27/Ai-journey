package repository

import (
	"context"

	"music-api/internal/models"
)

func (r *AdminCatalogRepository) GetReleaseDetailsForCatalog(
	ctx context.Context,
	releaseID int,
) (models.ReleaseDetails, error) {
	var release models.Release

	err := r.db.QueryRow(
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
		return models.ReleaseDetails{}, err
	}

	rows, err := r.db.Query(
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
		return models.ReleaseDetails{}, err
	}
	defer rows.Close()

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
			return models.ReleaseDetails{}, err
		}

		tracks = append(
			tracks,
			music,
		)
	}

	if err := rows.Err(); err != nil {
		return models.ReleaseDetails{}, err
	}

	return models.ReleaseDetails{
		Release: release,
		Tracks:  tracks,
	}, nil
}
