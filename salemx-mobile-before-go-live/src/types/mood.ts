import type { MusicTrack } from "./music";

export type Mood = {
  id: number;
  name: string;
  slug: string;
  description: string;
  is_active: boolean;
  sort_order: number;
  track_count: number;
};

export type MoodListResponse = {
  moods: Mood[];
};

export type MoodTracksResponse = {
  mood: Mood;
  tracks: MusicTrack[];
};

export type PlatformMoodMedia = {
  video_url: string | null;
  updated_at: string;
};
