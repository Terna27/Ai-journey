package repository

import (
	"context"
	"strconv"

	"music-api/internal/models"
)

func (r *AdminCatalogRepository) CreateTrackForCatalog(
	ctx context.Context,
	actorUserID int,
	releaseID int,
	trackNumber int,
	music models.Music,
) (models.Music, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.Music{}, err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var artistID int
	var artistName string
	var coverImageURL string
	var coverImagePublicID string
	var isPublished bool

	err = tx.QueryRow(
		ctx,
		`
			SELECT
				r.artist_id,
				a.name,
				COALESCE(r.cover_image_url, ''),
				COALESCE(r.cover_image_public_id, ''),
				r.is_published
			FROM releases r
			JOIN artists a
				ON a.id = r.artist_id
			WHERE r.id = $1
			FOR UPDATE OF r
		`,
		releaseID,
	).Scan(
		&artistID,
		&artistName,
		&coverImageURL,
		&coverImagePublicID,
		&isPublished,
	)
	if err != nil {
		return models.Music{}, err
	}

	if isPublished {
		return models.Music{}, ErrReleasePublishedLocked
	}

	query := `
		INSERT INTO music (
			artist_id,
			release_id,
			track_number,
			artist_name,
			song_title,
			genre,
			image_url,
			image_public_id,
			audio_url,
			audio_public_id,
			audio_key
		)
		VALUES (
			$1, $2, $3, $4, $5, $6,
			$7, $8, $9, $10, $11
		)
		RETURNING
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
	`

	err = tx.QueryRow(
		ctx,
		query,
		artistID,
		releaseID,
		trackNumber,
		artistName,
		music.SongTitle,
		music.Genre,
		coverImageURL,
		coverImagePublicID,
		music.AudioURL,
		music.AudioPublicID,
		music.AudioKey,
	).Scan(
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
	)
	if err != nil {
		return models.Music{}, err
	}

	err = insertAuditEntry(
		ctx,
		tx,
		AuditEntry{
			ActorUserID: actorUserID,
			Action:      AuditActionCatalogTrackCreate,
			TargetType:  AuditTargetTrack,
			TargetID:    strconv.Itoa(music.ID),
			Metadata: map[string]string{
				"release_id":   strconv.Itoa(releaseID),
				"artist_id":    strconv.Itoa(artistID),
				"track_number": strconv.Itoa(trackNumber),
				"song_title":   music.SongTitle,
				"genre":        music.Genre,
			},
		},
	)
	if err != nil {
		return models.Music{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return models.Music{}, err
	}

	return music, nil
}
