import type { MusicTrack } from "./music";

export type TrackActionID =
  | "like"
  | "unlike"
  | "add-to-playlist"
  | "view-artist"
  | "view-release"
  | "lyrics";

export type TrackAction = {
  id: TrackActionID;
  label: string;
  destructive?: boolean;
};

export type TrackActionContext = {
  track: MusicTrack;
  isLiked?: boolean;
};
