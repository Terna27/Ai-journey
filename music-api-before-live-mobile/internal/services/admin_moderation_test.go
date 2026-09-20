package services

import (
	"context"
	"errors"
	"strconv"
	"strings"
	"testing"

	"music-api/internal/models"
	"music-api/internal/repository"
)

// fakeAdminContentRepo is an in-memory AdminContentRepo used to
// verify the moderation rules without connecting to PostgreSQL.
type fakeAdminContentRepo struct {
	// moderated tracks the hidden state per content key
	// ("track:3", "release:1", ...).
	moderated map[string]bool

	reasons map[string]string

	listFilters []models.AdminContentListFilters

	audit []fakeAdminAudit
}

func newFakeAdminContentRepo() *fakeAdminContentRepo {
	return &fakeAdminContentRepo{
		moderated: map[string]bool{},
		reasons:   map[string]string{},
	}
}

func (r *fakeAdminContentRepo) setModeration(
	key string,
	hide bool,
	reason string,
) error {
	hidden, ok := r.moderated[key]

	if !ok {
		return repository.ErrAdminContentNotFound
	}

	if hide && hidden {
		return repository.ErrAdminContentAlreadyModerated
	}

	if !hide && !hidden {
		return repository.ErrAdminContentNotModerated
	}

	if hide {
		r.moderated[key] = true
		r.reasons[key] = reason
	} else {
		r.moderated[key] = false
		delete(
			r.reasons,
			key,
		)
	}

	return nil
}

func (r *fakeAdminContentRepo) ListAdminTracks(
	ctx context.Context,
	filters models.AdminContentListFilters,
) ([]models.AdminTrackSummary, error) {
	r.listFilters = append(
		r.listFilters,
		filters,
	)

	return []models.AdminTrackSummary{}, nil
}

func (r *fakeAdminContentRepo) CountAdminTracks(
	ctx context.Context,
	filters models.AdminContentListFilters,
) (int64, error) {
	return 0, nil
}

func (r *fakeAdminContentRepo) ListAdminReleases(
	ctx context.Context,
	filters models.AdminContentListFilters,
) ([]models.AdminReleaseSummary, error) {
	return []models.AdminReleaseSummary{}, nil
}

func (r *fakeAdminContentRepo) CountAdminReleases(
	ctx context.Context,
	filters models.AdminContentListFilters,
) (int64, error) {
	return 0, nil
}

func (r *fakeAdminContentRepo) ListAdminArtists(
	ctx context.Context,
	filters models.AdminContentListFilters,
) ([]models.AdminManagedArtist, error) {
	return []models.AdminManagedArtist{}, nil
}

func (r *fakeAdminContentRepo) CountAdminArtists(
	ctx context.Context,
	filters models.AdminContentListFilters,
) (int64, error) {
	return 0, nil
}

func (r *fakeAdminContentRepo) ListAdminPodcasts(
	ctx context.Context,
	filters models.AdminContentListFilters,
) ([]models.AdminManagedPodcast, error) {
	return []models.AdminManagedPodcast{}, nil
}

func (r *fakeAdminContentRepo) CountAdminPodcasts(
	ctx context.Context,
	filters models.AdminContentListFilters,
) (int64, error) {
	return 0, nil
}

func (r *fakeAdminContentRepo) GetAdminPodcast(
	ctx context.Context,
	podcastID int64,
) (models.AdminManagedPodcast, error) {
	if _, ok := r.moderated[podcastKey(podcastID)]; !ok {
		return models.AdminManagedPodcast{},
			repository.ErrAdminContentNotFound
	}

	return models.AdminManagedPodcast{
		Podcast: models.Podcast{
			ID:    podcastID,
			Title: "Test Podcast",
		},
	}, nil
}

func (r *fakeAdminContentRepo) ListAdminEpisodesByPodcast(
	ctx context.Context,
	podcastID int64,
) ([]models.AdminManagedEpisode, error) {
	return []models.AdminManagedEpisode{}, nil
}

