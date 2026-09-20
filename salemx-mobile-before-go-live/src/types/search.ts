import type { SearchArtist } from "./artist";

import type { MusicTrack } from "./music";

import type { SearchRelease } from "./release";

export type SearchType = "all" | "track" | "artist" | "release";

export type SearchSort = "relevance" | "newest" | "popular";

export type SearchPagination = {
  page: number;
  limit: number;
  track_total: number;
  artist_total: number;
  release_total: number;
  track_has_more: boolean;
  artist_has_more: boolean;
  release_has_more: boolean;
};

export type SearchResult = {
  query: string;
  type: SearchType;
  sort: SearchSort;
  genre?: string;
  tracks: MusicTrack[];
  artists: SearchArtist[];
  releases: SearchRelease[];
  pagination: SearchPagination;
};

export type SearchParams = {
  q: string;
  type?: SearchType;
  sort?: SearchSort;
  genre?: string;
  page?: number;
  limit?: number;
};
