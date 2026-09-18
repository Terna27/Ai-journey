package services

import (
	"context"
	"fmt"
	"strings"

	"music-api/internal/models"
	"music-api/internal/repository"
)

type PlatformGenreMediaService struct {
	repo *repository.PlatformGenreMediaRepository
}

func NewPlatformGenreMediaService(
	repo *repository.PlatformGenreMediaRepository,
) *PlatformGenreMediaService {
	return &PlatformGenreMediaService{repo: repo}
}

func (s *PlatformGenreMediaService) GetPublic(
	ctx context.Context,
) (models.PlatformGenreMedia, error) {
	return s.repo.Get(ctx)
}

type PlatformGenreVideoUpdateResult struct {
	Media models.PlatformGenreMedia

	PreviousVideoPublicID *string
}

func (s *PlatformGenreMediaService) UpdateVideoForAdmin(
	ctx context.Context,
	actorUserID int,
	videoURL string,
	videoPublicID string,
) (PlatformGenreVideoUpdateResult, error) {
	videoURL = strings.TrimSpace(videoURL)
	videoPublicID = strings.TrimSpace(videoPublicID)

	if actorUserID <= 0 {
		return PlatformGenreVideoUpdateResult{}, fmt.Errorf(
			"actor user id must be positive",
		)
	}

	if videoURL == "" || videoPublicID == "" {
		return PlatformGenreVideoUpdateResult{}, fmt.Errorf(
			"uploaded genre video is invalid",
		)
	}

	result, err := s.repo.UpdateVideo(
		ctx,
		actorUserID,
		videoURL,
		videoPublicID,
	)
	if err != nil {
		return PlatformGenreVideoUpdateResult{}, err
	}

	return PlatformGenreVideoUpdateResult{
		Media:                 result.Media,
		PreviousVideoPublicID: result.PreviousVideoPublicID,
	}, nil
}