func podcastKey(
	podcastID int64,
) string {
	return "podcast:" +
		strconv.FormatInt(
			podcastID,
			10,
		)
}

// recordModerationAudit appends the audit entry the real repository
// writes alongside the moderation change.
func (r *fakeAdminContentRepo) recordModerationAudit(
	key string,
	hide bool,
	actorID int,
) {
	parts := strings.SplitN(
		key,
		":",
		2,
	)

	var action string

	var targetType string

	switch parts[0] {
	case "track":
		targetType = repository.AuditTargetTrack

		if hide {
			action = repository.AuditActionTrackHide
		} else {
			action = repository.AuditActionTrackRestore
		}
	case "release":
		targetType = repository.AuditTargetRelease

		if hide {
			action = repository.AuditActionReleaseHide
		} else {
			action = repository.AuditActionReleaseRestore
		}
	case "artist":
		targetType = repository.AuditTargetArtist

		if hide {
			action = repository.AuditActionArtistHide
		} else {
			action = repository.AuditActionArtistRestore
		}
	case "podcast":
		targetType = repository.AuditTargetPodcast

		if hide {
			action = repository.AuditActionPodcastHide
		} else {
			action = repository.AuditActionPodcastRestore
		}
	default:
		targetType = repository.AuditTargetPodcastEpisode

		if hide {
			action = repository.AuditActionEpisodeHide
		} else {
			action = repository.AuditActionEpisodeRestore
		}
	}

	r.audit = append(
		r.audit,
		fakeAdminAudit{
			ActorUserID: actorID,
			Action:      action,
			TargetType:  targetType,
			TargetID:    parts[1],
		},
	)
}

func (r *fakeAdminContentRepo) SetTrackModeration(
	ctx context.Context,
	trackID int64,
	hide bool,
	reason string,
	actorID int,
) error {
	if err := r.setModeration(
		"track:"+
			strconv.FormatInt(
				trackID,
				10,
			),
		hide,
		reason,
	); err != nil {
		return err
	}

	r.recordModerationAudit(
		"track:"+
			strconv.FormatInt(
				trackID,
				10,
			),
		hide,
		actorID,
	)

	return nil
}

func (r *fakeAdminContentRepo) SetReleaseModeration(
	ctx context.Context,
	releaseID int,
	hide bool,
	reason string,
	actorID int,
) error {
	if err := r.setModeration(
		"release:"+
			strconv.Itoa(releaseID),
		hide,
		reason,
	); err != nil {
		return err
	}

	r.recordModerationAudit(
		"release:"+
			strconv.Itoa(releaseID),
		hide,
		actorID,
	)

	return nil
}

func (r *fakeAdminContentRepo) SetArtistModeration(
	ctx context.Context,
	artistID int,
	hide bool,
	reason string,
	actorID int,
) error {
	if err := r.setModeration(
		"artist:"+
			strconv.Itoa(artistID),
		hide,
		reason,
	); err != nil {
		return err
	}

	r.recordModerationAudit(
		"artist:"+
			strconv.Itoa(artistID),
		hide,
		actorID,
	)

	return nil
}

func (r *fakeAdminContentRepo) SetPodcastModeration(
	ctx context.Context,
	podcastID int64,
	hide bool,
	reason string,
	actorID int,
) error {
	if err := r.setModeration(
		podcastKey(podcastID),
		hide,
		reason,
	); err != nil {
		return err
	}

	r.recordModerationAudit(
		podcastKey(podcastID),
		hide,
		actorID,
	)

	return nil
}

func (r *fakeAdminContentRepo) SetEpisodeModeration(
	ctx context.Context,
	episodeID int64,
	hide bool,
	reason string,
	actorID int,
) error {
	if err := r.setModeration(
		"episode:"+
			strconv.FormatInt(
				episodeID,
				10,
			),
		hide,
		reason,
	); err != nil {
		return err
	}

	r.recordModerationAudit(
		"episode:"+
			strconv.FormatInt(
				episodeID,
				10,
			),
		hide,
		actorID,
	)

	return nil
}

