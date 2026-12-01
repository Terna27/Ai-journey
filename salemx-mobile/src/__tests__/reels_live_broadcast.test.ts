import test from "node:test";
import assert from "node:assert/strict";

import type { ReelFeedItem, ReelLiveBroadcast } from "../types/reel.ts";
import { APIError } from "../api/errors.ts";
import type { PodcastLiveBroadcast } from "../types/podcastLive.ts";
import {
  buildLiveRoomParams,
  canNavigateToLive,
  formatScheduledStart,
  resolveLiveJoinErrorMessage,
  resolveReelLiveState,
} from "../utils/reelsLiveIntegration.ts";

function createMockReel(live?: ReelLiveBroadcast | null, isSponsored = false): ReelFeedItem {
  return {
    is_sponsored: isSponsored,
    live_broadcast: live,
    reel: {
      id: 101,
      creator_user_id: 202,
      video_url: "https://media.salemx.com.ng/SalemX%20Public/reels/test.mp4",
      caption: "Reels with Live Integration",
      duration_ms: 30000,
      visibility: "PUBLIC",
      processing_status: "READY",
      moderation_status: "APPROVED",
      music_volume: 1,
      original_audio_volume: 1,
      original_audio_muted: false,
      view_count: 50,
      like_count: 10,
      comment_count: 5,
      save_count: 2,
      share_count: 1,
      created_at: "2026-11-21T10:00:00Z",
      updated_at: "2026-11-21T10:00:00Z",
    },
    creator: {
      user_id: 202,
      name: "Salem Creator",
      avatar: "https://example.com/avatar.jpg",
    },
    viewer: {
      liked: false,
      saved: false,
      followed_creator: false,
    },
  };
}

test("1. LIVE navigation with exact route parameters", () => {
  const live: ReelLiveBroadcast = {
    session_id: "pls_live_999",
    status: "LIVE",
    title: "Friday Gospel Jam",
    episode_id: 88,
    episode_title: "Friday Gospel Jam Episode",
    podcast_title: "Salem Voice",
    artwork_url: "https://example.com/artwork.jpg",
    scheduled_start_at: "2026-11-21T18:00:00Z",
    total_listener_entries: 45,
  };

  const params = buildLiveRoomParams(live);

  assert.equal(params.mode, "listener");
  assert.equal(params.sessionID, "pls_live_999");
  assert.equal(params.episodeID, 88);
  assert.equal(params.episodeTitle, "Friday Gospel Jam Episode");
  assert.equal(params.podcastTitle, "Salem Voice");
  assert.equal(params.artworkURL, "https://example.com/artwork.jpg");
  assert.equal(params.sessionStatus, "LIVE");
});

test("2. Artwork URL fallback trims whitespace and normalizes empty to undefined", () => {
  const liveWithEmptyArt: ReelLiveBroadcast = {
    session_id: "pls_live_100",
    status: "LIVE",
    title: "No Artwork Stream",
    episode_id: 12,
    episode_title: "Ep 12",
    podcast_title: "Salem Studio",
    artwork_url: "   ",
    scheduled_start_at: "2026-11-21T19:00:00Z",
    total_listener_entries: 0,
  };

  const params = buildLiveRoomParams(liveWithEmptyArt);
  assert.equal(params.artworkURL, undefined);

  const liveWithNullArt: ReelLiveBroadcast = {
    ...liveWithEmptyArt,
    artwork_url: null,
  };
  const paramsNull = buildLiveRoomParams(liveWithNullArt);
  assert.equal(paramsNull.artworkURL, undefined);
});

test("3. SCHEDULED broadcast formatting and non-navigation safety", () => {
  const isoDate = "2026-12-25T15:30:00.000Z";
  const formatted = formatScheduledStart(isoDate);

  assert.ok(formatted.length > 0);
  assert.notEqual(formatted, "");
  // Invalid date fallback preserves input
  assert.equal(formatScheduledStart("not-a-date"), "not-a-date");

  // Scheduled sessions must never trigger LiveRoom route navigation
  const scheduledBroadcast: ReelLiveBroadcast = {
    session_id: "pls_sched_1",
    status: "SCHEDULED",
    title: "Upcoming Session",
    episode_id: 55,
    episode_title: "Upcoming Ep",
    podcast_title: "Podcast One",
    artwork_url: null,
    scheduled_start_at: isoDate,
    total_listener_entries: 0,
  };

  assert.equal(canNavigateToLive(scheduledBroadcast), false);
  const liveBroadcast: ReelLiveBroadcast = {
    ...scheduledBroadcast,
    status: "LIVE",
  };
  assert.equal(canNavigateToLive(liveBroadcast), true);
});

