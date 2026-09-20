import { readAccessToken } from "../auth/sessionManager";
import { api, authApi } from "./client";
import type {
  PodcastLiveBroadcast,
  LiveAccessToken,
} from "../types/podcastLive";

export function getCurrentPodcastLive(limit = 20, offset = 0) {
  return api.get<PodcastLiveBroadcast[]>(
    `/api/v1/podcast-live/current?limit=${limit}&offset=${offset}`,
  );
}

export function getUpcomingPodcastLive(limit = 20, offset = 0) {
  return api.get<PodcastLiveBroadcast[]>(
    `/api/v1/podcast-live/upcoming?limit=${limit}&offset=${offset}`,
  );
}

export function getPodcastLive(sessionID: string) {
  return api.get<PodcastLiveBroadcast>(
    `/api/v1/podcast-live/${encodeURIComponent(sessionID)}`,
  );
}

export function getPodcastLiveListenerToken(sessionID: string) {
  return api.post<LiveAccessToken>(
    `/api/v1/podcast-live-sessions/${encodeURIComponent(sessionID)}/listener-token`,
    undefined,
    readAccessToken(),
  );
}

export function goLiveNowPodcastEpisode(episodeID: number) {
  return authApi.post<PodcastLiveBroadcast>(
    `/api/v1/me/podcast-episodes/${episodeID}/live/go-live-now`,
  );
}

export function schedulePodcastLiveEpisode(
  episodeID: number,
  scheduledStartAt: string,
) {
  return authApi.post<PodcastLiveBroadcast>(
    `/api/v1/me/podcast-episodes/${episodeID}/live/schedule`,
    { scheduled_start_at: scheduledStartAt },
  );
}

export function getOwnedPodcastLive(episodeID: number) {
  return authApi.get<PodcastLiveBroadcast>(
    `/api/v1/me/podcast-episodes/${episodeID}/live`,
  );
}

export function startPodcastLive(episodeID: number) {
  return authApi.post<PodcastLiveBroadcast>(
    `/api/v1/me/podcast-episodes/${episodeID}/live/start`,
  );
}

export function cancelPodcastLive(episodeID: number) {
  return authApi.post<PodcastLiveBroadcast>(
    `/api/v1/me/podcast-episodes/${episodeID}/live/cancel`,
  );
}

export function getPodcastLiveHostToken(sessionID: string) {
  return authApi.post<LiveAccessToken>(
    `/api/v1/podcast-live-sessions/${encodeURIComponent(sessionID)}/host-token`,
  );
}

export function endPodcastLive(episodeID: number) {
  return authApi.post<PodcastLiveBroadcast>(
    `/api/v1/me/podcast-episodes/${episodeID}/live/end`,
  );
}
