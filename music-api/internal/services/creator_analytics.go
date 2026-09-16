package services

import (
	"context"
	"errors"
	"time"

	"music-api/internal/models"
)

// CreatorAnalyticsRepo defines the creator-analytics repository
// operations required by CreatorAnalyticsService. It is satisfied
// by *repository.CreatorAnalyticsRepository.
type CreatorAnalyticsRepo interface {
	GetCreatorMusicSummary(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
	) (models.CreatorMusicSummary, error)

	GetCreatorMusicTimeseries(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
	) ([]models.CreatorMusicDailyPoint, error)

	ListTopCreatorTracks(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
		limit int,
	) ([]models.CreatorTrackAnalytics, error)

	ListTopCreatorReleases(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
		limit int,
	) ([]models.CreatorReleaseAnalytics, error)

	GetCreatorTrackDetail(
		ctx context.Context,
		userID int,
		trackID int,
		window models.CreatorAnalyticsWindow,
	) (models.CreatorTrackDetail, error)

	GetCreatorReleaseDetail(
		ctx context.Context,
		userID int,
		releaseID int,
		window models.CreatorAnalyticsWindow,
	) (models.CreatorReleaseDetail, error)

	GetCreatorPodcastSummary(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
	) (models.CreatorPodcastSummary, error)

	GetCreatorPodcastTimeseries(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
	) ([]models.CreatorPodcastDailyPoint, error)

	ListTopCreatorEpisodes(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
		limit int,
	) ([]models.CreatorEpisodeAnalytics, error)

	GetCreatorEpisodeDetail(
		ctx context.Context,
		userID int,
		episodeID int64,
		window models.CreatorAnalyticsWindow,
	) (models.CreatorEpisodeDetail, error)

	GetCreatorLiveSummary(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
	) (models.CreatorLiveSummary, error)

	GetCreatorLiveListenerSummary(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
	) (models.CreatorLiveSummary, error)

	GetCreatorLiveTimeseries(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
	) ([]models.CreatorLiveDailyPoint, error)

	ListRecentCreatorLiveSessions(
		ctx context.Context,
		userID int,
		limit int,
	) ([]models.CreatorLiveSessionSummary, error)

	GetCreatorFollowerSummary(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
	) (models.CreatorFollowerSummary, error)

	GetCreatorFollowerTimeseries(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
	) ([]models.CreatorFollowerDailyPoint, error)

	GetCreatorAudienceSegments(
		ctx context.Context,
		userID int,
		window models.CreatorAnalyticsWindow,
	) (models.CreatorAudienceSegments, error)
}

// ErrInvalidAnalyticsRange reports a ?range= value outside the
// supported 7d/30d/90d/all set.
var ErrInvalidAnalyticsRange = errors.New(
	"range must be 7d, 30d, 90d, or all",
)

const (
	// defaultAnalyticsRange mirrors the creator dashboard default
	// of the last thirty days.
	defaultAnalyticsRange = "30d"

	// analyticsTopLimit caps the top-tracks/releases/episodes and
	// recent-sessions lists.
	analyticsTopLimit = 10
)

// CreatorAnalyticsService implements the creator dashboard
// endpoints. Authentication and account-state enforcement happen
// in middleware (JWTAuth + RequireVerifiedUser); every query
// here scopes ownership to the authenticated user's own content
// — the caller never supplies or influences ownership.
//
// All listener metrics are authenticated-only: anonymous plays
// are not recorded by the playback tracking system, so unique
// listeners mean distinct authenticated user IDs.
type CreatorAnalyticsService struct {
	repo CreatorAnalyticsRepo
}

func NewCreatorAnalyticsService(
	repo CreatorAnalyticsRepo,
) *CreatorAnalyticsService {
	return &CreatorAnalyticsService{
		repo: repo,
	}
}

