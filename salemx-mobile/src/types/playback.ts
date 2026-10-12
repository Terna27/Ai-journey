import type { MusicTrack } from "./music";

export type ListeningHistoryItem = {
  music: MusicTrack;
  last_position_ms: number;
  duration_ms: number;
  qualified_play_count: number;
  last_played_at: string;
  last_qualified_at: string | null;
};

export type PlaybackSourceType =
  | "party"
  | "radio"
  | "artist"
  | "release"
  | "home"
  | "search"
  | "genre"
  | "mood"
  | "podcast"
  | "library"
  | "playlist";

export type PlaybackSource = {
  type: PlaybackSourceType;
  id?: number | string;
  title?: string;
};

export type PlaybackRequest = {
  startPositionSeconds?: number;
  track: MusicTrack;
  queue: MusicTrack[];
  startIndex: number;
  source: PlaybackSource;
};
