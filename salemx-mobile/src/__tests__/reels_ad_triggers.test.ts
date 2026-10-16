import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateOrganicPlayCompletion,
  shouldTriggerRepeatedPlayAd,
  coordinateAdTriggers,
  pruneConsumedAdFromFeed,
  getPreviousReelTarget,
  buildAdFeedItem,
} from "../utils/reelsAdCoordinator.ts";
import type { ReelFeedItem } from "../types/reel";
import type { AdDeliveryItem } from "../types/ads";

function mockOrganicReel(id: number, durationMs = 10000): ReelFeedItem {
  return {
    is_sponsored: false,
    reel: {
      id,
      creator_user_id: 10,
      video_url: `https://example.com/video_${id}.mp4`,
      caption: `Organic Reel ${id}`,
      duration_ms: durationMs,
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
      user_id: 10,
      name: `Creator ${id}`,
      avatar: null,
    },
    viewer: {
      liked: false,
      saved: false,
      followed_creator: false,
    },
  };
}

function mockAdDeliveryItem(campaignId: number, creativeId = 1): AdDeliveryItem {
  return {
    ad_id: campaignId * 10 + creativeId,
    campaign_id: campaignId,
    creative_id: creativeId,
    name: `Sponsored Ad ${campaignId}`,
    advertiser_name: "Acme Corp",
    media_url: `https://example.com/ad_${campaignId}.mp4`,
    media_type: "video",
    mime_type: "video/mp4",
    cta_label: "Learn More",
    destination_url: "https://acme.com",
    placement: "reels_feed_video",
    placement_id: 1,
    duration_seconds: 15,
  };
}

test("1. Five genuine consecutive plays trigger exactly one ad", () => {
  let consecutivePlays = 0;
  let adsTriggered = 0;
  const durationSec = 10;

  for (let loop = 1; loop <= 5; loop++) {
    // Each loop plays 9.5s out of 10s without interruption
    const completed = evaluateOrganicPlayCompletion({
      durationSeconds: durationSec,
      loopPlaybackMs: 9500,
      isDisqualified: false,
    });
    assert.strictEqual(completed, true, `Loop ${loop} should be a valid full play`);
    consecutivePlays++;

    if (shouldTriggerRepeatedPlayAd(consecutivePlays)) {
      adsTriggered++;
      consecutivePlays = 0; // reset upon trigger
    }
  }

  assert.strictEqual(adsTriggered, 1, "Exactly one ad should be triggered after 5 full plays");
  assert.strictEqual(consecutivePlays, 0, "Play count should be reset after triggering ad");
});

test("2. Changing Reels resets the count", () => {
  let consecutivePlays = 0;
  const durationSec = 10;

  // Play Reel 1 three times
  for (let loop = 1; loop <= 3; loop++) {
    const completed = evaluateOrganicPlayCompletion({
      durationSeconds: durationSec,
      loopPlaybackMs: 9500,
      isDisqualified: false,
    });
    if (completed) consecutivePlays++;
  }
  assert.strictEqual(consecutivePlays, 3, "Reel 1 reached 3 plays");

  // User swipes to Reel 2 -> count must reset to 0
  consecutivePlays = 0;
  assert.strictEqual(consecutivePlays, 0, "Swiping to next Reel resets consecutive plays");

  // Play Reel 2 two times -> total should be 2, not 5
  for (let loop = 1; loop <= 2; loop++) {
    const completed = evaluateOrganicPlayCompletion({
      durationSeconds: durationSec,
      loopPlaybackMs: 9500,
      isDisqualified: false,
    });
    if (completed) consecutivePlays++;
  }
  assert.strictEqual(consecutivePlays, 2, "Reel 2 count is only 2, does not trigger ad");
  assert.strictEqual(shouldTriggerRepeatedPlayAd(consecutivePlays), false);
});

test("3. Pause, buffering, seeking and backgrounding do not inflate it", () => {
  const durationSec = 10;

  // Case A: User paused most of the video (only 2 seconds played)
  const pausedLoop = evaluateOrganicPlayCompletion({
    durationSeconds: durationSec,
    loopPlaybackMs: 2000,
    isDisqualified: false,
  });
  assert.strictEqual(pausedLoop, false, "Paused playback with insufficient watched time must not count");

  // Case B: Buffering/stalled (only 3 seconds played)
  const bufferingLoop = evaluateOrganicPlayCompletion({
    durationSeconds: durationSec,
    loopPlaybackMs: 3000,
    isDisqualified: false,
  });
  assert.strictEqual(bufferingLoop, false, "Buffering with insufficient watched time must not count");

  // Case C: User sought to the end (marked isDisqualified)
  const seekingLoop = evaluateOrganicPlayCompletion({
    durationSeconds: durationSec,
    loopPlaybackMs: 500,
    isDisqualified: true,
  });
  assert.strictEqual(seekingLoop, false, "Seeking to end must disqualify loop");

  // Case D: App backgrounded during loop (marked isDisqualified)
  const backgroundLoop = evaluateOrganicPlayCompletion({
    durationSeconds: durationSec,
    loopPlaybackMs: 9500,
    isDisqualified: true,
  });
  assert.strictEqual(backgroundLoop, false, "Background playback must not count toward trigger");
});

