import type { Podcast, PodcastEpisode } from "./podcast";

export type PodcastLiveSessionStatus =
  "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED";

export type PodcastLiveSession = {
  id: string;
  episode_id: number;
  status: PodcastLiveSessionStatus;
  scheduled_start_at: string;
  started_at: string | null;
  ended_at: string | null;
  recording_status:
    "NONE" | "STARTING" | "RECORDING" | "PROCESSING" | "READY" | "FAILED";
  recording_url?: string | null;
};

export type PodcastLiveBroadcast = {
  live_session: PodcastLiveSession;
  episode: PodcastEpisode;
  podcast: Podcast;
};

export type LiveAccessToken = {
  token: string;
  connect_url: string;
  expires_at: string;
};