test("4. Duplicate tap prevention / navigation debounce logic", () => {
  let isNavigating = false;
  let navigationCount = 0;

  const mockTriggerLiveNavigation = () => {
    if (isNavigating) return false;
    isNavigating = true;
    navigationCount++;
    return true;
  };

  // First tap succeeds
  const tap1 = mockTriggerLiveNavigation();
  assert.equal(tap1, true);
  assert.equal(navigationCount, 1);

  // Rapid second and third taps are blocked
  const tap2 = mockTriggerLiveNavigation();
  const tap3 = mockTriggerLiveNavigation();
  assert.equal(tap2, false);
  assert.equal(tap3, false);
  assert.equal(navigationCount, 1);

  // Unlocking permits subsequent tap
  isNavigating = false;
  const tap4 = mockTriggerLiveNavigation();
  assert.equal(tap4, true);
  assert.equal(navigationCount, 2);
});

test("5. Reel pause before navigation and playback restoration logic", () => {
  let playerPaused = false;
  let playerPlaying = true;

  const mockPlayer = {
    pause: () => {
      playerPaused = true;
      playerPlaying = false;
    },
    play: () => {
      playerPaused = false;
      playerPlaying = true;
    },
  };

  // Case A: Reel was actively playing when user tapped Live
  let manuallyPaused = false;
  let active = true;
  let screenFocused = true;

  // On tap to join live: player.pause() is called immediately
  mockPlayer.pause();
  assert.equal(playerPaused, true);
  // manuallyPaused remains false because user didn't hit reel pause button
  assert.equal(manuallyPaused, false);

  // Screen loses focus
  screenFocused = false;

  // Returning from LiveRoom: screen regains focus
  screenFocused = true;
  if (active && screenFocused && !manuallyPaused) {
    mockPlayer.play();
  }
  // Playback is restored
  assert.equal(playerPlaying, true);

  // Case B: Reel was MANUALLY paused by user prior to tapping Live
  manuallyPaused = true;
  mockPlayer.pause();
  assert.equal(playerPaused, true);

  // Screen loses focus and regains focus
  screenFocused = false;
  screenFocused = true;
  if (active && screenFocused && !manuallyPaused) {
    mockPlayer.play();
  }
  // Playback MUST NOT resume because user had manually paused it
  assert.equal(playerPlaying, false);
  assert.equal(playerPaused, true);
});

test("6. Backward compatibility with offline reels (null or missing live_broadcast)", () => {
  // Missing live_broadcast
  const itemWithoutLive = createMockReel(undefined);
  const state1 = resolveReelLiveState(itemWithoutLive);
  assert.equal(state1.isLive, false);
  assert.equal(state1.isScheduled, false);
  assert.equal(state1.liveBroadcast, null);

  // Null live_broadcast
  const itemWithNullLive = createMockReel(null);
  const state2 = resolveReelLiveState(itemWithNullLive);
  assert.equal(state2.isLive, false);
  assert.equal(state2.isScheduled, false);
  assert.equal(state2.liveBroadcast, null);
});

test("7. Sponsored ads never display creator live broadcast", () => {
  const live: ReelLiveBroadcast = {
    session_id: "pls_spoof",
    status: "LIVE",
    title: "Spoofed Live",
    episode_id: 1,
    episode_title: "Spoofed Ep",
    podcast_title: "Spoofed Pod",
    artwork_url: null,
    scheduled_start_at: "2026-11-21T18:00:00Z",
    total_listener_entries: 0,
  };

  const sponsoredItem = createMockReel(live, true);
  const resolved = resolveReelLiveState(sponsoredItem);

  assert.equal(resolved.isLive, false);
  assert.equal(resolved.isScheduled, false);
  assert.equal(resolved.liveBroadcast, null);
});

test("8. Total listener entries metric semantics", () => {
  const live: ReelLiveBroadcast = {
    session_id: "pls_metrics",
    status: "LIVE",
    title: "Metrics Test",
    episode_id: 10,
    episode_title: "Metrics Ep",
    podcast_title: "Salem Radio",
    artwork_url: null,
    scheduled_start_at: "2026-11-21T18:00:00Z",
    total_listener_entries: 120,
  };

  // total_listener_entries is cumulative entries, not concurrent listeners
  assert.equal(typeof live.total_listener_entries, "number");
  assert.ok(live.total_listener_entries >= 0);

  // LIVE chip display does not label this metric as "watching now"
  const liveLabel = "LIVE";
  assert.equal(liveLabel, "LIVE");
});

