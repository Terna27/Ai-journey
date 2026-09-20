package services

import (
	"context"
	"errors"
	"testing"

	"music-api/internal/models"
	"music-api/internal/repository"
)

// fakeAdminLiveRepo is an in-memory AdminLiveRepo used to verify
// the live moderation rules without connecting to PostgreSQL.
type fakeAdminLiveRepo struct {
	sessions map[string]models.PodcastLiveSession

	// episodeStatus mirrors the podcast_episodes side of the
	// session <-> episode state machine.
	episodeStatus map[int64]string

	listFilters []models.AdminLiveListFilters

	audit []fakeAdminAudit
}

func newFakeAdminLiveRepo() *fakeAdminLiveRepo {
	return &fakeAdminLiveRepo{
		sessions:      map[string]models.PodcastLiveSession{},
		episodeStatus: map[int64]string{},
	}
}

func (r *fakeAdminLiveRepo) ListAdminLiveSessions(
	ctx context.Context,
	filters models.AdminLiveListFilters,
) ([]models.AdminLiveSessionSummary, error) {
	r.listFilters = append(
		r.listFilters,
		filters,
	)

	return []models.AdminLiveSessionSummary{}, nil
}

func (r *fakeAdminLiveRepo) CountAdminLiveSessions(
	ctx context.Context,
	filters models.AdminLiveListFilters,
) (int64, error) {
	return int64(len(r.sessions)), nil
}

func (r *fakeAdminLiveRepo) ForceEndLiveSession(
	ctx context.Context,
	sessionID string,
	actorID int,
) (models.PodcastLiveSession, error) {
	session, ok := r.sessions[sessionID]

	if !ok {
		return models.PodcastLiveSession{},
			repository.ErrPodcastLiveSessionNotFound
	}

	if session.Status != models.PodcastLiveStatusLive {
		return models.PodcastLiveSession{},
			repository.ErrPodcastLiveSessionNotLive
	}

	episodeStatus, ok := r.episodeStatus[session.EpisodeID]

	if !ok || episodeStatus != "LIVE" {
		return models.PodcastLiveSession{},
			repository.ErrPodcastLiveEpisodeInconsistent
	}

	session.Status = models.PodcastLiveStatusEnded
	r.sessions[sessionID] = session
	r.episodeStatus[session.EpisodeID] = "ENDED"

	r.audit = append(
		r.audit,
		fakeAdminAudit{
			ActorUserID: actorID,
			Action:      repository.AuditActionLiveForceEnd,
			TargetType:  repository.AuditTargetLiveBroadcast,
			TargetID:    sessionID,
		},
	)

	return session, nil
}

func newAdminLiveServiceForTest() (*AdminLiveService, *fakeAdminLiveRepo) {
	repo := newFakeAdminLiveRepo()

	repo.sessions["11111111-1111-4111-8111-111111111111"] =
		models.PodcastLiveSession{
			ID:         "11111111-1111-4111-8111-111111111111",
			EpisodeID:  10,
			HostUserID: 1,
			Status:     models.PodcastLiveStatusLive,
		}

	repo.episodeStatus[10] = "LIVE"

	repo.sessions["22222222-2222-4222-8222-222222222222"] =
		models.PodcastLiveSession{
			ID:         "22222222-2222-4222-8222-222222222222",
			EpisodeID:  20,
			HostUserID: 1,
			Status:     models.PodcastLiveStatusScheduled,
		}

	repo.episodeStatus[20] = "SCHEDULED"

	return NewAdminLiveService(
		repo,
	), repo
}

func TestAdminForceEndLiveSession(
	t *testing.T,
) {
	service, repo :=
		newAdminLiveServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	sessionID :=
		"11111111-1111-4111-8111-111111111111"

	session, err := service.ForceEndLiveSession(
		context.Background(),
		actor,
		sessionID,
	)

	if err != nil {
		t.Fatalf(
			"ForceEndLiveSession returned error: %v",
			err,
		)
	}

	if session.Status != models.PodcastLiveStatusEnded {
		t.Fatalf(
			"expected session ENDED, got %s",
			session.Status,
		)
	}

	if status := repo.episodeStatus[10]; status != "ENDED" {
		t.Fatalf(
			"expected episode 10 ENDED, got %s",
			status,
		)
	}
}

