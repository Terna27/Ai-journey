import test from "node:test";
import assert from "node:assert/strict";

import type { AdDeliveryItem } from "../types/ads.ts";
import {
  MUSIC_AUDIO_AD_PLACEMENT,
  TRACKS_PER_AUDIO_AD,
  canCountNaturalTrackCompletion,
  computeAdTiming,
  evaluateTrackCompletionTransition,
  formatRemainingAdTime,
  isEligibleForMusicAudioAd,
  isSeekConsideredEndSkip,
  selectEligibleAudioAdCreative,
  shouldYieldCrossfadeForAdBreak,
} from "../utils/musicAudioAds.ts";

function mockCreative(
  overrides: Partial<AdDeliveryItem> = {},
): AdDeliveryItem {
  return {
    ad_id: "ad_10_1",
    campaign_id: 10,
    creative_id: 1,
    placement_id: 1,
    placement: MUSIC_AUDIO_AD_PLACEMENT,
    name: "Salem-X Test Voice Spot",
    media_type: "audio",
    mime_type: "audio/mpeg",
    media_url: "https://cdn.salemx.com.ng/ads/test-voice-8s.mp3",
    duration_seconds: 8,
    destination_url: "https://salemx.com.ng",
    cta_label: "Learn More",
    advertiser_name: "Salem-X",
    ...overrides,
  };
}

test("plays an ad after tracks 3 and 6 for free listeners and resumes Track 4 and Track 7", () => {
  const eligible = isEligibleForMusicAudioAd({
    authStatus: "authenticated",
    premiumActive: false,
    premiumStatusKnown: true,
    playableKind: "music",
    partyMode: false,
  });
  assert.equal(eligible, true);

  let count = 0;
  const sequence: string[] = [];

  for (let trackNum = 1; trackNum <= 7; trackNum += 1) {
    sequence.push(`Track ${trackNum}`);
    if (trackNum === 7) break;

    const canCount = canCountNaturalTrackCompletion({
      playableKind: "music",
      partyMode: false,
      isPlayingAd: false,
      hasPlaybackError: false,
      seekDisqualified: false,
      alreadyCounted: false,
      sleepMode: "off",
    });
    assert.equal(canCount, true);

    const transition = evaluateTrackCompletionTransition({
      completedTracksSinceAd: count,
      canCountCompletion: canCount,
      eligibleForAd: eligible,
      hasNextAutoTrack: true,
    });
    count = transition.nextCompletedTracksSinceAd;

    if (transition.shouldPlayAd) {
      sequence.push("Voice Ad");
    }
  }

  assert.deepEqual(sequence, [
    "Track 1",
    "Track 2",
    "Track 3",
    "Voice Ad",
    "Track 4",
    "Track 5",
    "Track 6",
    "Voice Ad",
    "Track 7",
  ]);
});

test("Premium listeners remain completely ad-free", () => {
  const eligible = isEligibleForMusicAudioAd({
    authStatus: "authenticated",
    premiumActive: true,
    premiumStatusKnown: true,
    playableKind: "music",
    partyMode: false,
  });
  assert.equal(eligible, false);

  let count = 0;
  let adsPlayed = 0;
  for (let trackNum = 1; trackNum <= 9; trackNum += 1) {
    const transition = evaluateTrackCompletionTransition({
      completedTracksSinceAd: count,
      canCountCompletion: true,
      eligibleForAd: eligible,
      hasNextAutoTrack: true,
    });
    count = transition.nextCompletedTracksSinceAd;
    if (transition.shouldPlayAd) adsPlayed += 1;
  }

  assert.equal(adsPlayed, 0);
});

test("skips ads when signed-in listener Premium status is still unknown, and for podcasts/parties", () => {
  assert.equal(
    isEligibleForMusicAudioAd({
      authStatus: "authenticated",
      premiumActive: false,
      premiumStatusKnown: false,
      playableKind: "music",
      partyMode: false,
    }),
    false,
  );

  assert.equal(
    isEligibleForMusicAudioAd({
      authStatus: "restoring",
      premiumActive: false,
      premiumStatusKnown: false,
      playableKind: "music",
      partyMode: false,
    }),
    false,
  );

  assert.equal(
    isEligibleForMusicAudioAd({
      authStatus: "authenticated",
      premiumActive: false,
      premiumStatusKnown: true,
      playableKind: "podcast",
      partyMode: false,
    }),
    false,
  );

  assert.equal(
    isEligibleForMusicAudioAd({
      authStatus: "authenticated",
      premiumActive: false,
      premiumStatusKnown: true,
      playableKind: "music",
      partyMode: true,
    }),
    false,
  );

  // Guest free listeners remain eligible
  assert.equal(
    isEligibleForMusicAudioAd({
      authStatus: "unauthenticated",
      premiumActive: false,
      premiumStatusKnown: false,
      playableKind: "music",
      partyMode: false,
    }),
    true,
  );
});