// normalizeAnalyticsRange validates the ?range= value and builds
// the selected and comparison windows.
//
// The selected window starts at now - duration. The comparison
// window is the immediately preceding period of equal length;
// "all" has no comparison (nil) because there is no earlier
// period.
func normalizeAnalyticsRange(
	rawRange string,
	now time.Time,
) (string, models.CreatorAnalyticsWindow, error) {
	switch rawRange {
	case "", "30d":
		rawRange = "30d"
	case "7d", "90d", "all":
	default:
		return "",
			models.CreatorAnalyticsWindow{},
			ErrInvalidAnalyticsRange
	}

	window := models.CreatorAnalyticsWindow{}

	if rawRange != "all" {
		var days int

		switch rawRange {
		case "7d":
			days = 7
		case "30d":
			days = 30
		case "90d":
			days = 90
		}

		since := now.AddDate(
			0,
			0,
			-days,
		)

		// The comparison window is [now-2d, now-d): each
		// bound must be its own variable — sharing one
		// would alias Since and CompareUntil together.
		compareSince := now.AddDate(
			0,
			0,
			-2*days,
		)

		compareUntil := since

		window.Since = &since
		window.CompareSince = &compareSince
		window.CompareUntil = &compareUntil
	}

	return rawRange, window, nil
}

// finalizeMusicTotals derives the average listened duration for
// one window.
func finalizeMusicTotals(
	totals models.CreatorMusicTotals,
) models.CreatorMusicTotals {
	if totals.SessionStarts > 0 {
		totals.AverageListenedMS =
			totals.TotalListenedMS / totals.SessionStarts
	}

	return totals
}

// finalizePodcastTotals derives the average listened duration
// and completion rate for one window. Completion rate divides
// completed sessions by sessions STARTED in the window, so a
// session that started before the window but completed inside
// it does not push the rate above 1.
func finalizePodcastTotals(
	totals models.CreatorPodcastTotals,
) models.CreatorPodcastTotals {
	if totals.SessionStarts > 0 {
		totals.AverageListenedMS =
			totals.TotalListenedMS / totals.SessionStarts

		totals.CompletionRate =
			float64(
				totals.CompletedSessions,
			) / float64(
				totals.SessionStarts,
			)
	}

	return totals
}

// finalizeLiveTotals derives the average broadcast duration and
// the estimated combined unique-listener count. The estimate is
// the sum of unique authenticated listeners and unique anonymous
// identities — an estimate because anonymous identities are
// minted per token issuance, so the same anonymous person
// returning twice counts twice.
func finalizeLiveTotals(
	totals models.CreatorLiveTotals,
) models.CreatorLiveTotals {
	if totals.EndedSessions > 0 {
		totals.AverageBroadcastMS =
			totals.TotalBroadcastMS / totals.EndedSessions
	}

	totals.EstimatedUniqueListeners =
		totals.UniqueAuthenticatedListeners +
			totals.UniqueAnonymousListeners

	return totals
}

// hasComparison reports whether the range provides a comparison
// window ("all" does not).
func hasComparison(
	window models.CreatorAnalyticsWindow,
) bool {
	return window.CompareSince != nil
}

