package services

import (
	"context"
	"errors"

	"music-api/internal/repository"
)

var (
	ErrInvalidReelEngagement = errors.New(
		"invalid reel engagement request",
	)

	ErrReelEngagementNotFound = errors.New(
		"reel not found",
	)
)

type ReelEngagementService struct {
	repo *repository.ReelEngagementRepository
}

func NewReelEngagementService(
	repo *repository.ReelEngagementRepository,
) *ReelEngagementService {
	return &ReelEngagementService{
		repo: repo,
	}
}

func (s *ReelEngagementService) Like(
	ctx context.Context,
	userID int,
	reelID int64,
) (repository.ReelEngagementState, error) {
	if err := validateReelEngagement(
		userID,
		reelID,
	); err != nil {
		return repository.ReelEngagementState{}, err
	}

	state, err :=
		s.repo.Like(
			ctx,
			userID,
			reelID,
		)

	return mapReelEngagementError(
		state,
		err,
	)
}

func (s *ReelEngagementService) Unlike(
	ctx context.Context,
	userID int,
	reelID int64,
) (repository.ReelEngagementState, error) {
	if err := validateReelEngagement(
		userID,
		reelID,
	); err != nil {
		return repository.ReelEngagementState{}, err
	}

	state, err :=
		s.repo.Unlike(
			ctx,
			userID,
			reelID,
		)

	return mapReelEngagementError(
		state,
		err,
	)
}

func (s *ReelEngagementService) Save(
	ctx context.Context,
	userID int,
	reelID int64,
) (repository.ReelEngagementState, error) {
	if err := validateReelEngagement(
		userID,
		reelID,
	); err != nil {
		return repository.ReelEngagementState{}, err
	}

	state, err :=
		s.repo.Save(
			ctx,
			userID,
			reelID,
		)

	return mapReelEngagementError(
		state,
		err,
	)
}

func (s *ReelEngagementService) Unsave(
	ctx context.Context,
	userID int,
	reelID int64,
) (repository.ReelEngagementState, error) {
	if err := validateReelEngagement(
		userID,
		reelID,
	); err != nil {
		return repository.ReelEngagementState{}, err
	}

	state, err :=
		s.repo.Unsave(
			ctx,
			userID,
			reelID,
		)

	return mapReelEngagementError(
		state,
		err,
	)
}

func (s *ReelEngagementService) GetState(
	ctx context.Context,
	userID int,
	reelID int64,
) (repository.ReelEngagementState, error) {
	if err := validateReelEngagement(
		userID,
		reelID,
	); err != nil {
		return repository.ReelEngagementState{}, err
	}

	state, err :=
		s.repo.GetState(
			ctx,
			userID,
			reelID,
		)

	return mapReelEngagementError(
		state,
		err,
	)
}

func validateReelEngagement(
	userID int,
	reelID int64,
) error {
	if userID <= 0 ||
		reelID <= 0 {
		return ErrInvalidReelEngagement
	}

	return nil
}

func mapReelEngagementError(
	state repository.ReelEngagementState,
	err error,
) (repository.ReelEngagementState, error) {
	switch {
	case errors.Is(
		err,
		repository.ErrReelEngagementNotFound,
	):
		return repository.ReelEngagementState{},
			ErrReelEngagementNotFound

	case err != nil:
		return repository.ReelEngagementState{},
			err
	}

	return state, nil
}
