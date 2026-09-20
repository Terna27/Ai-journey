package repository

import (
	"context"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
)

func (r *MoodRepository) TrackMoodsOwned(
	ctx context.Context,
	musicID int,
	artistID int,
) ([]models.Mood, error) {
	var exists bool

	err := r.db.QueryRow(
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
	).Scan(&exists)

	if err != nil {
		return nil, err
	}

	if !exists {
		return nil, pgx.ErrNoRows
	}

	return r.TrackMoods(
		ctx,
		musicID,
	)
}