func newAdminModerationServiceForTest() (*AdminModerationService, *fakeAdminContentRepo) {
	repo := newFakeAdminContentRepo()

	// Seed one visible row per content kind.
	repo.moderated["track:5"] = false
	repo.moderated["release:2"] = false
	repo.moderated["artist:3"] = false
	repo.moderated["podcast:4"] = false
	repo.moderated["episode:6"] = false

	return NewAdminModerationService(
		repo,
	), repo
}

func TestAdminHideTrackStoresReason(
	t *testing.T,
) {
	service, repo :=
		newAdminModerationServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	err := service.HideTrack(
		context.Background(),
		actor,
		5,
		"policy violation",
	)

	if err != nil {
		t.Fatalf(
			"HideTrack returned error: %v",
			err,
		)
	}

	if !repo.moderated["track:5"] {
		t.Fatal(
			"expected track 5 to be hidden",
		)
	}

	if repo.reasons["track:5"] != "policy violation" {
		t.Fatalf(
			"expected reason stored, got %q",
			repo.reasons["track:5"],
		)
	}
}

func TestAdminHideTrackAlreadyHidden(
	t *testing.T,
) {
	service, _ :=
		newAdminModerationServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	_ = service.HideTrack(
		context.Background(),
		actor,
		5,
		"first",
	)

	err := service.HideTrack(
		context.Background(),
		actor,
		5,
		"second",
	)

	if !errors.Is(
		err,
		repository.ErrAdminContentAlreadyModerated,
	) {
		t.Fatalf(
			"expected ErrAdminContentAlreadyModerated, got %v",
			err,
		)
	}
}

func TestAdminRestoreTrackNotHidden(
	t *testing.T,
) {
	service, _ :=
		newAdminModerationServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	err := service.RestoreTrack(
		context.Background(),
		actor,
		5,
	)

	if !errors.Is(
		err,
		repository.ErrAdminContentNotModerated,
	) {
		t.Fatalf(
			"expected ErrAdminContentNotModerated, got %v",
			err,
		)
	}
}

func TestAdminHideRestoreTrackRoundTrip(
	t *testing.T,
) {
	service, repo :=
		newAdminModerationServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	err := service.HideTrack(
		context.Background(),
		actor,
		5,
		"spam",
	)

	if err != nil {
		t.Fatalf(
			"HideTrack returned error: %v",
			err,
		)
	}

	err = service.RestoreTrack(
		context.Background(),
		actor,
		5,
	)

	if err != nil {
		t.Fatalf(
			"RestoreTrack returned error: %v",
			err,
		)
	}

	if repo.moderated["track:5"] {
		t.Fatal(
			"expected track 5 to be visible again",
		)
	}

	if _, stillThere :=
		repo.reasons["track:5"]; stillThere {
		t.Fatal(
			"expected reason to be cleared on restore",
		)
	}
}

func TestAdminHideTrackUnknownID(
	t *testing.T,
) {
	service, _ :=
		newAdminModerationServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	err := service.HideTrack(
		context.Background(),
		actor,
		999,
		"whatever",
	)

	if !errors.Is(
		err,
		repository.ErrAdminContentNotFound,
	) {
		t.Fatalf(
			"expected ErrAdminContentNotFound, got %v",
			err,
		)
	}
}

