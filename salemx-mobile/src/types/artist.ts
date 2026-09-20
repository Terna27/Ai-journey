import type { MusicTrack } from "./music";

export type SearchArtist = {
  id: number;
  name: string;
  profile_image_url?: string;
};

export type DiscoveryHeroArtist = {
  id: number;
  name: string;
  bio?: string;
  profile_image_url?: string;
  hero_video_url: string;
  hero_video_poster_url?: string;
  engagement_score: number;
  track_count: number;
};

export type PublicArtist = {
  id: number;
  name: string;
  bio?: string;
  profile_image_url?: string;
  hero_video_url?: string;
  hero_video_poster_url?: string;
  created_at: string;
};

export type ArtistProfile = {
  artist: PublicArtist;
  tracks: MusicTrack[];
};

export type ArtistFollowStatus = {
  is_following: boolean;
  follower_count: number;
};
