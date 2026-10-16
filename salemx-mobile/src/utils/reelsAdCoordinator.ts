import type { AdDeliveryItem } from "../types/ads";
import type { ReelFeedItem } from "../types/reel";

export type PlayEvaluationParams = {
  durationSeconds: number;
  loopPlaybackMs: number;
  isDisqualified: boolean;
  minThresholdRatio?: number;
};

/**
 * Evaluates whether an organic Reel loop qualifies as a genuine full playback.
 * Requires actual foreground playing time >= 85% of duration (or duration - 1.5s),
 * and strictly rejects loops with seeking, backgrounding, or pausing.
 */
export function evaluateOrganicPlayCompletion({
  durationSeconds,
  loopPlaybackMs,
  isDisqualified,
  minThresholdRatio = 0.85,
}: PlayEvaluationParams): boolean {
  if (isDisqualified) {
    return false;
  }

  const durationMs =
    Number.isFinite(durationSeconds) && durationSeconds > 0
      ? durationSeconds * 1000
      : 3000;

  const requiredMs = Math.min(
    durationMs * minThresholdRatio,
    Math.max(durationMs - 1500, 1000),
  );

  return loopPlaybackMs >= requiredMs;
}

/**
 * Checks if 5 genuine consecutive plays have completed.
 */
export function shouldTriggerRepeatedPlayAd(consecutivePlays: number): boolean {
  return consecutivePlays >= 5;
}

/**
 * Coordinates repeated-play and feed-position triggers.
 * If the repeated-play trigger fires when the immediate next feed item is already
 * a feed-position sponsored ad, removes the feed-position ad to prevent back-to-back ads.
 */
export function coordinateAdTriggers(
  items: ReelFeedItem[],
  activeIndex: number,
): {
  updatedItems: ReelFeedItem[];
  hadCoincidingFeedAd: boolean;
} {
  const nextItem = items[activeIndex + 1];
  if (nextItem?.is_sponsored) {
    return {
      updatedItems: items.filter((_, idx) => idx !== activeIndex + 1),
      hadCoincidingFeedAd: true,
    };
  }

  return {
    updatedItems: items,
    hadCoincidingFeedAd: false,
  };
}

/**
 * Prunes a completed/skipped sponsored ad from the feed.
 * Adjusts the active index and ensures subsequent organic reels shift into place
 * so backward navigation from the next reel reaches the preceding organic reel.
 */
export function pruneConsumedAdFromFeed(
  items: ReelFeedItem[],
  adIndex: number,
): {
  updatedItems: ReelFeedItem[];
  adjustedActiveIndex: number;
} {
  if (adIndex < 0 || adIndex >= items.length || !items[adIndex].is_sponsored) {
    return {
      updatedItems: items,
      adjustedActiveIndex: adIndex,
    };
  }

  const updatedItems = items.filter((_, idx) => idx !== adIndex);
  return {
    updatedItems,
    adjustedActiveIndex: adIndex,
  };
}

/**
 * Verifies whether backward navigation from currentIndex will reach the preceding organic reel
 * without encountering a consumed sponsored ad.
 */
export function getPreviousReelTarget(
  items: ReelFeedItem[],
  currentIndex: number,
): ReelFeedItem | null {
  if (currentIndex <= 0 || currentIndex >= items.length) {
    return null;
  }
  return items[currentIndex - 1] ?? null;
}

/**
 * Formats a delivered ad item as a ReelFeedItem for rendering in ReelCard.
 */
export function buildAdFeedItem(ad: AdDeliveryItem): ReelFeedItem {
  return {
    is_sponsored: true,
    ad: ad,
    reel: {
      id: -(ad.creative_id * 1000 + ad.campaign_id),
      creator_user_id: 0,
      video_url: ad.media_url,
      caption: ad.name,
      duration_ms: ad.duration_seconds
        ? Math.round(ad.duration_seconds * 1000)
        : 15000,
      visibility: "PUBLIC",
      processing_status: "READY",
      moderation_status: "APPROVED",
      music_volume: 1,
      original_audio_volume: 1,
      original_audio_muted: false,
      view_count: 0,
      like_count: 0,
      comment_count: 0,
      save_count: 0,
      share_count: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    creator: {
      user_id: 0,
      name: ad.advertiser_name || "Sponsored",
      avatar: null,
    },
    viewer: {
      liked: false,
      saved: false,
      followed_creator: false,
    },
  };
}
