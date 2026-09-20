export type PodcastStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";

export type PodcastEpisodeStatus =
  "DRAFT" | "SCHEDULED" | "PUBLISHED" | "LIVE" | "ENDED" | "ARCHIVED";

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

export type PodcastLiveSessionStatus =
  "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED";

export type PodcastLiveRecordingStatus =
  "NONE" | "STARTING" | "RECORDING" | "PROCESSING" | "READY" | "FAILED";

export type PodcastLiveSessionPublic = {
  id: string;
  episode_id: number;
  status: PodcastLiveSessionStatus;
  scheduled_start_at: string;
  started_at: string | null;
  ended_at: string | null;
  recording_status: PodcastLiveRecordingStatus;
};

export type PodcastLiveSession = PodcastLiveSessionPublic & {
  recording_url: string | null;
  created_at: string;
  updated_at: string;
};

export type PodcastLiveBroadcast = {
  live_session: PodcastLiveSessionPublic;
  episode: PodcastEpisode;
  podcast: Podcast;
};

export type PodcastLiveDetails = {
  live_session: PodcastLiveSession;
  episode: PodcastEpisode;
  podcast: Podcast;
};

export type LiveAccessToken = {
  token: string;
  connect_url: string;
  expires_at: string;
};

export type CreatePodcastInput = {
  title: string;
  description: string;
  category: string;
  is_explicit: boolean;
};

export type CreatePodcastEpisodeInput = {
  title: string;
  description: string;
  season_number: number;
  episode_number: number | null;
  episode_type: PodcastEpisodeType;
  duration_ms: number;
  status: "DRAFT";
  is_explicit: boolean;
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

export type PodcastContinueListeningItem = PodcastListeningHistoryItem;

export type CreatePodcastPlaybackSessionInput = {
  episode_id: number;
  duration_ms: number;
  position_ms: number;
};

export type UpdatePodcastPlaybackProgressInput = {
  position_ms: number;
  duration_ms: number;
  listened_ms: number;
};
