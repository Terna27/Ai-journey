import type { ReelFeedItem, ReelLiveBroadcast } from "../types/reel";
import type { RootStackParamList } from "../navigation/types";
import type { PodcastLiveBroadcast } from "../types/podcastLive";

export type LiveRoomNavParams = RootStackParamList["LiveRoom"];

export type SessionStatusFetcher = (
  sessionID: string
) => Promise<PodcastLiveBroadcast>;

export type LiveJoinErrorLike = {
  name?: string;
  status?: number;
  code?: string | null;
  message?: string;
};

function isAPIErrorLike(err: unknown): err is LiveJoinErrorLike {
  return (
    typeof err === "object" &&
    err !== null &&
    ("status" in err || "code" in err || (err as Error).name === "APIError")
  );
}

/**
 * Format scheduled start time into user's local timezone.
 */
export function formatScheduledStart(dateIsoString: string): string {
  try {
    const date = new Date(dateIsoString);
    if (Number.isNaN(date.getTime())) {
      return dateIsoString;
    }
    return (
      date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      }) +
      " " +
      date.toLocaleTimeString(undefined, {
        hour: "numeric",
        minute: "2-digit",
      })
    );
  } catch {
    return dateIsoString;
  }
}

/**
 * Construct exact navigation parameters for LiveRoomScreen.
 */
export function buildLiveRoomParams(live: ReelLiveBroadcast): LiveRoomNavParams {
  return {
    mode: "listener",
    sessionID: live.session_id,
    episodeID: live.episode_id,
    episodeTitle: live.episode_title,
    podcastTitle: live.podcast_title,
    artworkURL: live.artwork_url?.trim() ? live.artwork_url.trim() : undefined,
    sessionStatus: live.status,
  };
}

/**
 * Determines whether a reel live broadcast is joinable via LiveRoom navigation.
 * Scheduled broadcasts must never navigate to LiveRoom.
 */
export function canNavigateToLive(
  live: ReelLiveBroadcast | null | undefined
): boolean {
  return Boolean(live && live.status === "LIVE");
}

/**
 * Resolves active live state for a Reel, ensuring sponsored reels
 * never display live stream badges.
 */
export function resolveReelLiveState(item: ReelFeedItem): {
  isLive: boolean;
  isScheduled: boolean;
  liveBroadcast: ReelLiveBroadcast | null;
} {
  if (item.is_sponsored || !item.live_broadcast) {
    return {
      isLive: false,
      isScheduled: false,
      liveBroadcast: null,
    };
  }

  const live = item.live_broadcast;
  return {
    isLive: live.status === "LIVE",
    isScheduled: live.status === "SCHEDULED",
    liveBroadcast: live,
  };
}

/**
 * Resolves accurate user-facing messaging for live stream join failures.
 *
 * The backend returns HTTP 409 (LIVE_SESSION_NOT_JOINABLE) for both scheduled
 * and ended sessions. If the initial token request fails with 409, this helper
 * inspects the authoritative public session status to distinguish between:
 * - ENDED / CANCELLED: "This broadcast has ended or is no longer available."
 * - SCHEDULED: "This broadcast has not started yet."
 * - Status fetch failure / neutral fallback: "This live broadcast is currently unavailable. Please return to Reels."
 */
export async function resolveLiveJoinErrorMessage(
  error: unknown,
  sessionID?: string,
  fetchStatus?: SessionStatusFetcher,
): Promise<string> {
  if (isAPIErrorLike(error)) {
    if (error.code === "NETWORK_ERROR") {
      return "Could not reach Salem-X. Check your connection and make sure the backend is running.";
    }

    if (error.code === "LIVE_START_TOO_EARLY") {
      return "This broadcast can start up to 10 minutes before its scheduled time.";
    }

    if (
      error.status === 401 ||
      error.code === "SESSION_EXPIRED" ||
      error.code === "INVALID_TOKEN"
    ) {
      return error.message || "Your session has expired. Please sign in again.";
    }

    if (error.code === "LIVE_SESSION_NOT_JOINABLE" || error.status === 409) {
      if (!sessionID || !fetchStatus) {
        return "This live broadcast is currently unavailable. Please return to Reels.";
      }

      try {
        const broadcast = await fetchStatus(sessionID);
        const status = broadcast?.live_session?.status;

        if (status === "ENDED" || status === "CANCELLED") {
          return "This broadcast has ended or is no longer available.";
        }

        if (status === "SCHEDULED") {
          return "This broadcast has not started yet.";
        }

        return "This live broadcast is currently unavailable. Please return to Reels.";
      } catch (statusError) {
        // Backend hides cancelled / unpublished sessions by returning 404
        if (isAPIErrorLike(statusError) && statusError.status === 404) {
          return "This broadcast has ended or is no longer available.";
        }

        return "This live broadcast is currently unavailable. Please return to Reels.";
      }
    }

    return error.message || "Request failed";
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Something went wrong.";
}
