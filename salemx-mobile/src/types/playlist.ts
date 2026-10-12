import type { MusicTrack } from "./music";

export type Playlist = {
  id: number;
  user_id: number;
  name: string;
  description: string;
  is_public: boolean;
  is_collaborative?: boolean;
  created_at: string;
  updated_at: string;
};

export type PlaylistDetails = {
  can_add_tracks?: boolean;
  playlist: Playlist;
  tracks: MusicTrack[];
};

export type PlaylistInput = {
  name: string;
  description: string;
  is_public: boolean;
};