func TestAdminForceEndLiveSessionNotLive(
	t *testing.T,
) {
	service, _ :=
		newAdminLiveServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	err := func() error {
		_, err := service.ForceEndLiveSession(
			context.Background(),
			actor,
			"22222222-2222-4222-8222-222222222222",
		)
		return err
	}()

	if !errors.Is(
		err,
		repository.ErrPodcastLiveSessionNotLive,
	) {
		t.Fatalf(
			"expected ErrPodcastLiveSessionNotLive, got %v",
			err,
		)
	}
}

func TestAdminForceEndLiveSessionUnknownID(
	t *testing.T,
) {
	service, _ :=
		newAdminLiveServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	_, err := service.ForceEndLiveSession(
		context.Background(),
		actor,
		"99999999-9999-4999-8999-999999999999",
	)

	if !errors.Is(
		err,
		repository.ErrPodcastLiveSessionNotFound,
	) {
		t.Fatalf(
			"expected ErrPodcastLiveSessionNotFound, got %v",
			err,
		)
	}
}

func TestAdminForceEndLiveSessionInvalidID(
	t *testing.T,
) {
	service, _ :=
		newAdminLiveServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	_, err := service.ForceEndLiveSession(
		context.Background(),
		actor,
		"not-a-uuid",
	)

	if !errors.Is(
		err,
		repository.ErrPodcastLiveSessionNotFound,
	) {
		t.Fatalf(
			"expected ErrPodcastLiveSessionNotFound, got %v",
			err,
		)
	}
}

func TestAdminListLiveSessionsRejectsBadStatus(
	t *testing.T,
) {
	service, _ :=
		newAdminLiveServiceForTest()

	_, err := service.ListLiveSessions(
		context.Background(),
		"",
		"CANCELLED",
		1,
		20,
	)

	if !IsAdminValidationError(
		err,
	) {
		t.Fatalf(
			"expected validation error, got %v",
			err,
		)
	}
}

func TestAdminListLiveSessionsNormalizesDefaults(
	t *testing.T,
) {
	service, repo :=
		newAdminLiveServiceForTest()

	_, err := service.ListLiveSessions(
		context.Background(),
		"",
		"LIVE",
		0,
		500,
	)

	if err != nil {
		t.Fatalf(
			"ListLiveSessions returned error: %v",
			err,
		)
	}

	if len(repo.listFilters) != 1 {
		t.Fatalf(
			"expected one list call, got %d",
			len(repo.listFilters),
		)
	}

	filters := repo.listFilters[0]

	if filters.Status != "LIVE" {
		t.Fatalf(
			"expected status LIVE, got %q",
			filters.Status,
		)
	}

	if filters.Page != 1 {
		t.Fatalf(
			"expected page 1, got %d",
			filters.Page,
		)
	}

	if filters.Limit != adminMaxContentPageSize {
		t.Fatalf(
			"expected limit clamped to %d, got %d",
			adminMaxContentPageSize,
			filters.Limit,
		)
	}
}

// TestAdminForceEndLiveSessionRecordsAuditEntry verifies that a
// force-end records the audit entry carrying the acting admin's ID.
func TestAdminForceEndLiveSessionRecordsAuditEntry(
	t *testing.T,
) {
	service, repo :=
		newAdminLiveServiceForTest()

	sessionID := "11111111-1111-4111-8111-111111111111"

	_, err := service.ForceEndLiveSession(
		context.Background(),
		AdminActor{
			UserID:       3,
			PlatformRole: models.PlatformRoleAdmin,
		},
		sessionID,
	)

	if err != nil {
		t.Fatalf(
			"ForceEndLiveSession returned error: %v",
			err,
		)
	}

	if len(repo.audit) != 1 {
		t.Fatalf(
			"expected 1 audit entry, got %d",
			len(repo.audit),
		)
	}

	entry := repo.audit[0]

	if entry.ActorUserID != 3 {
		t.Fatalf(
			"expected actor 3, got %d",
			entry.ActorUserID,
		)
	}

	if entry.Action != repository.AuditActionLiveForceEnd {
		t.Fatalf(
			"expected action %q, got %q",
			repository.AuditActionLiveForceEnd,
			entry.Action,
		)
	}

	if entry.TargetType != repository.AuditTargetLiveBroadcast {
		t.Fatalf(
			"expected target type %q, got %q",
			repository.AuditTargetLiveBroadcast,
			entry.TargetType,
		)
	}

	if entry.TargetID != sessionID {
		t.Fatalf(
			"expected target id %q, got %q",
			sessionID,
			entry.TargetID,
		)
	}
}
