package services

import (
	"context"
	"strings"

	"music-api/internal/models"
	"music-api/internal/repository"
)

// AdminLiveRepo defines the live-session repository operations
// required by AdminLiveService. It is satisfied by
// *repository.AdminRepository.
type AdminLiveRepo interface {
	ListAdminLiveSessions(
		ctx context.Context,
		filters models.AdminLiveListFilters,
	) ([]models.AdminLiveSessionSummary, error)

	CountAdminLiveSessions(
		ctx context.Context,
		filters models.AdminLiveListFilters,
	) (int64, error)

	ForceEndLiveSession(
		ctx context.Context,
		sessionID string,
		actorID int,
	) (models.PodcastLiveSession, error)
}

// AdminLiveService implements the admin live moderation rules:
// visibility over every scheduled, live, and recently-ended
// broadcast, and a secure force-end that keeps
// podcast_live_sessions and podcast_episodes consistent.
//
// LIMITATION: the live audio provider abstraction (Phase 4.2)
// only mints participant tokens — it exposes no room-termination
// API. Force-end therefore changes the database state first (the
// source of truth): the session and episode become ENDED and the
// public API stops minting listener tokens for the room. The
// provider room itself stays open until participants disconnect
// or their short-lived tokens expire.
type AdminLiveService struct {
	adminRepo AdminLiveRepo
}

func NewAdminLiveService(
	adminRepo AdminLiveRepo,
) *AdminLiveService {
	return &AdminLiveService{
		adminRepo: adminRepo,
	}
}

// ListLiveSessions returns one page of live sessions with their
// episode, podcast, and host context.
func (s *AdminLiveService) ListLiveSessions(
	ctx context.Context,
	search string,
	status string,
	page int,
	limit int,
) (models.AdminLiveList, error) {
	switch status {
	case "", "SCHEDULED", "LIVE", "ENDED":
	default:
		return models.AdminLiveList{},
			newAdminValidationError(
				"status must be SCHEDULED, LIVE, or ENDED",
			)
	}

	if page < 1 {
		page = 1
	}

	if limit < 1 {
		limit = adminDefaultContentPageSize
	}

	if limit > adminMaxContentPageSize {
		limit = adminMaxContentPageSize
	}

	filters := models.AdminLiveListFilters{
		Search: strings.TrimSpace(search),
		Status: status,
		Page:   page,
		Limit:  limit,
	}

	sessions, err :=
		s.adminRepo.ListAdminLiveSessions(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminLiveList{}, err
	}

	total, err :=
		s.adminRepo.CountAdminLiveSessions(
			ctx,
			filters,
		)

	if err != nil {
		return models.AdminLiveList{}, err
	}

	return models.AdminLiveList{
		Sessions: sessions,
		Total:    total,
		Page:     page,
		Limit:    limit,
	}, nil
}

// ForceEndLiveSession ends a running broadcast regardless of
// host ownership. Only a LIVE session can be force-ended; a
// scheduled one is not a broadcast yet and an ended one needs no
// intervention.
func (s *AdminLiveService) ForceEndLiveSession(
	ctx context.Context,
	actor AdminActor,
	sessionID string,
) (models.PodcastLiveSession, error) {
	if !isPodcastLiveSessionID(sessionID) {
		return models.PodcastLiveSession{},
			repository.ErrPodcastLiveSessionNotFound
	}

	return s.adminRepo.ForceEndLiveSession(
		ctx,
		sessionID,
		actor.UserID,
	)
}
