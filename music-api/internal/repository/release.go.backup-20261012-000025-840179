package repository

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"music-api/internal/models"
)

var (
	ErrReleaseTrackNotOwned = errors.New(
		"track does not belong to artist",
	)

	ErrReleaseTrackAlreadyAssigned = errors.New(
		"track already belongs to another release",
	)
)

type ReleaseRepository struct {
	db *pgxpool.Pool
}

func NewReleaseRepository(
	db *pgxpool.Pool,
) *ReleaseRepository {
	return &ReleaseRepository{
		db: db,
	}
}

func (r *ReleaseRepository) Create(
	ctx context.Context,
	release models.Release,
) (models.Release, error) {
	query := `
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
                        FALSE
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
	`

	err := r.db.QueryRow(
		ctx,
		query,
		release.ArtistID,
		release.Title,
		release.ReleaseType,
		release.CoverImageURL,
		release.CoverImagePublicID,
		release.Description,
		release.ReleaseDate,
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

	return release, nil
}

func (r *ReleaseRepository) GetByID(
	ctx context.Context,
	id int,
) (models.Release, error) {
	var release models.Release

	query := `
		SELECT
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
		FROM releases
		WHERE id = $1
	`

	err := r.db.QueryRow(
		ctx,
		query,
		id,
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

	return release, nil
}

func (r *ReleaseRepository) GetByArtistID(
	ctx context.Context,
	artistID int,
) ([]models.Release, error) {
	query := `
		SELECT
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
		FROM releases
		WHERE artist_id = $1
		ORDER BY
			release_date DESC NULLS LAST,
			created_at DESC
	`

	rows, err := r.db.Query(
		ctx,
		query,
		artistID,
	)
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	releases := make(
		[]models.Release,
		0,
	)

	for rows.Next() {
		var release models.Release

		err := rows.Scan(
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
			return nil, err
		}

		releases = append(
			releases,
			release,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return releases, nil
}

// GetPublicByID returns one release for public pages. A moderated
// (hidden) release is treated as not found. Owner-scoped code paths
// use GetByID so creators keep full control of hidden releases.
func (r *ReleaseRepository) GetPublicByID(
	ctx context.Context,
	id int,
) (models.Release, error) {
	var release models.Release

	query := `
		SELECT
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
		FROM releases
		WHERE id = $1
			AND is_published = TRUE
			AND (
				release_date IS NULL
				OR release_date <= NOW()
			)
			AND NOT is_moderated
	`

	err := r.db.QueryRow(
		ctx,
		query,
		id,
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

	return release, nil
}

// GetPublicByArtistID lists an artist's releases for public pages,
// excluding moderated releases.
func (r *ReleaseRepository) GetPublicByArtistID(
	ctx context.Context,
	artistID int,
) ([]models.Release, error) {
	query := `
		SELECT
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
		FROM releases
		WHERE artist_id = $1
			AND is_published = TRUE
			AND (
				release_date IS NULL
				OR release_date <= NOW()
			)
			AND NOT is_moderated
		ORDER BY
			release_date DESC NULLS LAST,
			created_at DESC
	`

	rows, err := r.db.Query(
		ctx,
		query,
		artistID,
	)
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	releases := make(
		[]models.Release,
		0,
	)

	for rows.Next() {
		var release models.Release

		err := rows.Scan(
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
			return nil, err
		}

		releases = append(
			releases,
			release,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return releases, nil
}

func (r *ReleaseRepository) GetTracks(
	ctx context.Context,
	releaseID int,
) ([]models.Music, error) {
	query := `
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
	`

	rows, err := r.db.Query(
		ctx,
		query,
		releaseID,
	)
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	tracks := make(
		[]models.Music,
		0,
	)

	for rows.Next() {
		var music models.Music

		err := rows.Scan(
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
			return nil, err
		}

		tracks = append(
			tracks,
			music,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return tracks, nil
}

// GetPublicTracks returns a release's tracks for public pages,
// excluding moderated tracks.
func (r *ReleaseRepository) GetPublicTracks(
	ctx context.Context,
	releaseID int,
) ([]models.Music, error) {
	query := `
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
			AND NOT is_moderated
			AND EXISTS (
				SELECT 1
				FROM releases r
				WHERE r.id = music.release_id
					AND r.is_published = TRUE
					AND (
						r.release_date IS NULL
						OR r.release_date <= NOW()
					)
					AND NOT r.is_moderated
			)
		ORDER BY
			track_number ASC NULLS LAST,
			id ASC
	`

	rows, err := r.db.Query(
		ctx,
		query,
		releaseID,
	)
	if err != nil {
		return nil, err
	}

	defer rows.Close()

	tracks := make(
		[]models.Music,
		0,
	)

	for rows.Next() {
		var music models.Music

		err := rows.Scan(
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
			return nil, err
		}

		tracks = append(
			tracks,
			music,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return tracks, nil
}

func (r *ReleaseRepository) AddTrack(
	ctx context.Context,
	releaseID int,
	artistID int,
	musicID int,
	trackNumber int,
) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var isPublished bool

	err = tx.QueryRow(
		ctx,
		`
		SELECT is_published
		FROM releases
		WHERE id = $1
		  AND artist_id = $2
		FOR UPDATE
		`,
		releaseID,
		artistID,
	).Scan(
		&isPublished,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return pgx.ErrNoRows
		}

		return err
	}

	if isPublished {
		return ErrReleasePublishedLocked
	}

	commandTag, err := tx.Exec(
		ctx,
		`
		UPDATE music
		SET
			release_id = $1,
			track_number = $2
		WHERE id = $3
		  AND artist_id = $4
		  AND release_id IS NULL
		`,
		releaseID,
		trackNumber,
		musicID,
		artistID,
	)

	if err != nil {
		return err
	}

	if commandTag.RowsAffected() == 1 {
		if err := tx.Commit(ctx); err != nil {
			return err
		}

		return nil
	}

	var existingArtistID *int
	var existingReleaseID *int

	err = tx.QueryRow(
		ctx,
		`
		SELECT
			artist_id,
			release_id
		FROM music
		WHERE id = $1
		`,
		musicID,
	).Scan(
		&existingArtistID,
		&existingReleaseID,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return pgx.ErrNoRows
		}

		return err
	}

	if existingArtistID == nil ||
		*existingArtistID != artistID {

		return ErrReleaseTrackNotOwned
	}

	if existingReleaseID != nil {
		return ErrReleaseTrackAlreadyAssigned
	}

	return pgx.ErrNoRows
}

func (r *ReleaseRepository) RemoveTrack(
	ctx context.Context,
	releaseID int,
	artistID int,
	musicID int,
) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var isPublished bool

	err = tx.QueryRow(
		ctx,
		`
		SELECT is_published
		FROM releases
		WHERE id = $1
		  AND artist_id = $2
		FOR UPDATE
		`,
		releaseID,
		artistID,
	).Scan(
		&isPublished,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return pgx.ErrNoRows
		}

		return err
	}

	if isPublished {
		return ErrReleasePublishedLocked
	}

	commandTag, err := tx.Exec(
		ctx,
		`
		UPDATE music
		SET
			release_id = NULL,
			track_number = NULL
		WHERE id = $1
		  AND artist_id = $2
		  AND release_id = $3
		`,
		musicID,
		artistID,
		releaseID,
	)

	if err != nil {
		return err
	}

	if commandTag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}

	if err := tx.Commit(ctx); err != nil {
		return err
	}

	return nil
}

func (r *ReleaseRepository) Update(
	ctx context.Context,
	release models.Release,
) (models.Release, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return models.Release{}, err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var isPublished bool

	err = tx.QueryRow(
		ctx,
		`
		SELECT is_published
		FROM releases
		WHERE id = $1
		  AND artist_id = $2
		FOR UPDATE
		`,
		release.ID,
		release.ArtistID,
	).Scan(
		&isPublished,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return models.Release{}, pgx.ErrNoRows
		}

		return models.Release{}, err
	}

	if isPublished {
		return models.Release{},
			ErrReleasePublishedLocked
	}

	err = tx.QueryRow(
		ctx,
		`
		UPDATE releases
		SET
			title = $1,
			release_type = $2,
			cover_image_url = $3,
			cover_image_public_id = $4,
			description = $5,
			release_date = $6,
			updated_at = NOW()
		WHERE id = $7
		  AND artist_id = $8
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
		release.Title,
		release.ReleaseType,
		release.CoverImageURL,
		release.CoverImagePublicID,
		release.Description,
		release.ReleaseDate,
		release.ID,
		release.ArtistID,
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

	if err := tx.Commit(ctx); err != nil {
		return models.Release{}, err
	}

	return release, nil
}
func (r *ReleaseRepository) Delete(
	ctx context.Context,
	id int,
	artistID int,
) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var isPublished bool

	err = tx.QueryRow(
		ctx,
		`
		SELECT is_published
		FROM releases
		WHERE id = $1
		  AND artist_id = $2
		FOR UPDATE
		`,
		id,
		artistID,
	).Scan(
		&isPublished,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return pgx.ErrNoRows
		}

		return err
	}

	if isPublished {
		return ErrReleasePublishedLocked
	}

	_, err = tx.Exec(
		ctx,
		`
		UPDATE music
		SET
			release_id = NULL,
			track_number = NULL
		WHERE release_id = $1
		`,
		id,
	)
	if err != nil {
		return err
	}

	commandTag, err := tx.Exec(
		ctx,
		`
		DELETE FROM releases
		WHERE id = $1
		  AND artist_id = $2
		`,
		id,
		artistID,
	)
	if err != nil {
		return err
	}

	if commandTag.RowsAffected() == 0 {
		return pgx.ErrNoRows
	}

	if err := tx.Commit(ctx); err != nil {
		return err
	}

	return nil
}
