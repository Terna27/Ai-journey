import { api } from "./client";

import type { PlatformGenreMedia } from "../types/genreMedia";

export function getPlatformGenreMedia() {
  return api.get<PlatformGenreMedia>("/api/v1/platform/genre-media");
}
