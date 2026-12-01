import test from "node:test";
import assert from "node:assert/strict";

import {
  detectReelCategories,
  rankReelsForYou,
  recordReelInteraction,
  markReelSeen,
} from "../utils/reelsRecommendation.ts";
import type { ReelFeedItem } from "../types/reel";

function createMockReel(
  id: number,
  caption: string,
  musicTitle: string = "",
  musicArtist: string = "",
  likeCount: number = 0,
): ReelFeedItem {
  return {
    is_sponsored: false,
    reel: {
      id,
      creator_user_id: 100 + id,
      video_url: `https://example.com/video_${id}.mp4`,
      caption,
      duration_ms: 15000,
      visibility: "PUBLIC",
      processing_status: "READY",
      moderation_status: "APPROVED",
      music_volume: 1,
      original_audio_volume: 1,
      original_audio_muted: false,
      view_count: 50,
      like_count: likeCount,
      comment_count: 0,
      save_count: 0,
      share_count: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    creator: {
      user_id: 100 + id,
      name: `Creator ${id}`,
      avatar: null,
    },
    music: musicTitle
      ? {
          id: 500 + id,
          title: musicTitle,
          artist_name: musicArtist,
          artwork_url: null,
          audio_url: `https://example.com/audio_${id}.mp3`,
          duration_seconds: 120,
        }
      : undefined,
    viewer: {
      liked: false,
      saved: false,
      followed_creator: false,
    },
  };
}

test("detectReelCategories accurately detects motivational, music, and comedy keywords", () => {
  const motivationalItem = createMockReel(1, "Daily mindset and grind! Never give up on your dreams #discipline");
  const categories = detectReelCategories(motivationalItem);
  assert.ok(categories.includes("motivational"), "Expected motivational category");

  const musicItem = createMockReel(2, "New acoustic guitar jam in the studio", "Acoustic Melody", "John Doe");
  const musicCategories = detectReelCategories(musicItem);
  assert.ok(musicCategories.includes("music"), "Expected music category");

  const comedyItem = createMockReel(3, "Hilarious comedy skit you will laugh so hard lol");
  const comedyCategories = detectReelCategories(comedyItem);
  assert.ok(comedyCategories.includes("comedy"), "Expected comedy category");
});

test("rankReelsForYou boosts motivational reels after the user likes motivational content", async () => {
  const motivationalItem = createMockReel(10, "Focus, hustle and ambition for success #motivat");
  const comedyItem = createMockReel(20, "Funny joke skit lol");
  const danceItem = createMockReel(30, "Trending dance moves routine");

  // Record user liking motivational reels
  await recordReelInteraction(motivationalItem, "like");
  await recordReelInteraction(motivationalItem, "save");

  const ranked = rankReelsForYou([comedyItem, danceItem, motivationalItem]);

  // The motivational reel should rise to the top rank
  assert.equal(ranked[0].reel.id, 10, "Motivational reel should be ranked first");
});

test("rankReelsForYou deprioritizes the exact last-seen reel to prevent the same video from always appearing first", async () => {
  const itemA = createMockReel(101, "Reel Alpha");
  const itemB = createMockReel(102, "Reel Beta");
  const itemC = createMockReel(103, "Reel Gamma");

  // Mark itemA as recently seen
  await markReelSeen(101);

  const feed = [itemA, itemB, itemC];
  const ranked = rankReelsForYou(feed);

  // itemA was just seen, so it should not be at index 0
  assert.notEqual(ranked[0].reel.id, 101, "Recently seen reel should not always lead the feed");
});
