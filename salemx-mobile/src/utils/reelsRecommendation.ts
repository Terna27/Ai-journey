import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ReelFeedItem } from "../types/reel";

const REELS_AFFINITY_STORAGE_KEY = "@salemx:reels_category_affinities:v1";
const REELS_RECENT_SEEN_KEY = "@salemx:reels_recent_seen_ids:v1";

export type ReelCategory =
  | "motivational"
  | "music"
  | "comedy"
  | "dance"
  | "fitness"
  | "lifestyle"
  | "faith"
  | "education"
  | "culture"
  | "general";

const CATEGORY_KEYWORDS: Record<ReelCategory, string[]> = {
  motivational: [
    "motivat",
    "inspire",
    "mindset",
    "grind",
    "hustle",
    "discipline",
    "success",
    "focus",
    "vision",
    "overcome",
    "growth",
    "hardwork",
    "wisdom",
    "quote",
    "achieve",
    "nevergiveup",
    "winner",
    "strength",
    "power",
    "ambition",
  ],
  faith: [
    "faith",
    "god",
    "bless",
    "prayer",
    "gospel",
    "jesus",
    "amen",
    "worship",
    "grace",
    "hope",
    "devotion",
    "church",
    "spirit",
    "peace",
  ],
  music: [
    "music",
    "song",
    "sing",
    "beat",
    "afro",
    "audio",
    "sound",
    "guitar",
    "piano",
    "remix",
    "jam",
    "dj",
    "track",
    "rhythm",
    "melody",
    "vibes",
    "vocals",
    "artist",
    "studio",
    "rap",
    "acoustic",
  ],
  comedy: [
    "comedy",
    "funny",
    "laugh",
    "joke",
    "humor",
    "skit",
    "fun",
    "lol",
    "meme",
    "hilarious",
    "prank",
    "comic",
    "smile",
    "crazy",
    "roast",
  ],
  dance: [
    "dance",
    "dancer",
    "choreograph",
    "move",
    "trend",
    "challenge",
    "groove",
    "shaku",
    "step",
    "afrodance",
    "routine",
    "freestyle",
  ],
  fitness: [
    "fitness",
    "gym",
    "workout",
    "fit",
    "health",
    "body",
    "training",
    "muscle",
    "exercise",
    "run",
    "cardio",
    "shred",
    "physique",
  ],
  lifestyle: [
    "vlog",
    "life",
    "travel",
    "food",
    "daily",
    "style",
    "fashion",
    "chill",
    "aesthetic",
    "nature",
    "city",
    "outfit",
    "beauty",
    "relax",
  ],
  education: [
    "tech",
    "learn",
    "fact",
    "history",
    "code",
    "business",
    "money",
    "crypto",
    "invest",
    "tips",
    "hack",
    "guide",
    "science",
    "ai",
  ],
  culture: [
    "culture",
    "heritage",
    "africa",
    "story",
    "tradition",
    "native",
    "community",
    "proud",
    "afrobeats",
    "salem",
  ],
  general: [],
};

export type UserAffinityState = {
  categories: Record<string, number>;
  lastUpdated: number;
};

// In-memory cache for ultra-fast synchronous scoring during feed render
let cachedAffinity: UserAffinityState = {
  categories: {},
  lastUpdated: 0,
};

let cachedRecentSeenIDs: number[] = [];
let hasLoadedFromStorage = false;

export async function initReelsRecommendation(): Promise<void> {
  if (hasLoadedFromStorage) return;
  try {
    const [affinityRaw, seenRaw] = await Promise.all([
      AsyncStorage.getItem(REELS_AFFINITY_STORAGE_KEY),
      AsyncStorage.getItem(REELS_RECENT_SEEN_KEY),
    ]);

    if (affinityRaw) {
      cachedAffinity = JSON.parse(affinityRaw) as UserAffinityState;
    }
    if (seenRaw) {
      cachedRecentSeenIDs = JSON.parse(seenRaw) as number[];
    }
    hasLoadedFromStorage = true;
  } catch {
    // Graceful fallback to default in-memory state
  }
}

/**
 * Detect all matching categories for a reel using its caption, hashtags, and music metadata.
 */
