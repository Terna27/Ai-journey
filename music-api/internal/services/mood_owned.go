package services

import (
	"context"
	"errors"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
)

var ErrTrackMoodNotFound = errors.New(
	"track not found",
)

func (s *MoodService) GetTrackMoodsOwned(
	ctx context.Context,
	musicID int,
	artistID int,
) ([]models.Mood, error) {
	if musicID < 1 ||
		artistID < 1 {
		return nil,
			ErrTrackMoodNotFound
	}

	moods, err :=
		s.repo.TrackMoodsOwned(
			ctx,
			musicID,
			artistID,
		)

	if err != nil {
		if errors.Is(
			err,
			pgx.ErrNoRows,
		) {
			return nil,
				ErrTrackMoodNotFound
		}

		return nil, err
	}

	return moods, nil
}
