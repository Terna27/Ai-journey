package services

import (
	"context"
	"errors"
	"testing"
	"time"

	"music-api/internal/models"

	"github.com/jackc/pgx/v5"
)

// fakes for ReportService target validation: each returns exactly
// one existing row keyed by ID.

type fakeReportUserLookup struct {
	missing bool
}

func (f fakeReportUserLookup) GetByID(
	ctx context.Context,
	id int,
) (models.User, error) {
	if f.missing {
		return models.User{}, pgx.ErrNoRows
	}

	return models.User{ID: id}, nil
}

type fakeReportArtistLookup struct {
	missing bool
}

func (f fakeReportArtistLookup) GetByID(
	ctx context.Context,
	id int,
) (models.Artist, error) {
	if f.missing {
		return models.Artist{}, pgx.ErrNoRows
	}

	return models.Artist{ID: id}, nil
}

type fakeReportTrackLookup struct {
	missing bool
}

func (f fakeReportTrackLookup) GetByID(
	ctx context.Context,
	id int,
) (models.Music, error) {
	if f.missing {
		return models.Music{}, pgx.ErrNoRows
	}

	return models.Music{ID: id}, nil
}

type fakeReportReleaseLookup struct {
	missing bool
}

func (f fakeReportReleaseLookup) GetByID(
	ctx context.Context,
	id int,
) (models.Release, error) {
	if f.missing {
		return models.Release{}, pgx.ErrNoRows
	}

	return models.Release{ID: id}, nil
}

type fakeReportPodcastLookup struct {
	missing bool
}

func (f fakeReportPodcastLookup) GetPodcastByID(
	ctx context.Context,
	id int64,
) (models.Podcast, error) {
	if f.missing {
		return models.Podcast{}, pgx.ErrNoRows
	}

	return models.Podcast{ID: id}, nil
}

func (f fakeReportPodcastLookup) GetEpisodeByID(
	ctx context.Context,
	id int64,
) (models.PodcastEpisode, error) {
	if f.missing {
		return models.PodcastEpisode{}, pgx.ErrNoRows
	}

	return models.PodcastEpisode{ID: id}, nil
}

type fakeReportLiveLookup struct {
	missing bool
}

func (f fakeReportLiveLookup) GetLiveSessionByID(
	ctx context.Context,
	sessionID string,
) (models.PodcastLiveSession, error) {
	if f.missing {
		return models.PodcastLiveSession{}, pgx.ErrNoRows
	}

	return models.PodcastLiveSession{
		ID: sessionID,
	}, nil
}

// fakeReportRepo records submitted reports and simulates the
// rolling-hour rate limit.
type fakeReportRepo struct {
	reports     []models.Report
	recentCount int64
}

func (r *fakeReportRepo) CreateReport(
	ctx context.Context,
	report models.Report,
) (models.Report, error) {
	report.ID = int64(len(r.reports) + 1)
	report.Status = models.ReportStatusOpen
	r.reports = append(
		r.reports,
		report,
	)

	return report, nil
}

func (r *fakeReportRepo) CountRecentReportsByReporter(
	ctx context.Context,
	reporterUserID int,
	since time.Time,
) (int64, error) {
	return r.recentCount, nil
}

func newReportServiceForTest(
	missing bool,
	recentCount int64,
) (*ReportService, *fakeReportRepo) {
	repo := &fakeReportRepo{
		recentCount: recentCount,
	}

	return NewReportService(
		repo,
		fakeReportUserLookup{missing: missing},
		fakeReportArtistLookup{missing: missing},
		fakeReportTrackLookup{missing: missing},
		fakeReportReleaseLookup{missing: missing},
		fakeReportPodcastLookup{missing: missing},
		fakeReportLiveLookup{missing: missing},
	), repo
}

func TestCreateReportValidUserTarget(
	t *testing.T,
) {
	service, repo :=
		newReportServiceForTest(
			false,
			0,
		)

	report, err := service.CreateReport(
		context.Background(),
		7,
		"USER",
		"42",
		"SPAM",
		"This account is spamming every comment section.",
	)

	if err != nil {
		t.Fatalf(
			"CreateReport returned error: %v",
			err,
		)
	}

	if report.TargetType != models.ReportTargetUser {
		t.Fatalf(
			"expected USER target, got %s",
			report.TargetType,
		)
	}

	if len(repo.reports) != 1 {
		t.Fatalf(
			"expected one stored report, got %d",
			len(repo.reports),
		)
	}
}

