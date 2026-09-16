package models

import "time"

// CreatorAnalyticsWindow describes the time windows used by the
// creator analytics queries.
//
// Since is the start of the selected window; a nil value means
// "all time". The comparison window is the immediately preceding
// period of equal length and is only set for the 7d/30d/90d
// ranges — "all" has no earlier period to compare against.
type CreatorAnalyticsWindow struct {
	Since        *time.Time
	CompareSince *time.Time
	CompareUntil *time.Time
}

// CreatorMusicTotals aggregates one music time window. The
// canonical play metric is QualifiedPlays (server-qualified,
// wall-clock clamped); SessionStarts is the raw, clearly named
// count of every playback session started.
type CreatorMusicTotals struct {
	QualifiedPlays    int64 `json:"qualified_plays"`
	SessionStarts     int64 `json:"session_starts"`
	UniqueListeners   int64 `json:"unique_listeners"`
	CompletedSessions int64 `json:"completed_sessions"`
	TotalListenedMS   int64 `json:"total_listened_ms"`
	AverageListenedMS int64 `json:"average_listened_ms"`
}

// CreatorMusicSummary carries the selected window and its
// comparison window in one repository result.
type CreatorMusicSummary struct {
	Current  CreatorMusicTotals
	Previous CreatorMusicTotals
}

// CreatorMusicDailyPoint is one day of the music timeseries.
// Sessions are bucketed by their started_at day.
type CreatorMusicDailyPoint struct {
	Date            time.Time `json:"date"`
	QualifiedPlays  int64     `json:"qualified_plays"`
	SessionStarts   int64     `json:"session_starts"`
	UniqueListeners int64     `json:"unique_listeners"`
}

// CreatorTrackAnalytics is one row of the top-tracks ranking.
type CreatorTrackAnalytics struct {
	TrackID         int    `json:"track_id"`
	Title           string `json:"title"`
	QualifiedPlays  int64  `json:"qualified_plays"`
	SessionStarts   int64  `json:"session_starts"`
	UniqueListeners int64  `json:"unique_listeners"`
}

// CreatorReleaseAnalytics is one row of the top-releases ranking.
type CreatorReleaseAnalytics struct {
	ReleaseID       int    `json:"release_id"`
	Title           string `json:"title"`
	ReleaseType     string `json:"release_type"`
	QualifiedPlays  int64  `json:"qualified_plays"`
	SessionStarts   int64  `json:"session_starts"`
	UniqueListeners int64  `json:"unique_listeners"`
}

// CreatorMusicAnalytics is the /me/analytics/music response.
type CreatorMusicAnalytics struct {
	Range       string                    `json:"range"`
	GeneratedAt time.Time                 `json:"generated_at"`
	Totals      CreatorMusicTotals        `json:"totals"`
	Comparison  *CreatorMusicTotals       `json:"comparison,omitempty"`
	Timeseries  []CreatorMusicDailyPoint  `json:"timeseries"`
	TopTracks   []CreatorTrackAnalytics   `json:"top_tracks"`
	TopReleases []CreatorReleaseAnalytics `json:"top_releases"`
}

// CreatorTrackDetail is the /me/analytics/tracks/{id} response.
type CreatorTrackDetail struct {
	Range       string                   `json:"range"`
	GeneratedAt time.Time                `json:"generated_at"`
	TrackID     int                      `json:"track_id"`
	Title       string                   `json:"title"`
	ReleaseID   *int                     `json:"release_id"`
	Totals      CreatorMusicTotals       `json:"totals"`
	Comparison  *CreatorMusicTotals      `json:"comparison,omitempty"`
	Timeseries  []CreatorMusicDailyPoint `json:"timeseries"`
}

// CreatorReleaseDetail is the /me/analytics/releases/{id} response.
type CreatorReleaseDetail struct {
	Range       string                   `json:"range"`
	GeneratedAt time.Time                `json:"generated_at"`
	ReleaseID   int                      `json:"release_id"`
	Title       string                   `json:"title"`
	ReleaseType string                   `json:"release_type"`
	Totals      CreatorMusicTotals       `json:"totals"`
	Comparison  *CreatorMusicTotals      `json:"comparison,omitempty"`
	Timeseries  []CreatorMusicDailyPoint `json:"timeseries"`
	Tracks      []CreatorTrackAnalytics  `json:"tracks"`
}

// CreatorPodcastTotals aggregates one podcast time window.
// CompletionRate is CompletedSessions / SessionStarts (sessions
// started in the window that completed), so it never exceeds 1.
type CreatorPodcastTotals struct {
	QualifiedPlays    int64   `json:"qualified_plays"`
	SessionStarts     int64   `json:"session_starts"`
	UniqueListeners   int64   `json:"unique_listeners"`
	CompletedSessions int64   `json:"completed_sessions"`
	TotalListenedMS   int64   `json:"total_listened_ms"`
	AverageListenedMS int64   `json:"average_listened_ms"`
	CompletionRate    float64 `json:"completion_rate"`
}

