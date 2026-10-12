import { api } from "./client";

export type TrackLyrics = {
  music_id: number;
  lyrics_type: "PLAIN" | "SYNCED" | "INSTRUMENTAL";
  plain_lyrics: string;
  synced_lines: { time_ms: number; end_ms?: number; text: string }[];
};

export function getTrackLyrics(musicID: number) {
  return api.get<TrackLyrics>(`/api/v1/music/${musicID}/lyrics`);
}