func TestCreateReportUnknownTarget(
	t *testing.T,
) {
	service, _ :=
		newReportServiceForTest(
			true,
			0,
		)

	_, err := service.CreateReport(
		context.Background(),
		7,
		"USER",
		"42",
		"SPAM",
		"This account is spamming every comment section.",
	)

	if !errors.Is(
		err,
		ErrReportTargetNotFound,
	) {
		t.Fatalf(
			"expected ErrReportTargetNotFound, got %v",
			err,
		)
	}
}

func TestCreateReportInvalidTargetType(
	t *testing.T,
) {
	service, _ :=
		newReportServiceForTest(
			false,
			0,
		)

	_, err := service.CreateReport(
		context.Background(),
		7,
		"PLAYLIST",
		"42",
		"SPAM",
		"This playlist is spamming every comment section.",
	)

	if !IsReportValidationError(
		err,
	) {
		t.Fatalf(
			"expected validation error, got %v",
			err,
		)
	}
}

func TestCreateReportInvalidCategory(
	t *testing.T,
) {
	service, _ :=
		newReportServiceForTest(
			false,
			0,
		)

	_, err := service.CreateReport(
		context.Background(),
		7,
		"USER",
		"42",
		"MEAN",
		"This account is spamming every comment section.",
	)

	if !IsReportValidationError(
		err,
	) {
		t.Fatalf(
			"expected validation error, got %v",
			err,
		)
	}
}

func TestCreateReportShortDescription(
	t *testing.T,
) {
	service, _ :=
		newReportServiceForTest(
			false,
			0,
		)

	_, err := service.CreateReport(
		context.Background(),
		7,
		"USER",
		"42",
		"SPAM",
		"short",
	)

	if !IsReportValidationError(
		err,
	) {
		t.Fatalf(
			"expected validation error, got %v",
			err,
		)
	}
}

func TestCreateReportRateLimited(
	t *testing.T,
) {
	service, _ :=
		newReportServiceForTest(
			false,
			reportMaxPerHour,
		)

	_, err := service.CreateReport(
		context.Background(),
		7,
		"USER",
		"42",
		"SPAM",
		"This account is spamming every comment section.",
	)

	if !errors.Is(
		err,
		ErrReportRateLimited,
	) {
		t.Fatalf(
			"expected ErrReportRateLimited, got %v",
			err,
		)
	}
}

func TestCreateReportNormalizesNumericTargetID(
	t *testing.T,
) {
	service, repo :=
		newReportServiceForTest(
			false,
			0,
		)

	report, err := service.CreateReport(
		context.Background(),
		7,
		"TRACK",
		" 12 ",
		"OTHER",
		"This track contains something worth reviewing.",
	)

	if err != nil {
		t.Fatalf(
			"CreateReport returned error: %v",
			err,
		)
	}

	if report.TargetID != "12" {
		t.Fatalf(
			"expected normalized target ID 12, got %q",
			report.TargetID,
		)
	}

	if repo.reports[0].TargetID != "12" {
		t.Fatalf(
			"expected stored target ID 12, got %q",
			repo.reports[0].TargetID,
		)
	}
}

func TestCreateReportLiveBroadcastUUIDTarget(
	t *testing.T,
) {
	service, _ :=
		newReportServiceForTest(
			false,
			0,
		)

	report, err := service.CreateReport(
		context.Background(),
		7,
		"LIVE_BROADCAST",
		"11111111-1111-4111-8111-111111111111",
		"INAPPROPRIATE_CONTENT",
		"The host is broadcasting inappropriate content right now.",
	)

	if err != nil {
		t.Fatalf(
			"CreateReport returned error: %v",
			err,
		)
	}

	if report.TargetType != models.ReportTargetLiveBroadcast {
		t.Fatalf(
			"expected LIVE_BROADCAST target, got %s",
			report.TargetType,
		)
	}
}

func TestCreateReportLiveBroadcastBadUUID(
	t *testing.T,
) {
	service, _ :=
		newReportServiceForTest(
			false,
			0,
		)

	_, err := service.CreateReport(
		context.Background(),
		7,
		"LIVE_BROADCAST",
		"not-a-uuid",
		"OTHER",
		"The host is broadcasting something worth reviewing.",
	)

	if !errors.Is(
		err,
		ErrReportTargetNotFound,
	) {
		t.Fatalf(
			"expected ErrReportTargetNotFound, got %v",
			err,
		)
	}
}