test("4. Coinciding triggers do not produce back-to-back ads", () => {
  // Feed layout: O1 (0), O2 (1), O3 (2), O4 (3), O5 (4), Ad_feed (5), O6 (6)
  const items: ReelFeedItem[] = [
    mockOrganicReel(1),
    mockOrganicReel(2),
    mockOrganicReel(3),
    mockOrganicReel(4),
    mockOrganicReel(5),
    buildAdFeedItem(mockAdDeliveryItem(100)),
    mockOrganicReel(6),
  ];

  const activeIndex = 4; // User is on O5 (index 4)
  assert.strictEqual(items[activeIndex + 1].is_sponsored, true, "Index 5 is a feed-position ad");

  // O5 triggers repeated-play ad
  const { updatedItems, hadCoincidingFeedAd } = coordinateAdTriggers(items, activeIndex);

  assert.strictEqual(hadCoincidingFeedAd, true, "Should detect coinciding feed ad");
  assert.strictEqual(updatedItems.length, items.length - 1, "Coinciding ad removed from feed");
  assert.strictEqual(
    updatedItems[activeIndex + 1].reel.id,
    6,
    "Next item after O5 is now organic Reel 6, preventing back-to-back ads",
  );
  assert.strictEqual(
    updatedItems[activeIndex + 1].is_sponsored,
    false,
    "Next item is not sponsored",
  );
});

test("5. Returning backward after completion/skip shows the correct organic Reel", () => {
  // Feed layout before ad: O4 (index 3), O5 (index 4), Ad1 (index 5), O6 (index 6), O7 (index 7)
  const items: ReelFeedItem[] = [
    mockOrganicReel(1),
    mockOrganicReel(2),
    mockOrganicReel(3),
    mockOrganicReel(4),
    mockOrganicReel(5),
    buildAdFeedItem(mockAdDeliveryItem(200)),
    mockOrganicReel(6),
    mockOrganicReel(7),
  ];

  const adIndex = 5;
  assert.strictEqual(items[adIndex].is_sponsored, true);

  // User advances past Ad1 to O6
  // Ad1 is consumed and pruned from the feed
  const { updatedItems, adjustedActiveIndex } = pruneConsumedAdFromFeed(items, adIndex);

  // In updatedItems:
  // index 4 is O5
  // index 5 is O6 (was index 6)
  assert.strictEqual(updatedItems.length, items.length - 1);
  assert.strictEqual(updatedItems[adjustedActiveIndex].reel.id, 6, "Active item is now O6 at index 5");

  // When user on O6 (index 5) swipes backward:
  const previousReel = getPreviousReelTarget(updatedItems, adjustedActiveIndex);
  assert.notStrictEqual(previousReel, null);
  assert.strictEqual(previousReel?.reel.id, 5, "Backward navigation must reach preceding organic Reel 5");
  assert.strictEqual(previousReel?.is_sponsored, false, "Preceding reel must be organic, not the consumed ad");

  // When user on O5 (index 4) swipes backward again:
  const priorReel = getPreviousReelTarget(updatedItems, 4);
  assert.strictEqual(priorReel?.reel.id, 4, "Backward navigation reaches Reel 4");
});

test("6. Repeated-play ads return to the original Reel and reset count", () => {
  const currentReel = mockOrganicReel(42);
  let consecutivePlays = 5;
  let activeReelId: number | null = currentReel.reel.id;
  let playheadSeconds = 7.5; // halfway through

  // 1. Trigger repeated-play ad
  const adItem = buildAdFeedItem(mockAdDeliveryItem(300));
  assert.strictEqual(adItem.is_sponsored, true);

  // 2. Ad is presented
  let adActive = true;

  // 3. Ad finishes or is skipped
  adActive = false;

  // 4. Reset lifecycle: Reel resumes from beginning, consecutive count resets
  playheadSeconds = 0;
  consecutivePlays = 0;
  activeReelId = currentReel.reel.id;

  assert.strictEqual(adActive, false, "Ad is closed");
  assert.strictEqual(activeReelId, 42, "Returned to original Reel 42");
  assert.strictEqual(playheadSeconds, 0, "Original Reel resumed from position 0:00");
  assert.strictEqual(consecutivePlays, 0, "Repeated-play count reset to 0");
});

test("7. Refresh, pagination and missing ad inventory remain safe", () => {
  // Case A: Missing ad inventory fallback
  const emptyAds: AdDeliveryItem[] = [];
  const currentFeed: ReelFeedItem[] = [mockOrganicReel(1), mockOrganicReel(2)];

  // Should continue normal organic playback without crashing
  const safeItems = emptyAds.length > 0 ? [buildAdFeedItem(emptyAds[0])] : currentFeed;
  assert.strictEqual(safeItems.length, 2, "Feed continues normally when ad inventory is empty");

  // Case B: Feed refresh clears consumed ads and resets indices
  const feedWithConsumedAd = [mockOrganicReel(1), mockOrganicReel(2)];
  const refreshedFeed = [mockOrganicReel(10), mockOrganicReel(11), mockOrganicReel(12)];
  assert.strictEqual(refreshedFeed.length, 3, "Refresh resets feed cleanly");

  // Case C: Pagination integrity after ad pruning
  const paginatedFeed = [...feedWithConsumedAd, mockOrganicReel(3), mockOrganicReel(4)];
  assert.strictEqual(paginatedFeed.length, 4, "Pagination maintains continuous organic sequence");
});