// GetOverview returns the creator dashboard headline numbers.
func (s *CreatorAnalyticsService) GetOverview(
	ctx context.Context,
	userID int,
	rawRange string,
) (models.CreatorOverview, error) {
	now := time.Now().UTC()

	rangeValue, window, err :=
		normalizeAnalyticsRange(
			rawRange,
			now,
		)

	if err != nil {
		return models.CreatorOverview{}, err
	}

	musicSummary, err :=
		s.repo.GetCreatorMusicSummary(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorOverview{}, err
	}

	podcastSummary, err :=
		s.repo.GetCreatorPodcastSummary(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorOverview{}, err
	}

	followerSummary, err :=
		s.repo.GetCreatorFollowerSummary(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorOverview{}, err
	}

	liveSummary, err :=
		s.repo.GetCreatorLiveSummary(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorOverview{}, err
	}

	// Token-authorized listener entries join the session totals
	// in the same CreatorLiveTotals projection.
	liveListenerSummary, err :=
		s.repo.GetCreatorLiveListenerSummary(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorOverview{}, err
	}

	liveSummary.Current.ListenerEntries =
		liveListenerSummary.Current.ListenerEntries
	liveSummary.Current.UniqueAuthenticatedListeners =
		liveListenerSummary.Current.UniqueAuthenticatedListeners
	liveSummary.Current.UniqueAnonymousListeners =
		liveListenerSummary.Current.UniqueAnonymousListeners

	// The single best-performing track and episode headline the
	// overview; a creator with no qualified plays gets none.
	topTracks, err :=
		s.repo.ListTopCreatorTracks(
			ctx,
			userID,
			window,
			1,
		)

	if err != nil {
		return models.CreatorOverview{}, err
	}

	topEpisodes, err :=
		s.repo.ListTopCreatorEpisodes(
			ctx,
			userID,
			window,
			1,
		)

	if err != nil {
		return models.CreatorOverview{}, err
	}

	overview := models.CreatorOverview{
		Range:       rangeValue,
		GeneratedAt: now,
		Music: finalizeMusicTotals(
			musicSummary.Current,
		),
		Podcasts: finalizePodcastTotals(
			podcastSummary.Current,
		),
		Followers: followerSummary,
		Live: finalizeLiveTotals(
			liveSummary.Current,
		),
		LiveNow: liveSummary.LiveNow,
	}

	if len(topTracks) > 0 {
		overview.TopTrack = &topTracks[0]
	}

	if len(topEpisodes) > 0 {
		overview.TopEpisode = &topEpisodes[0]
	}

	return overview, nil
}

// GetMusicAnalytics returns the music analytics response.
func (s *CreatorAnalyticsService) GetMusicAnalytics(
	ctx context.Context,
	userID int,
	rawRange string,
) (models.CreatorMusicAnalytics, error) {
	now := time.Now().UTC()

	rangeValue, window, err :=
		normalizeAnalyticsRange(
			rawRange,
			now,
		)

	if err != nil {
		return models.CreatorMusicAnalytics{}, err
	}

	summary, err :=
		s.repo.GetCreatorMusicSummary(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorMusicAnalytics{}, err
	}

	timeseries, err :=
		s.repo.GetCreatorMusicTimeseries(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorMusicAnalytics{}, err
	}

	topTracks, err :=
		s.repo.ListTopCreatorTracks(
			ctx,
			userID,
			window,
			analyticsTopLimit,
		)

	if err != nil {
		return models.CreatorMusicAnalytics{}, err
	}

	topReleases, err :=
		s.repo.ListTopCreatorReleases(
			ctx,
			userID,
			window,
			analyticsTopLimit,
		)

	if err != nil {
		return models.CreatorMusicAnalytics{}, err
	}

	analytics := models.CreatorMusicAnalytics{
		Range:       rangeValue,
		GeneratedAt: now,
		Totals: finalizeMusicTotals(
			summary.Current,
		),
		Timeseries:  timeseries,
		TopTracks:   topTracks,
		TopReleases: topReleases,
	}

	if hasComparison(window) {
		comparison := finalizeMusicTotals(
			summary.Previous,
		)

		analytics.Comparison = &comparison
	}

	return analytics, nil
}

// GetTrackDetail returns per-track analytics. Tracks the caller
// does not own surface as not-found.
func (s *CreatorAnalyticsService) GetTrackDetail(
	ctx context.Context,
	userID int,
	trackID int,
	rawRange string,
) (models.CreatorTrackDetail, error) {
	now := time.Now().UTC()

	rangeValue, window, err :=
		normalizeAnalyticsRange(
			rawRange,
			now,
		)

	if err != nil {
		return models.CreatorTrackDetail{}, err
	}

	detail, err :=
		s.repo.GetCreatorTrackDetail(
			ctx,
			userID,
			trackID,
			window,
		)

	if err != nil {
		return models.CreatorTrackDetail{}, err
	}

	detail.Range = rangeValue
	detail.GeneratedAt = now
	detail.Totals = finalizeMusicTotals(
		detail.Totals,
	)

	if detail.Comparison != nil {
		comparison := finalizeMusicTotals(
			*detail.Comparison,
		)

		detail.Comparison = &comparison
	}

	return detail, nil
}

