import type { MusicTrack } from "./music";

export type Playlist = {
  id: number;
  user_id: number;
  name: string;
  description: string;
  is_public: boolean;
  created_at: string;
  updated_at: string;
};

export type PlaylistDetails = {
  playlist: Playlist;
  tracks: MusicTrack[];
};

export type PlaylistInput = {
  name: string;
  description: string;
  is_public: boolean;
};
