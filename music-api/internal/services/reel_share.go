package services

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"music-api/internal/models"
	"music-api/internal/repository"
)

var (
	ErrInvalidReelShare = errors.New(
		"invalid reel share",
	)

	ErrReelShareNotFound = errors.New(
		"reel not found",
	)
)

type ReelShareService struct {
	repo *repository.ReelShareRepository
}

func NewReelShareService(
	repo *repository.ReelShareRepository,
) *ReelShareService {
	return &ReelShareService{
		repo: repo,
	}
}

func (s *ReelShareService) Record(
	ctx context.Context,
	reelID int64,
	userID int,
	shareTarget string,
) (models.ReelShareResult, error) {
	shareTarget =
		strings.TrimSpace(
			shareTarget,
		)

	if reelID <= 0 ||
		userID <= 0 ||
		utf8.RuneCountInString(
			shareTarget,
		) > 50 {
		return models.ReelShareResult{},
			ErrInvalidReelShare
	}

	result, err :=
		s.repo.Record(
			ctx,
			reelID,
			userID,
			shareTarget,
		)

	if errors.Is(
		err,
		repository.ErrReelShareNotFound,
	) {
		return models.ReelShareResult{},
			ErrReelShareNotFound
	}

	return result, err
}
