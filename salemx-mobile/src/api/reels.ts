import { apiRequest, authApi } from "./client";

import type {
  ReelEngagementState,
  ReelFeedResponse,
  ReelFeedItem,
  ReelViewProgressInput,
  ReelViewSession,
  ReelComment,
  ReelCommentReactionState,
  ReelCommentReactorsResponse,
  ReelCommentReactionType,
  ReelCommentsResponse,
  ReelShareResult,
} from "../types/reel";

export function deleteMyReel(reelID: number) {
  return apiRequest<void>(`/api/v1/me/reels/${reelID}`, {
    method: "DELETE",
    authenticated: true,
  });
}

export type ReelFeedMode = "for_you" | "following";

type GetReelsOptions = {
  limit?: number;
  cursor?: string | null;
  feed?: ReelFeedMode;
};

/*
 * Public Reel endpoints use authenticated=true deliberately.
 *
 * When a Salem-X session exists, apiRequest attaches the access token
 * and the backend returns personalized viewer state.
 *
 * When no session exists, no token is sent and the public Reel route
 * continues to work anonymously.
 */
export function getReels(options: GetReelsOptions = {}) {
  const params = new URLSearchParams();

  if (options.limit) {
    params.set("limit", String(options.limit));
  }

  if (options.cursor) {
    params.set("cursor", options.cursor);
  }

  if (options.feed) {
    params.set("feed", options.feed);
  }

  const query = params.toString();

  return apiRequest<ReelFeedResponse>(
    query ? `/api/v1/reels?${query}` : "/api/v1/reels",
    {
      method: "GET",
      authenticated: true,
    },
  );
}

export function getReel(reelID: number) {
  return apiRequest<ReelFeedItem>(`/api/v1/reels/${reelID}`, {
    method: "GET",
    authenticated: true,
  });
}

export function likeReel(reelID: number) {
  return authApi.post<ReelEngagementState>(
    `/api/v1/reels/${reelID}/like`,
    undefined,
  );
}

export function unlikeReel(reelID: number) {
  return apiRequest<ReelEngagementState>(`/api/v1/reels/${reelID}/like`, {
    method: "DELETE",
    authenticated: true,
  });
}

export function saveReel(reelID: number) {
  return authApi.post<ReelEngagementState>(
    `/api/v1/reels/${reelID}/save`,
    undefined,
  );
}

export function unsaveReel(reelID: number) {
  return apiRequest<ReelEngagementState>(`/api/v1/reels/${reelID}/save`, {
    method: "DELETE",
    authenticated: true,
  });
}

export function recordReelViewProgress(
  reelID: number,
  input: ReelViewProgressInput,
) {
  return authApi.post<ReelViewSession>(`/api/v1/reels/${reelID}/view`, input);
}

export function getReelComments(
  reelID: number,
  options: {
    limit?: number;
    cursor?: number | null;
  } = {},
) {
  const params = new URLSearchParams();

  if (options.limit) {
    params.set("limit", String(options.limit));
  }

  if (options.cursor) {
    params.set("cursor", String(options.cursor));
  }

  const query = params.toString();

  return apiRequest<ReelCommentsResponse>(
    query
      ? `/api/v1/reels/${reelID}/comments?${query}`
      : `/api/v1/reels/${reelID}/comments`,
    {
      method: "GET",
      authenticated: true,
    },
  );
}

export function createReelComment(
  reelID: number,
  body: string,
  parentCommentID?: number | null,
) {
  return authApi.post<ReelComment>(`/api/v1/reels/${reelID}/comments`, {
    body,
    ...(parentCommentID ? { parent_comment_id: parentCommentID } : {}),
  });
}

export function updateReelComment(
  reelID: number,
  commentID: number,
  body: string,
) {
  return apiRequest<ReelComment>(
    `/api/v1/reels/${reelID}/comments/${commentID}`,
    {
      method: "PATCH",
      authenticated: true,
      body: { body },
    },
  );
}

export function deleteReelComment(reelID: number, commentID: number) {
  return apiRequest<void>(`/api/v1/reels/${reelID}/comments/${commentID}`, {
    method: "DELETE",
    authenticated: true,
  });
}

export function setReelCommentReaction(
  reelID: number,
  commentID: number,
  reactionType: ReelCommentReactionType,
) {
  return apiRequest<ReelCommentReactionState>(
    `/api/v1/reels/${reelID}/comments/${commentID}/reaction`,
    {
      method: "PUT",
      authenticated: true,
      body: {
        reaction_type: reactionType,
      },
    },
  );
}

export function removeReelCommentReaction(reelID: number, commentID: number) {
  return apiRequest<ReelCommentReactionState>(
    `/api/v1/reels/${reelID}/comments/${commentID}/reaction`,
    {
      method: "DELETE",
      authenticated: true,
    },
  );
}

export function getReelCommentReactors(
  reelID: number,
  commentID: number,
  reactionType: ReelCommentReactionType,
) {
  return apiRequest<ReelCommentReactorsResponse>(
    `/api/v1/reels/${reelID}/comments/${commentID}/reactions?type=${encodeURIComponent(
      reactionType,
    )}`,
    {
      method: "GET",
      authenticated: true,
    },
  );
}

export function recordReelShare(reelID: number, shareTarget = "native") {
  return authApi.post<ReelShareResult>(`/api/v1/reels/${reelID}/share`, {
    share_target: shareTarget,
  });
}
