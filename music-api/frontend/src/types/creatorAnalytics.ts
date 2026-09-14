export type AnalyticsRange =
  | '7d'
  | '30d'
  | '90d'
  | 'all'

export type PlaybackAnalyticsTotals = {
  qualified_plays: number
  session_starts: number
  unique_listeners: number
  completed_sessions: number
  total_listened_ms: number
  average_listened_ms: number
}

export type PodcastPlaybackAnalyticsTotals =
  PlaybackAnalyticsTotals & {
    completion_rate: number
  }

export type FollowerAnalytics = {
  total_followers: number
  new_followers: number
  previous_new_followers: number
}

export type LiveAnalyticsTotals = {
  sessions: number
  ended_sessions: number
  total_broadcast_ms: number
  average_broadcast_ms: number
  listener_entries: number
  unique_authenticated_listeners: number
  unique_anonymous_listeners: number
  estimated_unique_listeners: number
}

export type TrackAnalyticsSummary = {
  track_id: number
  title: string
  qualified_plays: number
  session_starts: number
  unique_listeners: number
}

export type ReleaseAnalyticsSummary = {
  release_id: number
  title: string
  qualified_plays: number
  session_starts: number
  unique_listeners: number
}

export type MusicAnalyticsPoint = {
  date: string
  qualified_plays: number
  session_starts: number
  unique_listeners: number
}

export type PodcastEpisodeAnalyticsSummary = {
  episode_id: number
  title: string
  podcast_title?: string
  qualified_plays: number
  session_starts: number
  unique_listeners: number
}

export type PodcastAnalyticsPoint = {
  date: string
  qualified_plays: number
  session_starts: number
  unique_listeners: number
}

export type CreatorAnalyticsOverview = {
  range: AnalyticsRange
  generated_at: string
  music: PlaybackAnalyticsTotals
  podcasts: PodcastPlaybackAnalyticsTotals
  followers: FollowerAnalytics
  live: LiveAnalyticsTotals
  live_now: number
  top_track: TrackAnalyticsSummary | null
  top_episode: PodcastEpisodeAnalyticsSummary | null
}

export type CreatorMusicAnalytics = {
  range: AnalyticsRange
  generated_at: string
  totals: PlaybackAnalyticsTotals
  comparison: PlaybackAnalyticsTotals
  timeseries: MusicAnalyticsPoint[]
  top_tracks: TrackAnalyticsSummary[]
  top_releases: ReleaseAnalyticsSummary[]
}

export type CreatorPodcastAnalytics = {
  range: AnalyticsRange
  generated_at: string
  totals: PodcastPlaybackAnalyticsTotals
  comparison: PodcastPlaybackAnalyticsTotals
  timeseries: PodcastAnalyticsPoint[]
  top_episodes: PodcastEpisodeAnalyticsSummary[]
}

export type LiveAnalyticsPoint = {
  date: string
  sessions: number
  ended_sessions: number
  listener_entries: number
  estimated_unique_listeners: number
}

export type CreatorLiveSessionSummary = {
  id: string
  episode_id: number
  podcast_title: string
  episode_title: string
  status: string
  scheduled_start_at: string | null
  started_at: string | null
  ended_at: string | null
  broadcast_ms: number
  listener_entries: number
  unique_authenticated_listeners: number
  unique_anonymous_listeners: number
  estimated_unique_listeners: number
}

export type CreatorLiveAnalytics = {
  range: AnalyticsRange
  generated_at: string
  totals: LiveAnalyticsTotals
  comparison: LiveAnalyticsTotals
  live_now: number
  scheduled_upcoming: number
  timeseries: LiveAnalyticsPoint[]
  recent_sessions: CreatorLiveSessionSummary[]
}

export type FollowerAnalyticsPoint = {
  date: string
  new_followers: number
}

export type AudienceSegments = {
  music_unique_listeners: number
  podcast_unique_listeners: number
  shared_listeners: number
  music_only_listeners: number
  podcast_only_listeners: number
  returning_music_listeners: number
  returning_podcast_listeners: number
}

export type CreatorAudienceAnalytics = {
  range: AnalyticsRange
  generated_at: string
  total_followers: number
  new_followers: number
  previous_new_followers: number
  follower_timeseries: FollowerAnalyticsPoint[]
  segments: AudienceSegments
}

export type CreatorTrackAnalytics = {
  range: AnalyticsRange
  generated_at: string
  track_id: number
  title: string
  release_id: number | null
  totals: PlaybackAnalyticsTotals
  comparison: PlaybackAnalyticsTotals
  timeseries: MusicAnalyticsPoint[]
}
