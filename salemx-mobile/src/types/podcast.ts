export type PodcastStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type PodcastEpisodeStatus =
  "DRAFT" | "PUBLISHED" | "ARCHIVED" | "SCHEDULED" | "LIVE" | "ENDED";

export type PodcastEpisodeType = "FULL" | "TRAILER" | "BONUS";

export type Podcast = {
  id: number;
  owner_user_id: number;
  title: string;
  slug: string;
  description: string;
  category: string;
  artwork_url: string;
  status: PodcastStatus;
  is_explicit: boolean;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PodcastEpisode = {
  id: number;
  podcast_id: number;
  title: string;
  slug: string;
  description: string;
  season_number: number;
  episode_number: number | null;
  episode_type: PodcastEpisodeType;
  audio_url: string;
  artwork_url: string;
  duration_ms: number;
  status: PodcastEpisodeStatus;
  is_explicit: boolean;
  scheduled_at: string | null;
  published_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PodcastDetails = {
  podcast: Podcast;
  episodes: PodcastEpisode[];
};

export type PodcastQueueItem = {
  podcast: Podcast;
  episode: PodcastEpisode;
};

export type PodcastPlaybackSession = {
  id: string;
  user_id: number;
  episode_id: number;
  duration_ms: number;
  position_ms: number;
  listened_ms: number;
  qualified: boolean;
  qualified_at: string | null;
  completed: boolean;
  completed_at: string | null;
  started_at: string;
  last_activity_at: string;
  created_at: string;
  updated_at: string;
};

export type PodcastListeningHistoryItem = {
  podcast: Podcast;
  episode: PodcastEpisode;
  last_position_ms: number;
  duration_ms: number;
  qualified_play_count: number;
  completed: boolean;
  completed_at: string | null;
  last_played_at: string;
  last_qualified_at: string | null;
};
