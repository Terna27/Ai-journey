import { api, authApi } from "./client";
import type {
  Podcast,
  PodcastDetails,
  PodcastListeningHistoryItem,
  PodcastPlaybackSession,
} from "../types/podcast";

type ProgressInput = {
  duration_ms: number;
  position_ms: number;
  listened_ms: number;
};

export function getPublishedPodcasts(limit = 20, offset = 0) {
  return api.get<Podcast[]>(`/api/v1/podcasts?limit=${limit}&offset=${offset}`);
}

export function getPodcastBySlug(slug: string) {
  return api.get<PodcastDetails>(
    `/api/v1/podcasts/slug/${encodeURIComponent(slug)}`,
  );
}

export function getPodcastByID(podcastID: number) {
  return api.get<PodcastDetails>(`/api/v1/podcasts/${podcastID}`);
}

export function getMyPodcasts() {
  return authApi.get<Podcast[]>("/api/v1/me/podcasts");
}

export function getMyPodcast(podcastID: number) {
  return authApi.get<PodcastDetails>(`/api/v1/me/podcasts/${podcastID}`);
}

export function createPodcastPlaybackSession(input: {
  episode_id: number;
  duration_ms: number;
  position_ms: number;
}) {
  return authApi.post<PodcastPlaybackSession>(
    "/api/v1/podcast-playback/sessions",
    input,
  );
}

export function updatePodcastPlaybackProgress(
  sessionID: string,
  input: ProgressInput,
) {
  return authApi.patch<PodcastPlaybackSession>(
    `/api/v1/podcast-playback/sessions/${sessionID}`,
    input,
  );
}

export function completePodcastPlaybackSession(
  sessionID: string,
  input: ProgressInput,
) {
  return authApi.post<PodcastPlaybackSession>(
    `/api/v1/podcast-playback/sessions/${sessionID}/complete`,
    input,
  );
}

export function getPodcastListeningHistory(limit = 20, offset = 0) {
  return authApi.get<PodcastListeningHistoryItem[]>(
    `/api/v1/me/podcast-listening-history?limit=${limit}&offset=${offset}`,
  );
}

export function getPodcastContinueListening(limit = 20, offset = 0) {
  return authApi.get<PodcastListeningHistoryItem[]>(
    `/api/v1/me/podcast-continue-listening?limit=${limit}&offset=${offset}`,
  );
}
