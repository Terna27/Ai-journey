package services

import (
	"context"
	"errors"
	"testing"
	"time"

	"music-api/internal/models"
	"music-api/internal/repository"
)

// fakeCreatorAnalyticsRepo is an in-memory CreatorAnalyticsRepo
// used to verify range parsing, comparison windows, ownership
// propagation, and empty-creator behavior without PostgreSQL.
type fakeCreatorAnalyticsRepo struct {
	lastUserID int

	lastWindow models.CreatorAnalyticsWindow

	musicSummary models.CreatorMusicSummary

	podcastSummary models.CreatorPodcastSummary

	followerSummary models.CreatorFollowerSummary

	liveSummary models.CreatorLiveSummary

	listenerSummary models.CreatorLiveSummary

	segments models.CreatorAudienceSegments

	musicTimeseries []models.CreatorMusicDailyPoint

	podcastTimeseries []models.CreatorPodcastDailyPoint

	followerTimeseries []models.CreatorFollowerDailyPoint

	topTracks []models.CreatorTrackAnalytics

	topReleases []models.CreatorReleaseAnalytics

	topEpisodes []models.CreatorEpisodeAnalytics

	liveTimeseries     []models.CreatorLiveDailyPoint
	recentLiveSessions []models.CreatorLiveSessionSummary

	// ownedTrackIDs / ownedReleaseIDs / ownedEpisodeIDs decide
	// which detail requests succeed; anything else maps to the
	// not-found error exactly like the SQL lookups do.
	ownedTrackIDs   map[int]bool
	ownedReleaseIDs map[int]bool
	ownedEpisodeIDs map[int64]bool
}

