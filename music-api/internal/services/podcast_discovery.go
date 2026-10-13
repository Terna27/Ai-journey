package services

import (
	"context"
	"crypto/sha256"
	"fmt"
	"music-api/internal/repository"
)

func (s *PodcastService) MonthlyPodcasts(ctx context.Context) ([]repository.MonthlyPodcast, error) {
	return s.repo.MonthlyPodcasts(ctx)
}
func (s *PodcastService) RecordPodcastVisit(ctx context.Context, id int64, visitor string) error {
	hash := sha256.Sum256([]byte(visitor))
	return s.repo.RecordPodcastVisit(ctx, id, fmt.Sprintf("%x", hash))
}
