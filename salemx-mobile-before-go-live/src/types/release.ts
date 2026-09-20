import type { MusicTrack } from "./music";

export type ReleaseType = "SINGLE" | "EP" | "ALBUM";

export type CatalogStatus = "DRAFT" | "SCHEDULED" | "LIVE";

export type SearchRelease = {
  id: number;
  artist_id: number;
  artist_name: string;
  title: string;
  release_type: ReleaseType;
  cover_image_url: string;
  description: string;
  release_date: string | null;
};

export type Release = {
  id: number;
  artist_id: number;
  title: string;
  release_type: ReleaseType;
  cover_image_url: string;
  cover_image_public_id: string;
  description: string;
  release_date: string | null;
  is_published: boolean;
  catalog_status: CatalogStatus;
  created_at: string;
  updated_at: string;
};

export type ReleaseDetails = {
  release: Release;
  tracks: MusicTrack[];
};