// GetReleaseDetail returns per-release analytics. Releases the
// caller does not own surface as not-found.
func (s *CreatorAnalyticsService) GetReleaseDetail(
	ctx context.Context,
	userID int,
	releaseID int,
	rawRange string,
) (models.CreatorReleaseDetail, error) {
	now := time.Now().UTC()

	rangeValue, window, err :=
		normalizeAnalyticsRange(
			rawRange,
			now,
		)

	if err != nil {
		return models.CreatorReleaseDetail{}, err
	}

	detail, err :=
		s.repo.GetCreatorReleaseDetail(
			ctx,
			userID,
			releaseID,
			window,
		)

	if err != nil {
		return models.CreatorReleaseDetail{}, err
	}

	detail.Range = rangeValue
	detail.GeneratedAt = now
	detail.Totals = finalizeMusicTotals(
		detail.Totals,
	)

	if detail.Comparison != nil {
		comparison := finalizeMusicTotals(
			*detail.Comparison,
		)

		detail.Comparison = &comparison
	}

	return detail, nil
}

// GetPodcastAnalytics returns the podcast analytics response.
func (s *CreatorAnalyticsService) GetPodcastAnalytics(
	ctx context.Context,
	userID int,
	rawRange string,
) (models.CreatorPodcastAnalytics, error) {
	now := time.Now().UTC()

	rangeValue, window, err :=
		normalizeAnalyticsRange(
			rawRange,
			now,
		)

	if err != nil {
		return models.CreatorPodcastAnalytics{}, err
	}

	summary, err :=
		s.repo.GetCreatorPodcastSummary(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorPodcastAnalytics{}, err
	}

	timeseries, err :=
		s.repo.GetCreatorPodcastTimeseries(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorPodcastAnalytics{}, err
	}

	topEpisodes, err :=
		s.repo.ListTopCreatorEpisodes(
			ctx,
			userID,
			window,
			analyticsTopLimit,
		)

	if err != nil {
		return models.CreatorPodcastAnalytics{}, err
	}

	analytics := models.CreatorPodcastAnalytics{
		Range:       rangeValue,
		GeneratedAt: now,
		Totals: finalizePodcastTotals(
			summary.Current,
		),
		Timeseries:  timeseries,
		TopEpisodes: topEpisodes,
	}

	if hasComparison(window) {
		comparison := finalizePodcastTotals(
			summary.Previous,
		)

		analytics.Comparison = &comparison
	}

	return analytics, nil
}

// GetEpisodeDetail returns per-episode analytics. Episodes the
// caller does not own surface as not-found.
func (s *CreatorAnalyticsService) GetEpisodeDetail(
	ctx context.Context,
	userID int,
	episodeID int64,
	rawRange string,
) (models.CreatorEpisodeDetail, error) {
	now := time.Now().UTC()

	rangeValue, window, err :=
		normalizeAnalyticsRange(
			rawRange,
			now,
		)

	if err != nil {
		return models.CreatorEpisodeDetail{}, err
	}

	detail, err :=
		s.repo.GetCreatorEpisodeDetail(
			ctx,
			userID,
			episodeID,
			window,
		)

	if err != nil {
		return models.CreatorEpisodeDetail{}, err
	}

	detail.Range = rangeValue
	detail.GeneratedAt = now
	detail.Totals = finalizePodcastTotals(
		detail.Totals,
	)

	if detail.Comparison != nil {
		comparison := finalizePodcastTotals(
			*detail.Comparison,
		)

		detail.Comparison = &comparison
	}

	return detail, nil
}

