import type { MusicTrack } from "./music";

export type ChartArtist = {
  id: number;
  name: string;
  profile_image_url?: string;
};

export type ChartSongEntry = {
  rank: number;
  track: MusicTrack;
  stream_count: number;
  total_listened_ms: number;
};

export type ChartArtistEntry = {
  rank: number;
  artist: ChartArtist;
  stream_count: number;
  total_listened_ms: number;
};

export type ChartsResult = {
  as_of: string;
  window_start: string;
  window_end: string;
  window_days: number;
  scope_label: string;
  top_songs: ChartSongEntry[];
  top_artists: ChartArtistEntry[];
};