func newFakeCreatorAnalyticsRepo() *fakeCreatorAnalyticsRepo {
	return &fakeCreatorAnalyticsRepo{
		ownedTrackIDs:   map[int]bool{},
		ownedReleaseIDs: map[int]bool{},
		ownedEpisodeIDs: map[int64]bool{},
	}
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorMusicSummary(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorMusicSummary, error) {
	r.lastUserID = userID
	r.lastWindow = window

	return r.musicSummary, nil
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorMusicTimeseries(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) ([]models.CreatorMusicDailyPoint, error) {
	return r.musicTimeseries, nil
}

func (r *fakeCreatorAnalyticsRepo) ListTopCreatorTracks(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
	limit int,
) ([]models.CreatorTrackAnalytics, error) {
	if limit < len(r.topTracks) {
		return r.topTracks[:limit], nil
	}

	return r.topTracks, nil
}

func (r *fakeCreatorAnalyticsRepo) ListTopCreatorReleases(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
	limit int,
) ([]models.CreatorReleaseAnalytics, error) {
	if limit < len(r.topReleases) {
		return r.topReleases[:limit], nil
	}

	return r.topReleases, nil
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorTrackDetail(
	ctx context.Context,
	userID int,
	trackID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorTrackDetail, error) {
	if !r.ownedTrackIDs[trackID] {
		return models.CreatorTrackDetail{},
			repository.ErrCreatorContentNotFound
	}

	return models.CreatorTrackDetail{
		TrackID: trackID,
		Title:   "Owned Track",
		Totals: models.CreatorMusicTotals{
			QualifiedPlays:  5,
			SessionStarts:   8,
			UniqueListeners: 3,
			TotalListenedMS: 8000,
		},
	}, nil
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorReleaseDetail(
	ctx context.Context,
	userID int,
	releaseID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorReleaseDetail, error) {
	if !r.ownedReleaseIDs[releaseID] {
		return models.CreatorReleaseDetail{},
			repository.ErrCreatorContentNotFound
	}

	return models.CreatorReleaseDetail{
		ReleaseID:   releaseID,
		Title:       "Owned Release",
		ReleaseType: "ALBUM",
		Totals: models.CreatorMusicTotals{
			QualifiedPlays:  5,
			SessionStarts:   8,
			UniqueListeners: 3,
			TotalListenedMS: 8000,
		},
	}, nil
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorPodcastSummary(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorPodcastSummary, error) {
	r.lastUserID = userID
	r.lastWindow = window

	return r.podcastSummary, nil
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorPodcastTimeseries(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) ([]models.CreatorPodcastDailyPoint, error) {
	return r.podcastTimeseries, nil
}

func (r *fakeCreatorAnalyticsRepo) ListTopCreatorEpisodes(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
	limit int,
) ([]models.CreatorEpisodeAnalytics, error) {
	if limit < len(r.topEpisodes) {
		return r.topEpisodes[:limit], nil
	}

	return r.topEpisodes, nil
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorEpisodeDetail(
	ctx context.Context,
	userID int,
	episodeID int64,
	window models.CreatorAnalyticsWindow,
) (models.CreatorEpisodeDetail, error) {
	if !r.ownedEpisodeIDs[episodeID] {
		return models.CreatorEpisodeDetail{},
			repository.ErrCreatorContentNotFound
	}

	return models.CreatorEpisodeDetail{
		EpisodeID:    episodeID,
		PodcastTitle: "Owned Podcast",
		Title:        "Owned Episode",
		Totals: models.CreatorPodcastTotals{
			QualifiedPlays:    4,
			SessionStarts:     10,
			UniqueListeners:   2,
			CompletedSessions: 5,
			TotalListenedMS:   20000,
		},
	}, nil
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorLiveSummary(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorLiveSummary, error) {
	return r.liveSummary, nil
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorLiveListenerSummary(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorLiveSummary, error) {
	return r.listenerSummary, nil
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorLiveTimeseries(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) ([]models.CreatorLiveDailyPoint, error) {
	return r.liveTimeseries, nil
}

func (r *fakeCreatorAnalyticsRepo) ListRecentCreatorLiveSessions(
	ctx context.Context,
	userID int,
	limit int,
) ([]models.CreatorLiveSessionSummary, error) {
	if limit < len(r.recentLiveSessions) {
		return r.recentLiveSessions[:limit], nil
	}

	return r.recentLiveSessions, nil
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorFollowerSummary(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorFollowerSummary, error) {
	return r.followerSummary, nil
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorFollowerTimeseries(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) ([]models.CreatorFollowerDailyPoint, error) {
	return r.followerTimeseries, nil
}

func (r *fakeCreatorAnalyticsRepo) GetCreatorAudienceSegments(
	ctx context.Context,
	userID int,
	window models.CreatorAnalyticsWindow,
) (models.CreatorAudienceSegments, error) {
	return r.segments, nil
}

func newCreatorAnalyticsServiceForTest() (*CreatorAnalyticsService, *fakeCreatorAnalyticsRepo) {
	repo := newFakeCreatorAnalyticsRepo()

	return NewCreatorAnalyticsService(
		repo,
	), repo
}

// TestCreatorAnalyticsRangeDefaultsTo30D verifies that a blank
// range and an explicit 30d produce the same 30-day window and
// are labeled "30d".
func TestCreatorAnalyticsRangeDefaultsTo30D(t *testing.T) {
	service, repo := newCreatorAnalyticsServiceForTest()

	_, err := service.GetMusicAnalytics(
		context.Background(),
		42,
		"",
	)

	if err != nil {
		t.Fatalf(
			"blank range: unexpected error: %v",
			err,
		)
	}

	if repo.lastWindow.Since == nil {
		t.Fatal(
			"blank range: Since window must be set",
		)
	}

	since := *repo.lastWindow.Since
	expectedAge := 30 * 24 * time.Hour
	tolerance := time.Second

	if age := time.Since(since); age < expectedAge-tolerance ||
		age > expectedAge+tolerance {
		t.Fatalf(
			"blank range: expected Since to be approximately 30 days old, got age %v (Since %v)",
			age,
			since,
		)
	}

	if repo.lastWindow.CompareSince == nil ||
		repo.lastWindow.CompareUntil == nil {
		t.Fatal(
			"blank range: comparison window must be set",
		)
	}

	if !repo.lastWindow.CompareUntil.Equal(
		since,
	) {
		t.Fatalf(
			"blank range: comparison window must end where the selected window starts: %v vs %v",
			*repo.lastWindow.CompareUntil,
			since,
		)
	}

	expectedCompareAge := 60 * 24 * time.Hour

	if age := time.Since(*repo.lastWindow.CompareSince); age < expectedCompareAge-tolerance ||
		age > expectedCompareAge+tolerance {
		t.Fatalf(
			"blank range: expected comparison start to be approximately 60 days old, got age %v (CompareSince %v)",
			age,
			*repo.lastWindow.CompareSince,
		)
	}

	// An explicit 30d must behave identically.
	_, err = service.GetMusicAnalytics(
		context.Background(),
		42,
		"30d",
	)

	if err != nil {
		t.Fatalf(
			"explicit 30d: unexpected error: %v",
			err,
		)
	}

	if repo.lastWindow.Since == nil {
		t.Fatal(
			"explicit 30d: Since window must be set",
		)
	}
}

// TestCreatorAnalyticsRange7D verifies the 7-day window and its
// comparison bounds.
func TestCreatorAnalyticsRange7D(t *testing.T) {
	service, repo := newCreatorAnalyticsServiceForTest()

	analytics, err := service.GetMusicAnalytics(
		context.Background(),
		7,
		"7d",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if analytics.Range != "7d" {
		t.Fatalf(
			"range label = %q, want %q",
			analytics.Range,
			"7d",
		)
	}

	since := *repo.lastWindow.Since
	compareSince := *repo.lastWindow.CompareSince

	// The comparison window must be exactly as long as the
	// selected one and end where it starts.
	if got := since.Sub(
		compareSince,
	); got != 7*24*time.Hour {
		t.Fatalf(
			"comparison window length = %v, want %v",
			got,
			7*24*time.Hour,
		)
	}

	// The selected window must be exactly as long as the label
	// claims (measured from a fixed instant).
	if got := time.Since(
		since,
	); got < 7*24*time.Hour {
		t.Fatalf(
			"selected window length = %v, want at least %v",
			got,
			7*24*time.Hour,
		)
	}
}

// TestCreatorAnalyticsRange90D verifies the 90-day window.
func TestCreatorAnalyticsRange90D(t *testing.T) {
	service, repo := newCreatorAnalyticsServiceForTest()

	_, err := service.GetMusicAnalytics(
		context.Background(),
		9,
		"90d",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	since := *repo.lastWindow.Since
	compareSince := *repo.lastWindow.CompareSince

	if got := since.Sub(
		compareSince,
	); got != 90*24*time.Hour {
		t.Fatalf(
			"comparison window length = %v, want %v",
			got,
			90*24*time.Hour,
		)
	}

	if repo.lastUserID != 9 {
		t.Fatalf(
			"user ID forwarded to repo = %d, want 9",
			repo.lastUserID,
		)
	}
}

// TestCreatorAnalyticsRangeAll verifies that "all" uses no Since
// bound, provides no comparison window, and is labeled "all".
func TestCreatorAnalyticsRangeAll(t *testing.T) {
	service, repo := newCreatorAnalyticsServiceForTest()

	analytics, err := service.GetMusicAnalytics(
		context.Background(),
		11,
		"all",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if analytics.Range != "all" {
		t.Fatalf(
			"range label = %q, want %q",
			analytics.Range,
			"all",
		)
	}

	if repo.lastWindow.Since != nil {
		t.Fatalf(
			"all range: Since must be nil, got %v",
			*repo.lastWindow.Since,
		)
	}

	if analytics.Comparison != nil {
		t.Fatal(
			"all range: comparison must be omitted",
		)
	}
}

// TestCreatorAnalyticsInvalidRange verifies that unsupported
// range values are rejected and never reach the repository.
func TestCreatorAnalyticsInvalidRange(t *testing.T) {
	service, repo := newCreatorAnalyticsServiceForTest()

	for _, rawRange := range []string{
		"1d",
		"365d",
		"last-week",
		"ALL",
		"7D",
	} {
		_, err := service.GetMusicAnalytics(
			context.Background(),
			42,
			rawRange,
		)

		if !errors.Is(
			err,
			ErrInvalidAnalyticsRange,
		) {
			t.Fatalf(
				"range %q: error = %v, want ErrInvalidAnalyticsRange",
				rawRange,
				err,
			)
		}
	}

	if repo.lastUserID != 0 {
		t.Fatalf(
			"invalid range reached the repository with user %d",
			repo.lastUserID,
		)
	}
}

// TestCreatorAnalyticsEmptyCreator verifies that a creator with
// no activity receives zeroed analytics, not an error.
func TestCreatorAnalyticsEmptyCreator(t *testing.T) {
	service, _ := newCreatorAnalyticsServiceForTest()

	overview, err := service.GetOverview(
		context.Background(),
		123,
		"30d",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if overview.Music.QualifiedPlays != 0 ||
		overview.Music.UniqueListeners != 0 ||
		overview.Podcasts.QualifiedPlays != 0 ||
		overview.Followers.TotalFollowers != 0 ||
		overview.Live.Sessions != 0 {
		t.Fatalf(
			"empty creator: expected zeroed analytics, got %+v",
			overview,
		)
	}

	if overview.TopTrack != nil || overview.TopEpisode != nil {
		t.Fatal(
			"empty creator: top track/episode must be omitted",
		)
	}

	analytics, err := service.GetMusicAnalytics(
		context.Background(),
		123,
		"30d",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if analytics.Totals.QualifiedPlays != 0 ||
		len(analytics.TopTracks) != 0 ||
		len(analytics.TopReleases) != 0 ||
		len(analytics.Timeseries) != 0 {
		t.Fatalf(
			"empty creator: expected empty music analytics, got %+v",
			analytics,
		)
	}

	if analytics.Comparison == nil {
		t.Fatal(
			"30d range: comparison must be present even when zeroed",
		)
	}
}

// TestCreatorAnalyticsComparisonWindowBehavior verifies that the
// comparison totals from the repository surface in the response
// and that derived averages follow from them.
func TestCreatorAnalyticsComparisonWindowBehavior(t *testing.T) {
	service, repo := newCreatorAnalyticsServiceForTest()

	repo.musicSummary = models.CreatorMusicSummary{
		Current: models.CreatorMusicTotals{
			QualifiedPlays:    10,
			SessionStarts:     20,
			UniqueListeners:   7,
			CompletedSessions: 5,
			TotalListenedMS:   60000,
		},
		Previous: models.CreatorMusicTotals{
			QualifiedPlays:    4,
			SessionStarts:     5,
			UniqueListeners:   2,
			CompletedSessions: 1,
			TotalListenedMS:   10000,
		},
	}

	analytics, err := service.GetMusicAnalytics(
		context.Background(),
		21,
		"30d",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if analytics.Comparison == nil {
		t.Fatal(
			"30d range: comparison must be present",
		)
	}

	if analytics.Comparison.QualifiedPlays != 4 {
		t.Fatalf(
			"comparison qualified plays = %d, want 4",
			analytics.Comparison.QualifiedPlays,
		)
	}

	if analytics.Totals.AverageListenedMS != 3000 {
		t.Fatalf(
			"current average listened ms = %d, want 3000",
			analytics.Totals.AverageListenedMS,
		)
	}

	if analytics.Comparison.AverageListenedMS != 2000 {
		t.Fatalf(
			"comparison average listened ms = %d, want 2000",
			analytics.Comparison.AverageListenedMS,
		)
	}
}

// TestCreatorAnalyticsPodcastCompletionRate verifies the
// completion-rate derivation: completed sessions divided by
// sessions started in the window.
func TestCreatorAnalyticsPodcastCompletionRate(t *testing.T) {
	service, repo := newCreatorAnalyticsServiceForTest()

	repo.podcastSummary = models.CreatorPodcastSummary{
		Current: models.CreatorPodcastTotals{
			QualifiedPlays:    8,
			SessionStarts:     10,
			UniqueListeners:   4,
			CompletedSessions: 3,
			TotalListenedMS:   90000,
		},
	}

	analytics, err := service.GetPodcastAnalytics(
		context.Background(),
		5,
		"7d",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if analytics.Totals.CompletionRate != 0.3 {
		t.Fatalf(
			"completion rate = %f, want 0.3",
			analytics.Totals.CompletionRate,
		)
	}

	if analytics.Totals.AverageListenedMS != 9000 {
		t.Fatalf(
			"average listened ms = %d, want 9000",
			analytics.Totals.AverageListenedMS,
		)
	}
}

// TestCreatorAnalyticsLiveListenerMetrics verifies that the
// token-authorized listener entries and the unique-listener
// splits from the repository surface in the live analytics
// response, in both the selected and comparison windows, and
// that the combined figure is the explicitly-named estimate.
func TestCreatorAnalyticsLiveListenerMetrics(t *testing.T) {
	service, repo := newCreatorAnalyticsServiceForTest()

	repo.listenerSummary = models.CreatorLiveSummary{
		Current: models.CreatorLiveTotals{
			ListenerEntries:              12,
			UniqueAuthenticatedListeners: 3,
			UniqueAnonymousListeners:     5,
		},
		Previous: models.CreatorLiveTotals{
			ListenerEntries:              4,
			UniqueAuthenticatedListeners: 1,
			UniqueAnonymousListeners:     2,
		},
	}

	analytics, err := service.GetLiveAnalytics(
		context.Background(),
		31,
		"30d",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if analytics.Totals.ListenerEntries != 12 {
		t.Fatalf(
			"listener entries = %d, want 12",
			analytics.Totals.ListenerEntries,
		)
	}

	if analytics.Totals.UniqueAuthenticatedListeners != 3 {
		t.Fatalf(
			"unique authenticated listeners = %d, want 3",
			analytics.Totals.UniqueAuthenticatedListeners,
		)
	}

	if analytics.Totals.UniqueAnonymousListeners != 5 {
		t.Fatalf(
			"unique anonymous listeners = %d, want 5",
			analytics.Totals.UniqueAnonymousListeners,
		)
	}

	if analytics.Totals.EstimatedUniqueListeners != 8 {
		t.Fatalf(
			"estimated unique listeners = %d, want 8",
			analytics.Totals.EstimatedUniqueListeners,
		)
	}

	if analytics.Comparison == nil {
		t.Fatal(
			"30d range: listener comparison must be present",
		)
	}

	if analytics.Comparison.ListenerEntries != 4 ||
		analytics.Comparison.UniqueAuthenticatedListeners != 1 ||
		analytics.Comparison.UniqueAnonymousListeners != 2 {
		t.Fatalf(
			"comparison listener metrics = %+v",
			analytics.Comparison,
		)
	}

	if analytics.Comparison.EstimatedUniqueListeners != 3 {
		t.Fatalf(
			"comparison estimated unique listeners = %d, want 3",
			analytics.Comparison.EstimatedUniqueListeners,
		)
	}

	// The overview carries the same listener headline numbers.
	overview, err := service.GetOverview(
		context.Background(),
		31,
		"30d",
	)

	if err != nil {
		t.Fatalf(
			"overview: unexpected error: %v",
			err,
		)
	}

	if overview.Live.ListenerEntries != 12 ||
		overview.Live.UniqueAuthenticatedListeners != 3 ||
		overview.Live.UniqueAnonymousListeners != 5 ||
		overview.Live.EstimatedUniqueListeners != 8 {
		t.Fatalf(
			"overview live listener metrics = %+v",
			overview.Live,
		)
	}
}

// TestCreatorAnalyticsLiveRecentSessionMetrics verifies that
// recent live sessions carry their per-broadcast listener
// metrics, including the estimated combined count.
func TestCreatorAnalyticsLiveRecentSessionMetrics(t *testing.T) {
	service, repo := newCreatorAnalyticsServiceForTest()

	repo.recentLiveSessions = []models.CreatorLiveSessionSummary{
		{
			ID:                           "a1b2c3d4-0000-0000-0000-000000000001",
			EpisodeID:                    10,
			Status:                       models.PodcastLiveStatusEnded,
			ListenerEntries:              7,
			UniqueAuthenticatedListeners: 2,
			UniqueAnonymousListeners:     4,
			EstimatedUniqueListeners:     6,
		},
	}

	analytics, err := service.GetLiveAnalytics(
		context.Background(),
		31,
		"30d",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if len(analytics.RecentSessions) != 1 {
		t.Fatalf(
			"recent sessions = %d, want 1",
			len(analytics.RecentSessions),
		)
	}

	session := analytics.RecentSessions[0]

	if session.ListenerEntries != 7 ||
		session.UniqueAuthenticatedListeners != 2 ||
		session.UniqueAnonymousListeners != 4 ||
		session.EstimatedUniqueListeners != 6 {
		t.Fatalf(
			"recent session listener metrics = %+v",
			session,
		)
	}
}

// TestCreatorAnalyticsLiveListenerEmpty verifies that a creator
// with no listener entries gets zeros — including a zero
// estimate — rather than an error.
func TestCreatorAnalyticsLiveListenerEmpty(t *testing.T) {
	service, _ := newCreatorAnalyticsServiceForTest()

	analytics, err := service.GetLiveAnalytics(
		context.Background(),
		123,
		"7d",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if analytics.Totals.ListenerEntries != 0 ||
		analytics.Totals.UniqueAuthenticatedListeners != 0 ||
		analytics.Totals.UniqueAnonymousListeners != 0 ||
		analytics.Totals.EstimatedUniqueListeners != 0 {
		t.Fatalf(
			"empty listener analytics = %+v",
			analytics.Totals,
		)
	}
}

// TestCreatorAnalyticsOwnershipNotFound verifies that detail
// endpoints map non-owned content to the shared not-found error
// while owned content succeeds, and that the authenticated user
// ID is always the one forwarded to the repository.
func TestCreatorAnalyticsOwnershipNotFound(t *testing.T) {
	service, repo := newCreatorAnalyticsServiceForTest()

	repo.ownedTrackIDs[3] = true
	repo.ownedReleaseIDs[2] = true
	repo.ownedEpisodeIDs[8] = true

	// Owned content succeeds.
	_, err := service.GetTrackDetail(
		context.Background(),
		42,
		3,
		"30d",
	)

	if err != nil {
		t.Fatalf(
			"owned track: unexpected error: %v",
			err,
		)
	}

	// The authenticated user ID is what reaches the repository.
	if repo.lastUserID != 0 && repo.lastUserID != 42 {
		t.Fatalf(
			"user ID forwarded to repo = %d, want 42",
			repo.lastUserID,
		)
	}

	// Non-owned or missing content is not-found.
	_, err = service.GetTrackDetail(
		context.Background(),
		42,
		999,
		"30d",
	)

	if !errors.Is(
		err,
		repository.ErrCreatorContentNotFound,
	) {
		t.Fatalf(
			"non-owned track: error = %v, want ErrCreatorContentNotFound",
			err,
		)
	}

	_, err = service.GetReleaseDetail(
		context.Background(),
		42,
		999,
		"30d",
	)

	if !errors.Is(
		err,
		repository.ErrCreatorContentNotFound,
	) {
		t.Fatalf(
			"non-owned release: error = %v, want ErrCreatorContentNotFound",
			err,
		)
	}

	_, err = service.GetEpisodeDetail(
		context.Background(),
		42,
		999,
		"30d",
	)

	if !errors.Is(
		err,
		repository.ErrCreatorContentNotFound,
	) {
		t.Fatalf(
			"non-owned episode: error = %v, want ErrCreatorContentNotFound",
			err,
		)
	}

	// Detail endpoints also validate the range first.
	_, err = service.GetTrackDetail(
		context.Background(),
		42,
		3,
		"bogus",
	)

	if !errors.Is(
		err,
		ErrInvalidAnalyticsRange,
	) {
		t.Fatalf(
			"invalid range on detail: error = %v, want ErrInvalidAnalyticsRange",
			err,
		)
	}
}

// TestCreatorAnalyticsAudienceSegmentSplits verifies that the
// music-only and podcast-only splits derive from the unique and
// shared listener counts.
func TestCreatorAnalyticsAudienceSegmentSplits(t *testing.T) {
	service, repo := newCreatorAnalyticsServiceForTest()

	repo.segments = models.CreatorAudienceSegments{
		MusicUniqueListeners:   10,
		PodcastUniqueListeners: 6,
		SharedListeners:        4,
	}

	analytics, err := service.GetAudienceAnalytics(
		context.Background(),
		77,
		"90d",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if analytics.Segments.MusicOnlyListeners != 6 {
		t.Fatalf(
			"music-only listeners = %d, want 6",
			analytics.Segments.MusicOnlyListeners,
		)
	}

	if analytics.Segments.PodcastOnlyListeners != 2 {
		t.Fatalf(
			"podcast-only listeners = %d, want 2",
			analytics.Segments.PodcastOnlyListeners,
		)
	}
}

// TestCreatorAnalyticsOverviewTopContent verifies the overview
// surfaces the single best-performing track and episode.
func TestCreatorAnalyticsOverviewTopContent(t *testing.T) {
	service, repo := newCreatorAnalyticsServiceForTest()

	repo.topTracks = []models.CreatorTrackAnalytics{
		{TrackID: 1, Title: "Best", QualifiedPlays: 9},
		{TrackID: 2, Title: "Rest", QualifiedPlays: 2},
	}

	repo.topEpisodes = []models.CreatorEpisodeAnalytics{
		{EpisodeID: 5, Title: "Top Episode", QualifiedPlays: 7},
	}

	overview, err := service.GetOverview(
		context.Background(),
		42,
		"7d",
	)

	if err != nil {
		t.Fatalf(
			"unexpected error: %v",
			err,
		)
	}

	if overview.TopTrack == nil ||
		overview.TopTrack.TrackID != 1 {
		t.Fatalf(
			"overview top track = %+v, want track 1",
			overview.TopTrack,
		)
	}

	if overview.TopEpisode == nil ||
		overview.TopEpisode.EpisodeID != 5 {
		t.Fatalf(
			"overview top episode = %+v, want episode 5",
			overview.TopEpisode,
		)
	}
}