export function detectReelCategories(item: ReelFeedItem): ReelCategory[] {
  const textToScan = [
    item.reel.caption || "",
    item.music?.title || "",
    item.music?.artist_name || "",
  ]
    .join(" ")
    .toLowerCase();

  const matched: ReelCategory[] = [];

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS) as [
    ReelCategory,
    string[],
  ][]) {
    if (category === "general") continue;
    for (const kw of keywords) {
      if (textToScan.includes(kw)) {
        matched.push(category);
        break;
      }
    }
  }

  return matched.length > 0 ? matched : ["general"];
}

/**
 * Record a user engagement event to update category affinity weights.
 */
export async function recordReelInteraction(
  item: ReelFeedItem,
  interaction: "like" | "save" | "share" | "view" | "skip",
): Promise<void> {
  if (item.is_sponsored) return;

  const categories = detectReelCategories(item);
  let weight = 1;

  switch (interaction) {
    case "like":
      weight = 5;
      break;
    case "save":
      weight = 4;
      break;
    case "share":
      weight = 3;
      break;
    case "view":
      weight = 2;
      break;
    case "skip":
      weight = -0.5;
      break;
  }

  for (const cat of categories) {
    const current = cachedAffinity.categories[cat] ?? 0;
    cachedAffinity.categories[cat] = Math.max(0, current + weight);
  }

  cachedAffinity.lastUpdated = Date.now();

  try {
    await AsyncStorage.setItem(
      REELS_AFFINITY_STORAGE_KEY,
      JSON.stringify(cachedAffinity),
    );
  } catch {
    // Non-blocking
  }
}

/**
 * Track that a reel was seen so the exact same video does not always repeat at position 0.
 */
export async function markReelSeen(reelID: number): Promise<void> {
  if (reelID <= 0) return;

  // Keep last 30 seen IDs
  cachedRecentSeenIDs = [
    reelID,
    ...cachedRecentSeenIDs.filter((id) => id !== reelID),
  ].slice(0, 30);

  try {
    await AsyncStorage.setItem(
      REELS_RECENT_SEEN_KEY,
      JSON.stringify(cachedRecentSeenIDs),
    );
  } catch {
    // Non-blocking
  }
}

/**
 * Intelligently re-rank the reels for the FYP:
 * 1. Boosts categories matching user interest (e.g. motivational, music, comedy).
 * 2. Prevents the exact same video from always being #1 by deprioritizing recently seen videos.
 * 3. Introduces a controlled pattern rotation with slight jitter for serendipity and freshness.
 */
export function rankReelsForYou(items: ReelFeedItem[]): ReelFeedItem[] {
  if (items.length <= 1) return items;

  const now = Date.now();
  const seenSet = new Set(cachedRecentSeenIDs);
  const topSeenID = cachedRecentSeenIDs[0];

  const scoredItems = items.map((item, originalIndex) => {
    // Sponsored items preserve their placement rules
    if (item.is_sponsored) {
      return { item, score: 0, originalIndex };
    }

    const categories = detectReelCategories(item);
    let categoryScore = 0;

    for (const cat of categories) {
      categoryScore += cachedAffinity.categories[cat] ?? 0;
    }

    // Engagement bonuses from existing reel metrics
    const engagementBonus =
      Math.log10(Math.max(1, item.reel.like_count + item.reel.view_count)) * 0.5;

    // Freshness / Unseen bonus
    const isRecentlySeen = seenSet.has(item.reel.id);
    const isVeryLastSeen = item.reel.id === topSeenID;

    // Heavy penalty for the exact last-seen reel so it never stubbornly leads the feed
    let recencyPenalty = 0;
    if (isVeryLastSeen) {
      recencyPenalty = -100;
    } else if (isRecentlySeen) {
      recencyPenalty = -15;
    }

    // Gentle pseudo-random jitter based on current hour to introduce freshness across launches
    // without destroying the category pattern
    const timeSeed = Math.sin(now / 3600000 + item.reel.id) * 3;

    const totalScore =
      categoryScore * 2 + engagementBonus + recencyPenalty + timeSeed;

    return {
      item,
      score: totalScore,
      originalIndex,
    };
  });

  // Sort descending by score. If scores are close, preserve relative ordering.
  scoredItems.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.01) {
      return b.score - a.score;
    }
    return a.originalIndex - b.originalIndex;
  });

  return scoredItems.map((entry) => entry.item);
}
