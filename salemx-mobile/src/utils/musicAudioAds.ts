import type { AdDeliveryItem } from "../types/ads";

export const MUSIC_AUDIO_AD_PLACEMENT = "music_audio_interstitial";
export const TRACKS_PER_AUDIO_AD = 3;
export const MUSIC_AD_FETCH_TIMEOUT_MS = 3500;
export const MUSIC_AD_LOAD_TIMEOUT_MS = 6000;
export const MUSIC_AD_IMPRESSION_MIN_MS = 1000;
export const SEEK_TO_END_THRESHOLD_SECONDS = 5;
export const SEEK_TO_END_MIN_RATIO = 0.85;

export type ActiveAdDisplayState = {
  ad: AdDeliveryItem;
  isLoading: boolean;
  positionSeconds: number;
  durationSeconds: number;
  remainingSeconds: number;
  progress: number;
};

/**
 * Determines whether the current listener/session is eligible for
 * music audio interstitial ads.
 *
 * - Premium listeners remain ad-free.
 * - Signed-in listeners whose Premium status is still unknown skip ads.
 * - Podcasts, live/party sessions, and non-music sessions are excluded.
 */
export function isEligibleForMusicAudioAd(params: {
  authStatus: "restoring" | "authenticated" | "unauthenticated";
  premiumActive: boolean;
  premiumStatusKnown: boolean;
  playableKind: "music" | "podcast" | null;
  partyMode: boolean;
}): boolean {
  if (params.playableKind !== "music" || params.partyMode) {
    return false;
  }

  if (params.authStatus === "restoring") {
    return false;
  }

  if (params.premiumActive) {
    return false;
  }

  if (params.authStatus === "authenticated" && !params.premiumStatusKnown) {
    return false;
  }

  return true;
}

/**
 * Flags seeks that jump near or directly to the end of a track so they do not
 * count as a naturally completed song.
 */
export function isSeekConsideredEndSkip(params: {
  targetSeconds: number;
  durationSeconds: number;
}): boolean {
  const { targetSeconds, durationSeconds } = params;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return false;
  }

  if (!Number.isFinite(targetSeconds) || targetSeconds < 0) {
    return false;
  }

  return (
    targetSeconds >= Math.max(0, durationSeconds - SEEK_TO_END_THRESHOLD_SECONDS) ||
    targetSeconds / durationSeconds >= SEEK_TO_END_MIN_RATIO
  );
}

/**
 * Verifies that a track completion event represents a single genuine,
 * uninterrupted music track completion eligible to count toward the ad break.
 */
export function canCountNaturalTrackCompletion(params: {
  playableKind: "music" | "podcast" | null;
  partyMode: boolean;
  isPlayingAd: boolean;
  hasPlaybackError: boolean;
  seekDisqualified: boolean;
  alreadyCounted: boolean;
  sleepMode: "off" | "minutes" | "end";
}): boolean {
  if (params.playableKind !== "music" || params.partyMode) {
    return false;
  }

  if (
    params.isPlayingAd ||
    params.hasPlaybackError ||
    params.seekDisqualified ||
    params.alreadyCounted
  ) {
    return false;
  }

  if (params.sleepMode === "end") {
    return false;
  }

  return true;
}

/**
 * Selects one eligible audio creative from the delivery response.
 */
export function selectEligibleAudioAdCreative(
  ads: AdDeliveryItem[] | null | undefined,
): AdDeliveryItem | null {
  if (!Array.isArray(ads)) {
    return null;
  }

  return (
    ads.find(
      (item) =>
        item &&
        item.media_type === "audio" &&
        typeof item.media_url === "string" &&
        item.media_url.trim().length > 0,
    ) ?? null
  );
}

/**
 * Crossfade must yield on the third completed track so the song finishes
 * fully before the voice ad plays without overlapping music.
 */
export function shouldYieldCrossfadeForAdBreak(params: {
  completedTracksSinceAd: number;
  eligibleForAd: boolean;
  hasNextAutoTrack: boolean;
}): boolean {
  if (!params.eligibleForAd || !params.hasNextAutoTrack) {
    return false;
  }

  return params.completedTracksSinceAd + 1 >= TRACKS_PER_AUDIO_AD;
}

/**
 * Evaluates a natural music track completion transition, updating the
 * completed-track count and indicating whether an ad break should precede the
 * next automatic track.
 */
export function evaluateTrackCompletionTransition(params: {
  completedTracksSinceAd: number;
  canCountCompletion: boolean;
  eligibleForAd: boolean;
  hasNextAutoTrack: boolean;
}): {
  nextCompletedTracksSinceAd: number;
  shouldPlayAd: boolean;
} {
  const incremented = params.canCountCompletion
    ? params.completedTracksSinceAd + 1
    : params.completedTracksSinceAd;

  if (!params.hasNextAutoTrack) {
    return {
      nextCompletedTracksSinceAd: Math.min(incremented, TRACKS_PER_AUDIO_AD),
      shouldPlayAd: false,
    };
  }

  if (params.eligibleForAd && incremented >= TRACKS_PER_AUDIO_AD) {
    return {
      nextCompletedTracksSinceAd: 0,
      shouldPlayAd: true,
    };
  }

  return {
    nextCompletedTracksSinceAd: incremented,
    shouldPlayAd: false,
  };
}

/**
 * Computes ad playback progress and rounded-up remaining seconds for display.
 */
export function computeAdTiming(params: {
  playerPositionSeconds: number;
  playerDurationSeconds: number;
  creativeDurationSeconds?: number | null;
}): {
  positionSeconds: number;
  durationSeconds: number;
  remainingSeconds: number;
  progress: number;
} {
  const fallbackDuration =
    typeof params.creativeDurationSeconds === "number" &&
    Number.isFinite(params.creativeDurationSeconds) &&
    params.creativeDurationSeconds > 0
      ? params.creativeDurationSeconds
      : 0;

  const durationSeconds =
    Number.isFinite(params.playerDurationSeconds) &&
    params.playerDurationSeconds > 0
      ? params.playerDurationSeconds
      : fallbackDuration;

  const rawPosition =
    Number.isFinite(params.playerPositionSeconds) &&
    params.playerPositionSeconds > 0
      ? params.playerPositionSeconds
      : 0;

  const positionSeconds =
    durationSeconds > 0 ? Math.min(durationSeconds, rawPosition) : rawPosition;

  const remainingSeconds =
    durationSeconds > 0
      ? Math.max(0, Math.ceil(durationSeconds - positionSeconds))
      : 0;

  const progress =
    durationSeconds > 0
      ? Math.min(1, Math.max(0, positionSeconds / durationSeconds))
      : 0;

  return {
    positionSeconds,
    durationSeconds,
    remainingSeconds,
    progress,
  };
}

export function formatRemainingAdTime(remainingSeconds: number): string {
  const safe = Number.isFinite(remainingSeconds)
    ? Math.max(0, Math.floor(remainingSeconds))
    : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}
