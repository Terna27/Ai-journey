import type { DiscoveryHeroArtist, SearchArtist } from "./artist";

import type { MusicTrack } from "./music";

import type { SearchRelease } from "./release";

export type DiscoveryGenre = {
  name: string;
  track_count: number;
};

export type DiscoveryResult = {
  trending_tracks: MusicTrack[];
  new_tracks: MusicTrack[];
  new_releases: SearchRelease[];
  popular_artists: SearchArtist[];
  genres: DiscoveryGenre[];
};

export type DiscoveryHeroResult = {
  artists: DiscoveryHeroArtist[];
};
