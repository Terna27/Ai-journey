import { api } from "./client";

import type {
  MoodListResponse,
  MoodTracksResponse,
  PlatformMoodMedia,
} from "../types/mood";

export function getMoods() {
  return api.get<MoodListResponse>("/api/v1/moods");
}

export function getMoodTracks(slug: string) {
  return api.get<MoodTracksResponse>(
    `/api/v1/moods/${encodeURIComponent(slug)}`,
  );
}

export function getPlatformMoodMedia() {
  return api.get<PlatformMoodMedia>("/api/v1/platform/mood-media");
}