// GetLiveAnalytics returns the live analytics response.
//
// Listener counts are deliberately absent until live listener
// tracking exists: this endpoint only reports what
// podcast_live_sessions actually supports.
func (s *CreatorAnalyticsService) GetLiveAnalytics(
	ctx context.Context,
	userID int,
	rawRange string,
) (models.CreatorLiveAnalytics, error) {
	now := time.Now().UTC()

	rangeValue, window, err :=
		normalizeAnalyticsRange(
			rawRange,
			now,
		)

	if err != nil {
		return models.CreatorLiveAnalytics{}, err
	}

	summary, err :=
		s.repo.GetCreatorLiveSummary(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorLiveAnalytics{}, err
	}

	// Token-authorized listener entries join the session totals
	// in the same CreatorLiveTotals projection.
	listenerSummary, err :=
		s.repo.GetCreatorLiveListenerSummary(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorLiveAnalytics{}, err
	}

	summary.Current.ListenerEntries =
		listenerSummary.Current.ListenerEntries
	summary.Current.UniqueAuthenticatedListeners =
		listenerSummary.Current.UniqueAuthenticatedListeners
	summary.Current.UniqueAnonymousListeners =
		listenerSummary.Current.UniqueAnonymousListeners

	summary.Previous.ListenerEntries =
		listenerSummary.Previous.ListenerEntries
	summary.Previous.UniqueAuthenticatedListeners =
		listenerSummary.Previous.UniqueAuthenticatedListeners
	summary.Previous.UniqueAnonymousListeners =
		listenerSummary.Previous.UniqueAnonymousListeners

	timeseries, err :=
		s.repo.GetCreatorLiveTimeseries(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorLiveAnalytics{}, err
	}

	recentSessions, err :=
		s.repo.ListRecentCreatorLiveSessions(
			ctx,
			userID,
			analyticsTopLimit,
		)

	if err != nil {
		return models.CreatorLiveAnalytics{}, err
	}

	analytics := models.CreatorLiveAnalytics{
		Range:       rangeValue,
		GeneratedAt: now,
		Totals: finalizeLiveTotals(
			summary.Current,
		),
		LiveNow:           summary.LiveNow,
		ScheduledUpcoming: summary.ScheduledUpcoming,
		Timeseries:        timeseries,
		RecentSessions:    recentSessions,
	}

	if hasComparison(window) {
		comparison := finalizeLiveTotals(
			summary.Previous,
		)

		analytics.Comparison = &comparison
	}

	return analytics, nil
}

// GetAudienceAnalytics returns the audience analytics response.
// Historical net follower growth is intentionally not reported:
// unfollows are hard-deleted, so only new-follow counts are
// exact.
func (s *CreatorAnalyticsService) GetAudienceAnalytics(
	ctx context.Context,
	userID int,
	rawRange string,
) (models.CreatorAudienceAnalytics, error) {
	now := time.Now().UTC()

	rangeValue, window, err :=
		normalizeAnalyticsRange(
			rawRange,
			now,
		)

	if err != nil {
		return models.CreatorAudienceAnalytics{}, err
	}

	followerSummary, err :=
		s.repo.GetCreatorFollowerSummary(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorAudienceAnalytics{}, err
	}

	followerTimeseries, err :=
		s.repo.GetCreatorFollowerTimeseries(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorAudienceAnalytics{}, err
	}

	segments, err :=
		s.repo.GetCreatorAudienceSegments(
			ctx,
			userID,
			window,
		)

	if err != nil {
		return models.CreatorAudienceAnalytics{}, err
	}

	// Only the intersection is stored; the music-only and
	// podcast-only splits follow from it.
	segments.MusicOnlyListeners =
		segments.MusicUniqueListeners -
			segments.SharedListeners

	segments.PodcastOnlyListeners =
		segments.PodcastUniqueListeners -
			segments.SharedListeners

	return models.CreatorAudienceAnalytics{
		Range:                rangeValue,
		GeneratedAt:          now,
		TotalFollowers:       followerSummary.TotalFollowers,
		NewFollowers:         followerSummary.NewFollowers,
		PreviousNewFollowers: followerSummary.PreviousNewFollowers,
		FollowerTimeseries:   followerTimeseries,
		Segments:             segments,
	}, nil
}
