package services

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"music-api/internal/models"
)

var (
	ErrAdminReelNotFound = errors.New("admin reel not found")
)

type AdminReelRepository interface {
	GetByID(
		ctx context.Context,
		id int64,
	) (models.Reel, error)

	Update(
		ctx context.Context,
		reel models.Reel,
	) (models.Reel, error)
}

type AdminReelService struct {
	repo AdminReelRepository
}

func NewAdminReelService(
	repo AdminReelRepository,
) *AdminReelService {
	return &AdminReelService{
		repo: repo,
	}
}

func (s *AdminReelService) GetByID(
	ctx context.Context,
	reelID int64,
) (models.Reel, error) {
	if reelID <= 0 {
		return models.Reel{},
			fmt.Errorf(
				"%w: invalid reel id",
				ErrReelInvalidInput,
			)
	}

	reel, err := s.repo.GetByID(
		ctx,
		reelID,
	)

	if errors.Is(err, pgx.ErrNoRows) {
		return models.Reel{},
			ErrAdminReelNotFound
	}

	if err != nil {
		return models.Reel{}, err
	}

	return reel, nil
}

func (s *AdminReelService) Approve(
	ctx context.Context,
	reelID int64,
) (models.Reel, error) {
	reel, err := s.GetByID(
		ctx,
		reelID,
	)
	if err != nil {
		return models.Reel{}, err
	}

	if reel.ProcessingStatus !=
		models.ReelProcessingReady {
		return models.Reel{},
			fmt.Errorf(
				"%w: reel must be READY before approval",
				ErrReelInvalidInput,
			)
	}

	now := time.Now().UTC()

	reel.ModerationStatus =
		models.ReelModerationApproved

	/*
	 * Approval also publishes the Reel.
	 *
	 * PUBLIC reels become immediately eligible for the
	 * public feed. FOLLOWERS and PRIVATE remain filtered
	 * by their visibility even though they have a
	 * publication timestamp.
	 */
	reel.PublishedAt = &now

	return s.repo.Update(
		ctx,
		reel,
	)
}

func (s *AdminReelService) Reject(
	ctx context.Context,
	reelID int64,
	reason string,
) (models.Reel, error) {
	reason = strings.TrimSpace(reason)

	if len([]rune(reason)) > 500 {
		return models.Reel{},
			fmt.Errorf(
				"%w: reason must not exceed 500 characters",
				ErrReelInvalidInput,
			)
	}

	reel, err := s.GetByID(
		ctx,
		reelID,
	)
	if err != nil {
		return models.Reel{}, err
	}

	reel.ModerationStatus =
		models.ReelModerationRejected

	reel.PublishedAt = nil

	return s.repo.Update(
		ctx,
		reel,
	)
}

func (s *AdminReelService) Block(
	ctx context.Context,
	reelID int64,
	reason string,
) (models.Reel, error) {
	reason = strings.TrimSpace(reason)

	if len([]rune(reason)) > 500 {
		return models.Reel{},
			fmt.Errorf(
				"%w: reason must not exceed 500 characters",
				ErrReelInvalidInput,
			)
	}

	reel, err := s.GetByID(
		ctx,
		reelID,
	)
	if err != nil {
		return models.Reel{}, err
	}

	reel.ModerationStatus =
		models.ReelModerationBlocked

	reel.PublishedAt = nil

	return s.repo.Update(
		ctx,
		reel,
	)
}
