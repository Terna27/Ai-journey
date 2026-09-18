package services

import (
	"context"
	"fmt"
	"strings"

	"music-api/internal/models"
	"music-api/internal/repository"
)

type PlatformMoodMediaService struct {
	repo *repository.PlatformMoodMediaRepository
}

func NewPlatformMoodMediaService(
	repo *repository.PlatformMoodMediaRepository,
) *PlatformMoodMediaService {
	return &PlatformMoodMediaService{
		repo: repo,
	}
}

func (s *PlatformMoodMediaService) GetPublic(
	ctx context.Context,
) (models.PlatformMoodMedia, error) {
	return s.repo.Get(ctx)
}

type PlatformMoodVideoUpdateResult struct {
	Media models.PlatformMoodMedia

	PreviousVideoPublicID *string
}

func (s *PlatformMoodMediaService) UpdateVideoForAdmin(
	ctx context.Context,
	actorUserID int,
	videoURL string,
	videoPublicID string,
) (
	PlatformMoodVideoUpdateResult,
	error,
) {
	videoURL =
		strings.TrimSpace(videoURL)

	videoPublicID =
		strings.TrimSpace(
			videoPublicID,
		)

	if actorUserID <= 0 {
		return PlatformMoodVideoUpdateResult{},
			fmt.Errorf(
				"actor user id must be positive",
			)
	}

	if videoURL == "" ||
		videoPublicID == "" {
		return PlatformMoodVideoUpdateResult{},
			fmt.Errorf(
				"uploaded mood video is invalid",
			)
	}

	result, err :=
		s.repo.UpdateVideo(
			ctx,
			actorUserID,
			videoURL,
			videoPublicID,
		)

	if err != nil {
		return PlatformMoodVideoUpdateResult{},
			err
	}

	return PlatformMoodVideoUpdateResult{
		Media: result.Media,

		PreviousVideoPublicID: result.PreviousVideoPublicID,
	}, nil
}
