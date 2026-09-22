package services

import (
	"context"
	"errors"

	"github.com/google/uuid"

	"music-api/internal/models"
	"music-api/internal/repository"
)

var (
	ErrInvalidReelView = errors.New(
		"invalid reel view progress",
	)

	ErrReelViewNotFound = errors.New(
		"reel not found",
	)

	ErrReelViewForbidden = errors.New(
		"reel view session is not owned by this user",
	)
)

type ReelViewProgressInput struct {
	ReelID int64

	UserID int

	SessionID string

	DurationMS int64
	WatchedMS  int64
	PositionMS int64
}

type ReelViewService struct {
	repo *repository.ReelViewRepository
}

func NewReelViewService(
	repo *repository.ReelViewRepository,
) *ReelViewService {
	return &ReelViewService{
		repo: repo,
	}
}

func (s *ReelViewService) RecordProgress(
	ctx context.Context,
	input ReelViewProgressInput,
) (models.ReelViewSession, error) {
	if input.ReelID <= 0 ||
		input.UserID <= 0 {
		return models.ReelViewSession{},
			ErrInvalidReelView
	}

	if _, err :=
		uuid.Parse(input.SessionID); err != nil {
		return models.ReelViewSession{},
			ErrInvalidReelView
	}

	if input.DurationMS < 0 ||
		input.WatchedMS < 0 ||
		input.PositionMS < 0 {
		return models.ReelViewSession{},
			ErrInvalidReelView
	}

	session, err :=
		s.repo.RecordProgress(
			ctx,
			repository.RecordReelViewProgressInput{
				ReelID: input.ReelID,

				UserID: input.UserID,

				SessionID: input.SessionID,

				DurationMS: input.DurationMS,
				WatchedMS:  input.WatchedMS,
				PositionMS: input.PositionMS,
			},
		)

	switch {
	case errors.Is(
		err,
		repository.ErrReelViewNotFound,
	):
		return models.ReelViewSession{},
			ErrReelViewNotFound

	case errors.Is(
		err,
		repository.ErrReelViewSessionOwnership,
	):
		return models.ReelViewSession{},
			ErrReelViewForbidden

	case errors.Is(
		err,
		repository.ErrReelViewInitialProgress,
	):
		return models.ReelViewSession{},
			ErrInvalidReelView

	case err != nil:
		return models.ReelViewSession{},
			err
	}

	return session, nil
}
