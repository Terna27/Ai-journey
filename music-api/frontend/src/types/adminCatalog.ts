import type { CatalogStatus, Release, ReleaseType } from "./release";
import type { Music } from "./music";

export type AdminCatalogArtist = {
  id: number;
  name: string;
  email?: string;
  profile_image_url?: string | null;
  owner_email?: string;
  owner_is_suspended?: boolean;
  is_moderated?: boolean;
};

export type AdminCatalogArtistList = {
  artists: AdminCatalogArtist[];
  total: number;
  page: number;
  limit: number;
};

export type CreateAdminCatalogReleaseInput = {
  artist_id: number;
  title: string;
  release_type: ReleaseType;
  description: string;
  release_date: string | null;
};

export type AdminCatalogRelease = Release & {
  catalog_status: CatalogStatus;
};

export type CreateAdminCatalogTrackInput = {
  song_title: string;
  genre: string;
  track_number: number;
  audio_key?: string;
  audio: File;
};

export type AdminCatalogTrack = Music;
