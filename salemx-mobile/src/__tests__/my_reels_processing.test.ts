import test from "node:test";
import assert from "node:assert/strict";

import type { ReelFeedItem, ReelModerationStatus, ReelProcessingStatus } from "../types/reel";

function processingLabel(status: ReelProcessingStatus) {
  switch (status) {
    case "PENDING":
      return "Preparing";
    case "PROCESSING":
      return "Processing";
    case "FAILED":
      return "Failed";
    case "READY":
      return null;
  }
}

function moderationLabel(status: ReelModerationStatus) {
  switch (status) {
    case "PENDING":
      return "Review";
    case "APPROVED":
      return "Published";
    case "REJECTED":
      return "Rejected";
    case "BLOCKED":
      return "Blocked";
  }
}

function statusLabel(item: ReelFeedItem) {
  return (
    processingLabel(item.reel.processing_status) ??
    moderationLabel(item.reel.moderation_status)
  );
}

function shouldPollMyReels(items: ReelFeedItem[]): boolean {
  return items.some(
    (entry) =>
      entry.reel.processing_status === "PENDING" ||
      entry.reel.processing_status === "PROCESSING"
  );
}

function canOpenReel(item: ReelFeedItem): { canOpen: boolean; reason?: string } {
  if (
    item.reel.processing_status === "PENDING" ||
    item.reel.processing_status === "PROCESSING"
  ) {
    return {
      canOpen: false,
      reason: "This Reel is still rendering background audio. It will be ready to play shortly.",
    };
  }

  if (item.reel.processing_status === "FAILED") {
    return {
      canOpen: false,
      reason: "Audio processing failed for this Reel. Please delete or re-upload it.",
    };
  }

  return { canOpen: true };
}

function createItem(
  processing: ReelProcessingStatus,
  moderation: ReelModerationStatus
): ReelFeedItem {
  return {
    is_sponsored: false,
    reel: {
      id: 1,
      creator_user_id: 10,
      video_url: "https://media.salemx.com.ng/SalemX%20Public/reels/video.mp4",
      caption: "Test Reel",
      duration_ms: 15000,
      visibility: "PUBLIC",
      processing_status: processing,
      moderation_status: moderation,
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
      name: "Creator",
      avatar: null,
    },
    music: null,
    metrics: {
      likes: 0,
      comments: 0,
      shares: 0,
      views: 0,
    },
    interaction: {
      liked: false,
      saved: false,
    },
  };
}

test("Processing status takes precedence over moderation while rendering", () => {
  const pendingApproved = createItem("PENDING", "APPROVED");
  assert.equal(statusLabel(pendingApproved), "Preparing");

  const processingApproved = createItem("PROCESSING", "APPROVED");
  assert.equal(statusLabel(processingApproved), "Processing");

  const failedApproved = createItem("FAILED", "APPROVED");
  assert.equal(statusLabel(failedApproved), "Failed");
});

test("Ready processing status reveals moderation status accurately", () => {
  const readyApproved = createItem("READY", "APPROVED");
  assert.equal(statusLabel(readyApproved), "Published");

  const readyPending = createItem("READY", "PENDING");
  assert.equal(statusLabel(readyPending), "Review");

  const readyRejected = createItem("READY", "REJECTED");
  assert.equal(statusLabel(readyRejected), "Rejected");

  const readyBlocked = createItem("READY", "BLOCKED");
  assert.equal(statusLabel(readyBlocked), "Blocked");
});

test("shouldPollMyReels detects when polling is required", () => {
  const allReady = [createItem("READY", "APPROVED"), createItem("READY", "APPROVED")];
  assert.equal(shouldPollMyReels(allReady), false);

  const onePending = [createItem("READY", "APPROVED"), createItem("PENDING", "APPROVED")];
  assert.equal(shouldPollMyReels(onePending), true);

  const oneProcessing = [createItem("READY", "APPROVED"), createItem("PROCESSING", "APPROVED")];
  assert.equal(shouldPollMyReels(oneProcessing), true);

  const failedOnly = [createItem("FAILED", "APPROVED")];
  assert.equal(shouldPollMyReels(failedOnly), false);
});

test("canOpenReel prevents premature playback of unfinished reels", () => {
  const pending = createItem("PENDING", "APPROVED");
  const processing = createItem("PROCESSING", "APPROVED");
  const failed = createItem("FAILED", "APPROVED");
  const ready = createItem("READY", "APPROVED");

  assert.equal(canOpenReel(pending).canOpen, false);
  assert.equal(canOpenReel(processing).canOpen, false);
  assert.equal(canOpenReel(failed).canOpen, false);
  assert.equal(canOpenReel(ready).canOpen, true);
});
