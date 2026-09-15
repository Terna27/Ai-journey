import type { CatalogStatus, Release, ReleaseType } from "./release";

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