func TestAdminHideTrackReasonTooLong(
	t *testing.T,
) {
	service, _ :=
		newAdminModerationServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	err := service.HideTrack(
		context.Background(),
		actor,
		5,
		strings.Repeat(
			"x",
			501,
		),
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

func TestAdminModerationAllContentKinds(
	t *testing.T,
) {
	service, repo :=
		newAdminModerationServiceForTest()

	actor := AdminActor{
		UserID:       1,
		PlatformRole: models.PlatformRoleAdmin,
	}

	steps := []struct {
		name string
		hide func() error
		key  string
	}{
		{
			name: "release",
			hide: func() error {
				return service.HideRelease(
					context.Background(),
					actor,
					2,
					"copyright",
				)
			},
			key: "release:2",
		},
		{
			name: "artist",
			hide: func() error {
				return service.HideArtist(
					context.Background(),
					actor,
					3,
					"impersonation",
				)
			},
			key: "artist:3",
		},
		{
			name: "podcast",
			hide: func() error {
				return service.HidePodcast(
					context.Background(),
					actor,
					4,
					"policy",
				)
			},
			key: "podcast:4",
		},
		{
			name: "episode",
			hide: func() error {
				return service.HideEpisode(
					context.Background(),
					actor,
					6,
					"policy",
				)
			},
			key: "episode:6",
		},
	}

	for _, step := range steps {
		if err := step.hide(); err != nil {
			t.Fatalf(
				"hide %s returned error: %v",
				step.name,
				err,
			)
		}

		if !repo.moderated[step.key] {
			t.Fatalf(
				"expected %s to be hidden",
				step.name,
			)
		}
	}
}

func TestAdminListTracksRejectsBadVisibility(
	t *testing.T,
) {
	service, _ :=
		newAdminModerationServiceForTest()

	_, err := service.ListTracks(
		context.Background(),
		"",
		"DELETED",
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

func TestAdminListTracksNormalizesDefaults(
	t *testing.T,
) {
	service, repo :=
		newAdminModerationServiceForTest()

	_, err := service.ListTracks(
		context.Background(),
		"  terms  ",
		"",
		0,
		500,
	)

	if err != nil {
		t.Fatalf(
			"ListTracks returned error: %v",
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

	if filters.Visibility != "ALL" {
		t.Fatalf(
			"expected visibility ALL, got %q",
			filters.Visibility,
		)
	}

	if filters.Search != "terms" {
		t.Fatalf(
			"expected trimmed search, got %q",
			filters.Search,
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

func TestAdminGetPodcastDetail(
	t *testing.T,
) {
	service, _ :=
		newAdminModerationServiceForTest()

	detail, err := service.GetPodcastDetail(
		context.Background(),
		4,
	)

	if err != nil {
		t.Fatalf(
			"GetPodcastDetail returned error: %v",
			err,
		)
	}

	if detail.Podcast.ID != 4 {
		t.Fatalf(
			"expected podcast 4, got %d",
			detail.Podcast.ID,
		)
	}
}

func TestAdminGetPodcastDetailUnknownID(
	t *testing.T,
) {
	service, _ :=
		newAdminModerationServiceForTest()

	_, err := service.GetPodcastDetail(
		context.Background(),
		999,
	)

	if !errors.Is(
		err,
		repository.ErrAdminContentNotFound,
	) {
		t.Fatalf(
			"expected ErrAdminContentNotFound, got %v",
			err,
		)
	}
}

// TestAdminHideTrackRecordsAuditEntry verifies that hiding content
// records the audit entry carrying the acting admin's ID.
func TestAdminHideTrackRecordsAuditEntry(
	t *testing.T,
) {
	service, repo :=
		newAdminModerationServiceForTest()

	actor := AdminActor{
		UserID:       7,
		PlatformRole: models.PlatformRoleAdmin,
	}

	if err := service.HideTrack(
		context.Background(),
		actor,
		5,
		"policy violation",
	); err != nil {
		t.Fatalf(
			"HideTrack returned error: %v",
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

	if entry.ActorUserID != 7 {
		t.Fatalf(
			"expected actor 7, got %d",
			entry.ActorUserID,
		)
	}

	if entry.Action != repository.AuditActionTrackHide {
		t.Fatalf(
			"expected action %q, got %q",
			repository.AuditActionTrackHide,
			entry.Action,
		)
	}

	if entry.TargetType != repository.AuditTargetTrack {
		t.Fatalf(
			"expected target type %q, got %q",
			repository.AuditTargetTrack,
			entry.TargetType,
		)
	}

	if entry.TargetID != "5" {
		t.Fatalf(
			"expected target id \"5\", got %q",
			entry.TargetID,
		)
	}
}
