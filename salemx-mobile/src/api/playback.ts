import { authApi } from "./client";

import type { ListeningHistoryItem } from "../types/playback";

export type PlaybackSession = {
  id: string;
  user_id: number;
  music_id: number;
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

export type CreatePlaybackSessionInput = {
  music_id: number;
  duration_ms: number;
  position_ms: number;
};

export type UpdatePlaybackProgressInput = {
  duration_ms: number;
  position_ms: number;
  listened_ms: number;
};

export type ListeningHistoryParams = {
  limit?: number;
  offset?: number;
};

export function createPlaybackSession(input: CreatePlaybackSessionInput) {
  return authApi.post<PlaybackSession>("/api/v1/playback/sessions", input);
}

export function updatePlaybackProgress(
  sessionID: string,
  input: UpdatePlaybackProgressInput,
) {
  return authApi.patch<PlaybackSession>(
    `/api/v1/playback/sessions/${sessionID}`,
    input,
  );
}

export function completePlaybackSession(
  sessionID: string,
  input: UpdatePlaybackProgressInput,
) {
  return authApi.post<PlaybackSession>(
    `/api/v1/playback/sessions/${sessionID}/complete`,
    input,
  );
}

export function getListeningHistory(params: ListeningHistoryParams = {}) {
  const query = new URLSearchParams();

  if (params.limit !== undefined) {
    query.set("limit", String(params.limit));
  }

  if (params.offset !== undefined) {
    query.set("offset", String(params.offset));
  }

  const queryString = query.toString();

  const path = queryString
    ? `/api/v1/me/listening-history?${queryString}`
    : "/api/v1/me/listening-history";

  return authApi.get<ListeningHistoryItem[]>(path);
}