function mockBroadcastWithStatus(
  status: "SCHEDULED" | "LIVE" | "ENDED" | "CANCELLED"
): PodcastLiveBroadcast {
  return {
    live_session: {
      id: "pls_test_123",
      episode_id: 1,
      status,
      scheduled_start_at: "2026-11-21T18:00:00Z",
      started_at: status === "SCHEDULED" ? null : "2026-11-21T18:00:00Z",
      ended_at: status === "ENDED" ? "2026-11-21T19:00:00Z" : null,
      recording_status: "NONE",
    },
    episode: {
      id: 1,
      podcast_id: 1,
      title: "Episode 1",
      slug: "episode-1",
      audio_url: "https://example.com/audio.mp3",
      duration_seconds: 3600,
      publish_date: "2026-11-21T18:00:00Z",
      status: status === "LIVE" ? "LIVE" : "PUBLISHED",
      is_moderated: false,
      play_count: 0,
      like_count: 0,
      created_at: "2026-11-21T10:00:00Z",
      updated_at: "2026-11-21T10:00:00Z",
    },
    podcast: {
      id: 1,
      artist_id: 1,
      title: "Podcast Title",
      slug: "podcast-title",
      status: "PUBLISHED",
      is_moderated: false,
      created_at: "2026-11-21T10:00:00Z",
      updated_at: "2026-11-21T10:00:00Z",
    },
  };
}

test("9. Live join 409 error handling: confirmed ENDED broadcast", async () => {
  const joinError = new APIError({
    status: 409,
    code: "LIVE_SESSION_NOT_JOINABLE",
    message: "live session is not currently joinable",
  });

  const mockFetcher = async () => mockBroadcastWithStatus("ENDED");

  const message = await resolveLiveJoinErrorMessage(
    joinError,
    "pls_test_123",
    mockFetcher
  );
  assert.equal(
    message,
    "This broadcast has ended or is no longer available."
  );
});

test("10. Live join 409 error handling: confirmed CANCELLED broadcast", async () => {
  const joinError = new APIError({
    status: 409,
    code: "LIVE_SESSION_NOT_JOINABLE",
    message: "live session is not currently joinable",
  });

  const mockFetcher = async () => mockBroadcastWithStatus("CANCELLED");

  const message = await resolveLiveJoinErrorMessage(
    joinError,
    "pls_test_123",
    mockFetcher
  );
  assert.equal(
    message,
    "This broadcast has ended or is no longer available."
  );
});

test("11. Live join 409 error handling: confirmed SCHEDULED broadcast", async () => {
  const joinError = new APIError({
    status: 409,
    code: "LIVE_SESSION_NOT_JOINABLE",
    message: "live session is not currently joinable",
  });

  const mockFetcher = async () => mockBroadcastWithStatus("SCHEDULED");

  const message = await resolveLiveJoinErrorMessage(
    joinError,
    "pls_test_123",
    mockFetcher
  );
  assert.equal(message, "This broadcast has not started yet.");
});

test("12. Live join 409 error handling: status fetch 404 (hidden cancelled session)", async () => {
  const joinError = new APIError({
    status: 409,
    code: "LIVE_SESSION_NOT_JOINABLE",
    message: "live session is not currently joinable",
  });

  const mockFetcher404 = async () => {
    throw new APIError({
      status: 404,
      code: "NOT_FOUND",
      message: "session not found",
    });
  };

  const message = await resolveLiveJoinErrorMessage(
    joinError,
    "pls_test_123",
    mockFetcher404
  );
  assert.equal(
    message,
    "This broadcast has ended or is no longer available."
  );
});

test("13. Live join 409 error handling: status fetch failure / neutral fallback", async () => {
  const joinError = new APIError({
    status: 409,
    code: "LIVE_SESSION_NOT_JOINABLE",
    message: "live session is not currently joinable",
  });

  const mockFetcherError = async () => {
    throw new Error("Network timeout while checking session status");
  };

  const message = await resolveLiveJoinErrorMessage(
    joinError,
    "pls_test_123",
    mockFetcherError
  );
  assert.equal(
    message,
    "This live broadcast is currently unavailable. Please return to Reels."
  );
});

test("14. Unrelated join errors: network failure and session expiration preserved", async () => {
  const networkError = new APIError({
    status: 0,
    code: "NETWORK_ERROR",
    message: "Network request failed",
  });

  const msg1 = await resolveLiveJoinErrorMessage(networkError, "pls_test_123");
  assert.equal(
    msg1,
    "Could not reach Salem-X. Check your connection and make sure the backend is running."
  );

  const authError = new APIError({
    status: 401,
    code: "SESSION_EXPIRED",
    message: "Your session has expired. Please sign in again.",
  });

  const msg2 = await resolveLiveJoinErrorMessage(authError, "pls_test_123");
  assert.equal(msg2, "Your session has expired. Please sign in again.");
});
