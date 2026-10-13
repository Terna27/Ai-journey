import { api, authApi } from "./client";

import type {
  CreatePodcastEpisodeInput,
  CreatePodcastInput,
  LiveAccessToken,
  Podcast,
  PodcastDetails,
  PodcastEpisode,
  PodcastLiveBroadcast,
  PodcastLiveDetails,
  PodcastListeningHistoryItem,
  PodcastPlaybackSession,
  CreatePodcastPlaybackSessionInput,
  UpdatePodcastPlaybackProgressInput,
} from "../types/podcast";

export function getMyPodcasts() {
  return authApi.get<Podcast[]>("/api/v1/me/podcasts");
}

export function getMyPodcast(podcastID: number) {
  return authApi.get<PodcastDetails>(`/api/v1/me/podcasts/${podcastID}`);
}

export function createPodcast(input: CreatePodcastInput) {
  return authApi.post<Podcast>("/api/v1/podcasts", input);
}

export function updatePodcast(
  podcastID: number,
  input: Partial<{
    title: string;
    description: string;
    category: string;
    status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
    is_explicit: boolean;
  }>,
) {
  return authApi.patch<Podcast>(`/api/v1/me/podcasts/${podcastID}`, input);
}

export function uploadPodcastArtwork(podcastID: number, formData: FormData) {
  return authApi.patch<Podcast>(
    `/api/v1/me/podcasts/${podcastID}/artwork`,
    formData,
  );
}

export function createPodcastEpisode(
  podcastID: number,
  input: CreatePodcastEpisodeInput,
) {
  return authApi.post<PodcastEpisode>(
    `/api/v1/me/podcasts/${podcastID}/episodes`,
    input,
  );
}

export function deletePodcastEpisode(episodeID: number) {
  return authApi.delete<void>(`/api/v1/me/podcast-episodes/${episodeID}`);
}

export function schedulePodcastLive(
  episodeID: number,
  scheduledStartAt: string,
) {
  return authApi.post<PodcastLiveDetails>(
    `/api/v1/me/podcast-episodes/${episodeID}/live/schedule`,
    {
      scheduled_start_at: scheduledStartAt,
    },
  );
}

export function preparePodcastLiveNow(episodeID: number) {
  return authApi.post<PodcastLiveDetails>(
    `/api/v1/me/podcast-episodes/${episodeID}/live/prepare`,
  );
}

export function getOwnedPodcastLive(episodeID: number) {
  return authApi.get<PodcastLiveDetails>(
    `/api/v1/me/podcast-episodes/${episodeID}/live`,
  );
}

export function startPodcastLive(episodeID: number) {
  return authApi.post<PodcastLiveDetails>(
    `/api/v1/me/podcast-episodes/${episodeID}/live/start`,
  );
}

export function endPodcastLive(episodeID: number) {
  return authApi.post<PodcastLiveDetails>(
    `/api/v1/me/podcast-episodes/${episodeID}/live/end`,
  );
}

export function cancelPodcastLive(episodeID: number) {
  return authApi.post<PodcastLiveDetails>(
    `/api/v1/me/podcast-episodes/${episodeID}/live/cancel`,
  );
}

export function getPodcastHostToken(sessionID: string) {
  return authApi.post<LiveAccessToken>(
    `/api/v1/podcast-live-sessions/${sessionID}/host-token`,
  );
}

export function getPodcastListenerToken(
  sessionID: string,
  authenticated = false,
) {
  const path = `/api/v1/podcast-live-sessions/${sessionID}/listener-token`;

  if (authenticated) {
    return authApi.post<LiveAccessToken>(path);
  }

  return api.post<LiveAccessToken>(path);
}

export function getCurrentPodcastLive() {
  return api.get<PodcastLiveBroadcast[]>(
    "/api/v1/podcast-live/current?limit=50&offset=0",
  );
}

export function getUpcomingPodcastLive() {
  return api.get<PodcastLiveBroadcast[]>(
    "/api/v1/podcast-live/upcoming?limit=50&offset=0",
  );
}

export function getPublicPodcastLive(sessionID: string) {
  return api.get<PodcastLiveBroadcast>(`/api/v1/podcast-live/${sessionID}`);
}

// ==========================================================
// PUBLIC PODCAST DISCOVERY
// ==========================================================

export function getPublishedPodcasts(limit = 20, offset = 0) {
  return api.get<Podcast[]>(`/api/v1/podcasts?limit=${limit}&offset=${offset}`);
}

export function getPodcastByID(podcastID: number) {
  return api.get<PodcastDetails>(`/api/v1/podcasts/${podcastID}`);
}

export function getPodcastBySlug(slug: string) {
  return api.get<PodcastDetails>(
    `/api/v1/podcasts/slug/${encodeURIComponent(slug)}`,
  );
}

// ==========================================================
// PODCAST PLAYBACK TRACKING
// ==========================================================

export function createPodcastPlaybackSession(
  payload: CreatePodcastPlaybackSessionInput,
  _token?: string,
) {
  return authApi.post<PodcastPlaybackSession>(
    "/api/v1/podcast-playback/sessions",
    payload,
  );
}

export function updatePodcastPlaybackProgress(
  sessionID: string,
  payload: UpdatePodcastPlaybackProgressInput,
  _token?: string,
) {
  return authApi.patch<PodcastPlaybackSession>(
    `/api/v1/podcast-playback/sessions/${sessionID}`,
    payload,
  );
}

export function completePodcastPlaybackSession(
  sessionID: string,
  payload: UpdatePodcastPlaybackProgressInput,
  _token?: string,
  _keepalive = false,
) {
  return authApi.post<PodcastPlaybackSession>(
    `/api/v1/podcast-playback/sessions/${sessionID}/complete`,
    payload,
  );
}

export function getPodcastListeningHistory(limit = 20, offset = 0) {
  return authApi.get<PodcastListeningHistoryItem[]>(
    `/api/v1/me/podcast-listening-history?limit=${limit}&offset=${offset}`,
  );
}

export function deletePodcast(id:number){return authApi.delete<void>(`/api/v1/me/podcasts/${id}`)}
export function updatePodcastEpisode(id:number,input:{status?:"PUBLISHED"|"DRAFT";duration_ms?:number}){return authApi.patch<PodcastEpisode>(`/api/v1/me/podcast-episodes/${id}`,input)}
export type MonthlyPodcast = {podcast:Podcast;monthly_visits:number};
export function getMonthlyPodcasts(){return api.get<MonthlyPodcast[]>("/api/v1/podcasts/monthly-top")}
export async function recordPodcastVisit(id:number){const storage=(await import('@react-native-async-storage/async-storage')).default;let visitor=await storage.getItem('podcast-visitor');if(!visitor){visitor=`visitor_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;await storage.setItem('podcast-visitor',visitor)}return api.post<void>(`/api/v1/podcasts/${id}/visit`,{visitor})}
