package repository

import (
	"context"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type MoodRepository struct {
	db *pgxpool.Pool
}

func NewMoodRepository(
	db *pgxpool.Pool,
) *MoodRepository {
	return &MoodRepository{
		db: db,
	}
}

func (r *MoodRepository) ListPublic(
	ctx context.Context,
) ([]models.Mood, error) {
	query := `
		SELECT
			m.id,
			m.name,
			m.slug,
			m.description,
			m.is_active,
			m.sort_order,
			COUNT(music.id)::bigint
		FROM moods m
		LEFT JOIN music_moods mm
			ON mm.mood_id = m.id
		LEFT JOIN music music
			ON music.id = mm.music_id
			AND NOT music.is_moderated
		WHERE m.is_active = TRUE
		GROUP BY
			m.id,
			m.name,
			m.slug,
			m.description,
			m.is_active,
			m.sort_order
		ORDER BY
			m.sort_order ASC,
			m.name ASC
	`

	rows, err := r.db.Query(
		ctx,
		query,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	moods := make(
		[]models.Mood,
		0,
	)

	for rows.Next() {
		var mood models.Mood

		if err := rows.Scan(
			&mood.ID,
			&mood.Name,
			&mood.Slug,
			&mood.Description,
			&mood.IsActive,
			&mood.SortOrder,
			&mood.TrackCount,
		); err != nil {
			return nil, err
		}

		moods = append(
			moods,
			mood,
		)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}

	return moods, nil
}

func (r *MoodRepository) GetPublicBySlug(
	ctx context.Context,
	slug string,
) (models.Mood, error) {
	var mood models.Mood

	query := `
		SELECT
			m.id,
			m.name,
			m.slug,
			m.description,
			m.is_active,
			m.sort_order,
			COUNT(music.id)::bigint
		FROM moods m
		LEFT JOIN music_moods mm
			ON mm.mood_id = m.id
		LEFT JOIN music music
			ON music.id = mm.music_id
			AND NOT music.is_moderated
		WHERE
			m.slug = $1
			AND m.is_active = TRUE
		GROUP BY
			m.id,
			m.name,
			m.slug,
			m.description,
			m.is_active,
			m.sort_order
	`

	err := r.db.QueryRow(
		ctx,
		query,
		slug,
	).Scan(
		&mood.ID,
		&mood.Name,
		&mood.Slug,
		&mood.Description,
		&mood.IsActive,
		&mood.SortOrder,
		&mood.TrackCount,
	)

	if err != nil {
		return models.Mood{}, err
	}

	return mood, nil
}

func (r *MoodRepository) TracksBySlug(
	ctx context.Context,
	slug string,
	limit int,
	offset int,
) ([]models.Music, error) {
	query := `
		SELECT
			music.id,
			music.artist_id,
			music.release_id,
			music.track_number,
			music.artist_name,
			music.song_title,
			music.genre,
			COALESCE(music.image_url, ''),
			COALESCE(music.image_public_id, ''),
			COALESCE(music.audio_url, ''),
			COALESCE(music.audio_public_id, ''),
			COALESCE(music.audio_key, ''),
			music.likes,
			music.loves,
			music.rating,
			music.date_posted
		FROM music
		INNER JOIN music_moods mm
			ON mm.music_id = music.id
		INNER JOIN moods mood
			ON mood.id = mm.mood_id
		WHERE
			mood.slug = $1
			AND mood.is_active = TRUE
			AND NOT music.is_moderated
		ORDER BY
			music.date_posted DESC,
			music.id DESC
		LIMIT $2
		OFFSET $3
	`

	rows, err := r.db.Query(
		ctx,
		query,
		slug,
		limit,
		offset,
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

func (r *MoodRepository) ReplaceTrackMoods(
	ctx context.Context,
	musicID int,
	artistID int,
	moodIDs []int64,
) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var exists bool

	err = tx.QueryRow(
		ctx,
		`
			SELECT EXISTS (
				SELECT 1
				FROM music
				WHERE
					id = $1
					AND artist_id = $2
			)
		`,
		musicID,
		artistID,
	).Scan(
		&exists,
	)

	if err != nil {
		return err
	}

	if !exists {
		return pgx.ErrNoRows
	}

	if _, err := tx.Exec(
		ctx,
		`
			DELETE FROM music_moods
			WHERE music_id = $1
		`,
		musicID,
	); err != nil {
		return err
	}

	for _, moodID := range moodIDs {
		commandTag, err := tx.Exec(
			ctx,
			`
				INSERT INTO music_moods (
					music_id,
					mood_id
				)
				SELECT
					$1,
					id
				FROM moods
				WHERE
					id = $2
					AND is_active = TRUE
				ON CONFLICT DO NOTHING
			`,
			musicID,
			moodID,
		)
		if err != nil {
			return err
		}

		if commandTag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
	}

	return tx.Commit(ctx)
}

func (r *MoodRepository) TrackMoods(
	ctx context.Context,
	musicID int,
) ([]models.Mood, error) {
	query := `
		SELECT
			m.id,
			m.name,
			m.slug,
			m.description,
			m.is_active,
			m.sort_order,
			0::bigint
		FROM moods m
		INNER JOIN music_moods mm
			ON mm.mood_id = m.id
		WHERE
			mm.music_id = $1
			AND m.is_active = TRUE
		ORDER BY
			m.sort_order ASC,
			m.name ASC
	`

	rows, err := r.db.Query(
		ctx,
		query,
		musicID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	result := make(
		[]models.Mood,
		0,
	)

	for rows.Next() {
		var mood models.Mood

		if err := rows.Scan(
			&mood.ID,
			&mood.Name,
			&mood.Slug,
			&mood.Description,
			&mood.IsActive,
			&mood.SortOrder,
			&mood.TrackCount,
		); err != nil {
			return nil, err
		}

		result = append(
			result,
			mood,
		)
	}

	return result, rows.Err()
}

func (r *MoodRepository) ValidateMoodIDs(
	ctx context.Context,
	moodIDs []int64,
) error {
	if len(moodIDs) == 0 {
		return pgx.ErrNoRows
	}

	var count int

	err := r.db.QueryRow(
		ctx,
		`
			SELECT COUNT(*)
			FROM moods
			WHERE
				id = ANY($1)
				AND is_active = TRUE
		`,
		moodIDs,
	).Scan(&count)

	if err != nil {
		return err
	}

	if count != len(moodIDs) {
		return pgx.ErrNoRows
	}

	return nil
}

func (r *MoodRepository) ReplaceTrackMoodsAdmin(
	ctx context.Context,
	musicID int,
	moodIDs []int64,
) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}

	defer func() {
		_ = tx.Rollback(ctx)
	}()

	var exists bool

	err = tx.QueryRow(
		ctx,
		`
			SELECT EXISTS (
				SELECT 1
				FROM music
				WHERE id = $1
			)
		`,
		musicID,
	).Scan(&exists)

	if err != nil {
		return err
	}

	if !exists {
		return pgx.ErrNoRows
	}

	if _, err := tx.Exec(
		ctx,
		`
			DELETE FROM music_moods
			WHERE music_id = $1
		`,
		musicID,
	); err != nil {
		return err
	}

	for _, moodID := range moodIDs {
		if _, err := tx.Exec(
			ctx,
			`
				INSERT INTO music_moods (
					music_id,
					mood_id
				)
				VALUES ($1, $2)
				ON CONFLICT DO NOTHING
			`,
			musicID,
			moodID,
		); err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}
