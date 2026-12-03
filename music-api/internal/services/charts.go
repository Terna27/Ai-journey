package services

import (
	"context"
	"time"

	"music-api/internal/models"
)

// ChartsRepositoryInterface loads rolling Salem-X Top Songs and Top Artists charts.
type ChartsRepositoryInterface interface {
	GetCharts(ctx context.Context, asOf time.Time, limit int) (models.ChartsResult, error)
}

// ChartsService serves rolling 7-day Salem-X Charts.
type ChartsService struct {
	Repo ChartsRepositoryInterface
}

// NewChartsService returns a ChartsService backed by repo.
func NewChartsService(repo ChartsRepositoryInterface) *ChartsService {
	return &ChartsService{Repo: repo}
}

// GetCharts loads Top Songs and Top Artists from the repository using the
// database's current snapshot time.
func (s *ChartsService) GetCharts(ctx context.Context, limit int) (models.ChartsResult, error) {
	if limit <= 0 {
		limit = models.DefaultChartsLimit
	}
	if limit > models.MaxChartsLimit {
		limit = models.MaxChartsLimit
	}
	return s.Repo.GetCharts(ctx, time.Time{}, limit)
}