test("manual skips, seeks to end, playback errors, and ad clips never increase the count", () => {
  // Seek to end on a 180s song
  assert.equal(
    isSeekConsideredEndSkip({ targetSeconds: 178, durationSeconds: 180 }),
    true,
  );
  assert.equal(
    isSeekConsideredEndSkip({ targetSeconds: 160, durationSeconds: 180 }),
    true,
  );
  // Seeking back or early in track is allowed
  assert.equal(
    isSeekConsideredEndSkip({ targetSeconds: 30, durationSeconds: 180 }),
    false,
  );

  assert.equal(
    canCountNaturalTrackCompletion({
      playableKind: "music",
      partyMode: false,
      isPlayingAd: false,
      hasPlaybackError: false,
      seekDisqualified: true,
      alreadyCounted: false,
      sleepMode: "off",
    }),
    false,
  );

  assert.equal(
    canCountNaturalTrackCompletion({
      playableKind: "music",
      partyMode: false,
      isPlayingAd: false,
      hasPlaybackError: true,
      seekDisqualified: false,
      alreadyCounted: false,
      sleepMode: "off",
    }),
    false,
  );

  assert.equal(
    canCountNaturalTrackCompletion({
      playableKind: "music",
      partyMode: false,
      isPlayingAd: true,
      hasPlaybackError: false,
      seekDisqualified: false,
      alreadyCounted: false,
      sleepMode: "off",
    }),
    false,
  );

  assert.equal(
    canCountNaturalTrackCompletion({
      playableKind: "music",
      partyMode: false,
      isPlayingAd: false,
      hasPlaybackError: false,
      seekDisqualified: false,
      alreadyCounted: true,
      sleepMode: "off",
    }),
    false,
  );

  // Only genuine completions advance count; skips/seeks keep count unchanged
  const afterSeek = evaluateTrackCompletionTransition({
    completedTracksSinceAd: 2,
    canCountCompletion: false,
    eligibleForAd: true,
    hasNextAutoTrack: true,
  });
  assert.equal(afterSeek.nextCompletedTracksSinceAd, 2);
  assert.equal(afterSeek.shouldPlayAd, false);
});

test("does not play an ad at the end of queue when no next song starts automatically", () => {
  const endOfQueue = evaluateTrackCompletionTransition({
    completedTracksSinceAd: 2,
    canCountCompletion: true,
    eligibleForAd: true,
    hasNextAutoTrack: false,
  });
  assert.equal(endOfQueue.shouldPlayAd, false);
  assert.equal(endOfQueue.nextCompletedTracksSinceAd, TRACKS_PER_AUDIO_AD);
});

test("crossfade yields on the third completed track at an ad break", () => {
  // Tracks 1 and 2 can crossfade normally
  assert.equal(
    shouldYieldCrossfadeForAdBreak({
      completedTracksSinceAd: 0,
      eligibleForAd: true,
      hasNextAutoTrack: true,
    }),
    false,
  );
  assert.equal(
    shouldYieldCrossfadeForAdBreak({
      completedTracksSinceAd: 1,
      eligibleForAd: true,
      hasNextAutoTrack: true,
    }),
    false,
  );

  // Track 3 must yield crossfade so track finishes cleanly before the ad
  assert.equal(
    shouldYieldCrossfadeForAdBreak({
      completedTracksSinceAd: 2,
      eligibleForAd: true,
      hasNextAutoTrack: true,
    }),
    true,
  );

  // Premium users never yield crossfade for ads
  assert.equal(
    shouldYieldCrossfadeForAdBreak({
      completedTracksSinceAd: 2,
      eligibleForAd: false,
      hasNextAutoTrack: true,
    }),
    false,
  );
});

test("selects one eligible audio creative and handles unavailable or failed ad breaks gracefully", () => {
  const imageOnly = mockCreative({
    media_type: "image",
    media_url: "https://cdn.salemx.com.ng/ads/banner.png",
  });
  const emptyAudio = mockCreative({ media_type: "audio", media_url: "   " });
  const validAudio = mockCreative({
    creative_id: 42,
    duration_seconds: 7,
  });

  assert.equal(selectEligibleAudioAdCreative([imageOnly, emptyAudio]), null);
  assert.equal(
    selectEligibleAudioAdCreative([imageOnly, emptyAudio, validAudio])
      ?.creative_id,
    42,
  );
  assert.equal(selectEligibleAudioAdCreative([]), null);

  // Even if ad delivery fails or returns null on break 1 (after Track 3),
  // counter resets to 0 so Track 4 plays and next break waits until Track 6.
  const breakTransition = evaluateTrackCompletionTransition({
    completedTracksSinceAd: 2,
    canCountCompletion: true,
    eligibleForAd: true,
    hasNextAutoTrack: true,
  });
  assert.equal(breakTransition.shouldPlayAd, true);
  assert.equal(breakTransition.nextCompletedTracksSinceAd, 0);
});

test("computes remaining seconds and Advertisement countdown formatting for 5-10s test clips", () => {
  const initial = computeAdTiming({
    playerPositionSeconds: 0,
    playerDurationSeconds: 0,
    creativeDurationSeconds: 8,
  });
  assert.equal(initial.durationSeconds, 8);
  assert.equal(initial.remainingSeconds, 8);
  assert.equal(formatRemainingAdTime(initial.remainingSeconds), "0:08");

  const mid = computeAdTiming({
    playerPositionSeconds: 2.3,
    playerDurationSeconds: 8,
    creativeDurationSeconds: 8,
  });
  assert.equal(mid.remainingSeconds, 6);
  assert.equal(formatRemainingAdTime(mid.remainingSeconds), "0:06");

  const end = computeAdTiming({
    playerPositionSeconds: 8,
    playerDurationSeconds: 8,
    creativeDurationSeconds: 8,
  });
  assert.equal(end.remainingSeconds, 0);
  assert.equal(formatRemainingAdTime(end.remainingSeconds), "0:00");
});