// CreatorPodcastSummary carries the selected window and its
// comparison window in one repository result.
type CreatorPodcastSummary struct {
	Current  CreatorPodcastTotals
	Previous CreatorPodcastTotals
}

// CreatorPodcastDailyPoint is one day of the podcast timeseries.
type CreatorPodcastDailyPoint struct {
	Date            time.Time `json:"date"`
	QualifiedPlays  int64     `json:"qualified_plays"`
	SessionStarts   int64     `json:"session_starts"`
	UniqueListeners int64     `json:"unique_listeners"`
	TotalListenedMS int64     `json:"total_listened_ms"`
}

// CreatorEpisodeAnalytics is one row of the top-episodes ranking.
type CreatorEpisodeAnalytics struct {
	EpisodeID       int64  `json:"episode_id"`
	PodcastTitle    string `json:"podcast_title"`
	Title           string `json:"title"`
	QualifiedPlays  int64  `json:"qualified_plays"`
	UniqueListeners int64  `json:"unique_listeners"`
	TotalListenedMS int64  `json:"total_listened_ms"`
}

// CreatorPodcastAnalytics is the /me/analytics/podcasts response.
type CreatorPodcastAnalytics struct {
	Range       string                     `json:"range"`
	GeneratedAt time.Time                  `json:"generated_at"`
	Totals      CreatorPodcastTotals       `json:"totals"`
	Comparison  *CreatorPodcastTotals      `json:"comparison,omitempty"`
	Timeseries  []CreatorPodcastDailyPoint `json:"timeseries"`
	TopEpisodes []CreatorEpisodeAnalytics  `json:"top_episodes"`
}

// CreatorEpisodeDetail is the /me/analytics/podcast-episodes/{id}
// response.
type CreatorEpisodeDetail struct {
	Range        string                     `json:"range"`
	GeneratedAt  time.Time                  `json:"generated_at"`
	EpisodeID    int64                      `json:"episode_id"`
	PodcastID    int64                      `json:"podcast_id"`
	PodcastTitle string                     `json:"podcast_title"`
	Title        string                     `json:"title"`
	Totals       CreatorPodcastTotals       `json:"totals"`
	Comparison   *CreatorPodcastTotals      `json:"comparison,omitempty"`
	Timeseries   []CreatorPodcastDailyPoint `json:"timeseries"`
}

// CreatorLiveTotals aggregates one live-broadcast time window.
//
// Listener metrics are token-authorized ENTRIES from
// podcast_live_listeners: the backend knows a listener token was
// issued for a joinable session, NOT that the participant
// actually connected to the provider. Unique authenticated
// listeners deduplicate by user ID; unique anonymous identities
// count distinct ephemeral token identities and are therefore
// estimates (each anonymous token issuance mints a fresh
// identity). The combined figure is explicitly named an
// estimate. Exact joins, leave times, listener minutes, and
// peak concurrency require provider participant lifecycle
// events and belong to a later milestone.
//
// The host's own entries are never recorded, so creator
// self-listening cannot inflate these numbers.
type CreatorLiveTotals struct {
	Sessions           int64 `json:"sessions"`
	EndedSessions      int64 `json:"ended_sessions"`
	TotalBroadcastMS   int64 `json:"total_broadcast_ms"`
	AverageBroadcastMS int64 `json:"average_broadcast_ms"`

	ListenerEntries              int64 `json:"listener_entries"`
	UniqueAuthenticatedListeners int64 `json:"unique_authenticated_listeners"`
	UniqueAnonymousListeners     int64 `json:"unique_anonymous_listeners"`
	EstimatedUniqueListeners     int64 `json:"estimated_unique_listeners"`
}

// CreatorLiveSummary carries the selected window, its comparison
// window, and the two non-windowed counts (currently-live and
// upcoming-scheduled broadcasts).
type CreatorLiveSummary struct {
	Current           CreatorLiveTotals
	Previous          CreatorLiveTotals
	LiveNow           int64
	ScheduledUpcoming int64
}

