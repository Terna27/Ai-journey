import { authApi } from "./client";

import type { ReelFeedResponse } from "../types/reel";

export type GetMyReelsInput = {
  cursor?: string | null;
  limit?: number;
};

export function getMyReels(input: GetMyReelsInput = {}) {
  const params = new URLSearchParams();

  if (input.cursor?.trim()) {
    params.set("cursor", input.cursor.trim());
  }

  params.set("limit", String(input.limit ?? 20));

  return authApi.get<ReelFeedResponse>(`/api/v1/me/reels?${params.toString()}`);
}
