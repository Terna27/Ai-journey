import type { CatalogStatus, Release, ReleaseType } from "./release";
import type { Music } from "./music";

export type AdminCatalogArtist = {
  id: number;
  name: string;
  email?: string;
  bio?: string | null;
  profile_image_url?: string | null;
  hero_video_url?: string | null;
  hero_video_poster_url?: string | null;
  owner_email?: string;
  owner_is_suspended?: boolean;
  is_moderated?: boolean;
};

export type UpdateAdminCatalogArtistMediaInput = {
  profile_image?: File;
  hero_video?: File;
  hero_video_poster?: File;
};

export type AdminCatalogArtistMediaResponse = {
  artist: AdminCatalogArtist;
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
  mood_ids: number[];
  track_number: number;
  audio_key?: string;
  audio: File;
};

export type AdminCatalogTrack = Music;

export interface CatalogValidationIssue {
  code: string;
  message: string;
  track_id?: number;
  track_number?: number;
}

export interface CatalogReleaseValidation {
  valid: boolean;
  release_id: number;
  release_type: "SINGLE" | "EP" | "ALBUM";
  track_count: number;
  issues: CatalogValidationIssue[];
}

export interface AdminCatalogPublishResult {
  release: AdminCatalogRelease;
  validation: CatalogReleaseValidation;
}