// CreatorLiveSessionSummary is one row of the recent-sessions
// list. Provider room identifiers stay server-side, exactly like
// every other live-session projection. Listener metrics are
// token-authorized entries for that one broadcast (all-time for
// the session, not windowed), with the same estimate semantics
// as CreatorLiveTotals; no listener identities are ever exposed.
type CreatorLiveSessionSummary struct {
	ID               string                   `json:"id"`
	EpisodeID        int64                    `json:"episode_id"`
	PodcastTitle     string                   `json:"podcast_title"`
	EpisodeTitle     string                   `json:"episode_title"`
	Status           PodcastLiveSessionStatus `json:"status"`
	ScheduledStartAt time.Time                `json:"scheduled_start_at"`
	StartedAt        *time.Time               `json:"started_at"`
	EndedAt          *time.Time               `json:"ended_at"`
	BroadcastMS      int64                    `json:"broadcast_ms"`

	ListenerEntries              int64 `json:"listener_entries"`
	UniqueAuthenticatedListeners int64 `json:"unique_authenticated_listeners"`
	UniqueAnonymousListeners     int64 `json:"unique_anonymous_listeners"`
	EstimatedUniqueListeners     int64 `json:"estimated_unique_listeners"`
}

// CreatorLiveDailyPoint is one day of creator live activity.
//
// Sessions are grouped by the time the broadcast happened:
// started_at when available, otherwise scheduled_start_at.
// Listener metrics are token-authorized entries, not confirmed
// provider participant joins.
type CreatorLiveDailyPoint struct {
	Date                     time.Time `json:"date"`
	Sessions                 int64     `json:"sessions"`
	EndedSessions            int64     `json:"ended_sessions"`
	ListenerEntries          int64     `json:"listener_entries"`
	EstimatedUniqueListeners int64     `json:"estimated_unique_listeners"`
}

// CreatorLiveAnalytics is the /me/analytics/live response.
type CreatorLiveAnalytics struct {
	Range             string                      `json:"range"`
	GeneratedAt       time.Time                   `json:"generated_at"`
	Totals            CreatorLiveTotals           `json:"totals"`
	Comparison        *CreatorLiveTotals          `json:"comparison,omitempty"`
	LiveNow           int64                       `json:"live_now"`
	ScheduledUpcoming int64                       `json:"scheduled_upcoming"`
	Timeseries        []CreatorLiveDailyPoint     `json:"timeseries"`
	RecentSessions    []CreatorLiveSessionSummary `json:"recent_sessions"`
}

// CreatorFollowerSummary carries follower counts: the current
// total, new followers in the selected window, and new followers
// in the comparison window.
//
// Historical NET growth is intentionally not claimed: unfollows
// are hard-deleted from artist_follows, so only new-follow
// counts per period are exact.
type CreatorFollowerSummary struct {
	TotalFollowers       int64 `json:"total_followers"`
	NewFollowers         int64 `json:"new_followers"`
	PreviousNewFollowers int64 `json:"previous_new_followers"`
}

// CreatorFollowerDailyPoint is one day of the new-follower
// timeseries.
type CreatorFollowerDailyPoint struct {
	Date         time.Time `json:"date"`
	NewFollowers int64     `json:"new_followers"`
}

// CreatorAudienceSegments describes the authenticated listener
// audience in the selected window: unique listeners per surface,
// the overlap between them, and returning listeners (2+ plays).
//
// All values are aggregate counts — no listener identities,
// emails, or other personal data are ever exposed.
type CreatorAudienceSegments struct {
	MusicUniqueListeners      int64 `json:"music_unique_listeners"`
	PodcastUniqueListeners    int64 `json:"podcast_unique_listeners"`
	SharedListeners           int64 `json:"shared_listeners"`
	MusicOnlyListeners        int64 `json:"music_only_listeners"`
	PodcastOnlyListeners      int64 `json:"podcast_only_listeners"`
	ReturningMusicListeners   int64 `json:"returning_music_listeners"`
	ReturningPodcastListeners int64 `json:"returning_podcast_listeners"`
}

// CreatorAudienceAnalytics is the /me/analytics/audience response.
type CreatorAudienceAnalytics struct {
	Range                string                      `json:"range"`
	GeneratedAt          time.Time                   `json:"generated_at"`
	TotalFollowers       int64                       `json:"total_followers"`
	NewFollowers         int64                       `json:"new_followers"`
	PreviousNewFollowers int64                       `json:"previous_new_followers"`
	FollowerTimeseries   []CreatorFollowerDailyPoint `json:"follower_timeseries"`
	Segments             CreatorAudienceSegments     `json:"segments"`
}

// CreatorOverview is the /me/analytics/overview response: the
// headline numbers from every analytics surface plus the single
// top-performing track and episode in the window.
type CreatorOverview struct {
	Range       string                   `json:"range"`
	GeneratedAt time.Time                `json:"generated_at"`
	Music       CreatorMusicTotals       `json:"music"`
	Podcasts    CreatorPodcastTotals     `json:"podcasts"`
	Followers   CreatorFollowerSummary   `json:"followers"`
	Live        CreatorLiveTotals        `json:"live"`
	LiveNow     int64                    `json:"live_now"`
	TopTrack    *CreatorTrackAnalytics   `json:"top_track,omitempty"`
	TopEpisode  *CreatorEpisodeAnalytics `json:"top_episode,omitempty"`
}
