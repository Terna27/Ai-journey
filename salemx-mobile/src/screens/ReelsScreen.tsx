import {
  useFocusEffect,
  useIsFocused,
  useNavigation,
} from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  PanResponder,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewToken,
  type NativeSyntheticEvent,
  type NativeScrollEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  getReels,
  likeReel,
  recordReelShare,
  saveReel,
  unlikeReel,
  unsaveReel,
} from "../api/reels";
import { ReelCelebrationOverlay } from "../components/reels/ReelCelebrationOverlay";
import { getMusicByID } from "../api/music";
import type { ReelFeedMode } from "../api/reels";
import { ReelCard } from "../components/reels/ReelCard";
import { ReelCommentsSheet } from "../components/reels/ReelCommentsSheet";
import { useAuth } from "../context/AuthContext";
import { usePlayback } from "../context/PlaybackContext";
import { usePlayTrackQueue } from "../hooks/usePlayTrackQueue";
import type { RootStackParamList } from "../navigation/types";
import type { ReelFeedItem } from "../types/reel";
import { fetchAdDelivery } from "../api/ads";
import type { AdDeliveryItem } from "../types/ads";
import { colors } from "../theme";
import { useScreenTopSpacing } from "../components/layout/Screen";
import { resolveAvailableViewportHeight } from "../components/layout/screenSpacing";
import {
  coordinateAdTriggers,
  pruneConsumedAdFromFeed,
  buildAdFeedItem,
} from "../utils/reelsAdCoordinator";
import {
  initReelsRecommendation,
  rankReelsForYou,
  recordReelInteraction,
  markReelSeen,
} from "../utils/reelsRecommendation";

function interleaveAdsIntoFeed(
  organicItems: ReelFeedItem[],
  ads: AdDeliveryItem[],
  alreadySeenCampaignIDs: ReadonlySet<number>,
  initialOrganicCount: number = 0,
): {
  items: ReelFeedItem[];
  newlyInsertedCampaignIDs: number[];
} {
  if (!ads || ads.length === 0) {
    return { items: organicItems, newlyInsertedCampaignIDs: [] };
  }

  const result: ReelFeedItem[] = [];
  const newlyInsertedCampaignIDs: number[] = [];
  const batchSeenIDs = new Set<number>(alreadySeenCampaignIDs);

  let adIndex = 0;
  let organicCount = initialOrganicCount;

  for (let i = 0; i < organicItems.length; i++) {
    const item = organicItems[i];
    result.push(item);
    if (!item.is_sponsored) {
      organicCount++;
    }

    // At most one sponsored item per five organic reels
    if (organicCount >= 5 && adIndex < ads.length) {
      const ad = ads[adIndex];
      if (ad && !batchSeenIDs.has(ad.campaign_id)) {
        batchSeenIDs.add(ad.campaign_id);
        newlyInsertedCampaignIDs.push(ad.campaign_id);
        const adFeedItem: ReelFeedItem = {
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
        result.push(adFeedItem);
        organicCount = 0;
        adIndex++;
      }
    }
  }

  return { items: result, newlyInsertedCampaignIDs };
}

export function ReelsScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const topContentOffset = useScreenTopSpacing();
  const { height: windowHeight } = useWindowDimensions();
  const [viewportHeight, setViewportHeight] = useState(0);
  const height = resolveAvailableViewportHeight({
    measuredHeight: viewportHeight,
    windowHeight,
    topOffset: topContentOffset,
    bottomOffset: insets.bottom,
  });
  const {
    status: authStatus,
    user: currentUser,
    artist: currentArtist,
  } = useAuth();

  const {
    isPlaying: musicIsPlaying,
    pause: pauseMusic,
    resume: resumeMusic,
  } = usePlayback();

  const musicPlayingRef = useRef(musicIsPlaying);
  const playTrackQueue = usePlayTrackQueue();

  /*
   * Prevent rapid repeated taps from sending concurrent mutations
   * for the same Reel/action while still allowing different Reels
   * to be updated independently.
   */
  const pendingEngagementRef = useRef(new Set<string>());

  /*
   * Reels -> Music navigation gesture.
   *
   * Only capture a clearly horizontal swipe to the right.
   * Normal vertical Reel paging remains owned by FlatList.
   */
  const reelsToMusicSwipeResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: () => false,

      onMoveShouldSetPanResponderCapture: (_, gesture) => {
        const horizontal = Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.35;

        return horizontal && gesture.dx > 90;
      },

      onPanResponderRelease: (_, gesture) => {
        const horizontal = Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.35;

        if (
          horizontal &&
          gesture.dx > 90 &&
          (gesture.vx > 0.25 || gesture.dx > 130)
        ) {
          navigation.goBack();
        }
      },

      onPanResponderTerminate: () => {
        // Another gesture became active. Keep the Reel screen unchanged.
      },
    }),
  ).current;

  const [feedMode, setFeedMode] = useState<ReelFeedMode>("for_you");

  const [items, setItems] = useState<ReelFeedItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  const flatListRef = useRef<FlatList<ReelFeedItem>>(null);
  const [isSwipeLocked, setIsSwipeLocked] = useState(false);
  const adSessionProgressRef = useRef<Map<number, number>>(new Map());
  const unlockedCampaignsRef = useRef<Set<number>>(new Set());
  const pendingSkipAfterLoadRef = useRef(false);
  const [repeatedPlayAd, setRepeatedPlayAd] = useState<ReelFeedItem | null>(null);
  const [organicRestartTrigger, setOrganicRestartTrigger] = useState(0);
  const pendingPruneAdIndexRef = useRef<number | null>(null);
  const itemsRef = useRef(items);
  const activeIndexRef = useRef(activeIndex);
  const dragStartYRef = useRef(0);
  const dragStartTimeRef = useRef(0);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [commentsReelID, setCommentsReelID] = useState<number | null>(null);
  const seenAdCampaignIDs = useRef<Set<number>>(new Set());

  useEffect(() => {
    musicPlayingRef.current = musicIsPlaying;
  }, [musicIsPlaying]);

  /*
   * Reels own the foreground audio session while this screen is focused.
   * If music was playing before entering Reels, resume it when the user
   * leaves. If it was already paused, keep it paused.
   */
  useFocusEffect(
    useCallback(() => {
      const shouldResumeMusic = musicPlayingRef.current;

      if (shouldResumeMusic) {
        pauseMusic();
      }

      return () => {
        if (shouldResumeMusic) {
          resumeMusic();
        }
      };
    }, [pauseMusic, resumeMusic]),
  );

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      await initReelsRecommendation();

      const [response, ads] = await Promise.all([
        getReels({
          limit: 10,
          feed: feedMode,
        }),
        fetchAdDelivery("reels_feed_video", 2, []),
      ]);

      const organicItems =
        feedMode === "for_you"
          ? rankReelsForYou(response.items)
          : response.items;

      const { items: interleaved, newlyInsertedCampaignIDs } = interleaveAdsIntoFeed(
        organicItems,
        ads,
        new Set(),
        0,
      );

      seenAdCampaignIDs.current = new Set(newlyInsertedCampaignIDs);
      unlockedCampaignsRef.current.clear();
      adSessionProgressRef.current.clear();
      setIsSwipeLocked(false);
      setRepeatedPlayAd(null);
      pendingPruneAdIndexRef.current = null;
      setItems(interleaved);
      setNextCursor(response.next_cursor ?? null);
      setHasMore(response.has_more);
      setActiveIndex(0);
    } catch {
      setError(
        "Reels could not be loaded. Check your connection and try again.",
      );
    } finally {
      setLoading(false);
    }
  }, [feedMode]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore || !nextCursor) {
      return;
    }

    setLoadingMore(true);

    try {
      const [response, ads] = await Promise.all([
        getReels({
          limit: 10,
          cursor: nextCursor,
          feed: feedMode,
        }),
        fetchAdDelivery("reels_feed_video", 1, Array.from(seenAdCampaignIDs.current)),
      ]);

      setItems((current) => {
        const existingIDs = new Set(current.map((item) => item.reel.id));
        const newOrganic = response.items.filter((item) => !existingIDs.has(item.reel.id));
        if (newOrganic.length === 0) {
          return current;
        }

        const rankedOrganic =
          feedMode === "for_you"
            ? rankReelsForYou(newOrganic)
            : newOrganic;

        // Count trailing organic reels since last sponsored item to maintain 1:5 ratio across pages
        let trailingOrganicCount = 0;
        for (let i = current.length - 1; i >= 0; i--) {
          if (current[i].is_sponsored) {
            break;
          }
          trailingOrganicCount++;
        }

        const { items: interleaved, newlyInsertedCampaignIDs } = interleaveAdsIntoFeed(
          rankedOrganic,
          ads,
          seenAdCampaignIDs.current,
          trailingOrganicCount,
        );

        for (const id of newlyInsertedCampaignIDs) {
          seenAdCampaignIDs.current.add(id);
        }

        return [
          ...current,
          ...interleaved,
        ];
      });

      setNextCursor(response.next_cursor ?? null);
      setHasMore(response.has_more);
    } finally {
      setLoadingMore(false);
    }
  }, [feedMode, hasMore, loading, loadingMore, nextCursor]);

  const switchFeed = useCallback(
    (nextFeed: ReelFeedMode) => {
      if (nextFeed === feedMode) {
        return;
      }

      if (nextFeed === "following" && authStatus !== "authenticated") {
        navigation.navigate("LoginGate", {
          message: "Sign in to view Reels from creators you follow.",
        });
        return;
      }

      seenAdCampaignIDs.current.clear();
      unlockedCampaignsRef.current.clear();
      adSessionProgressRef.current.clear();
      setIsSwipeLocked(false);
      setRepeatedPlayAd(null);
      pendingPruneAdIndexRef.current = null;
      setCommentsReelID(null);
      setItems([]);
      setActiveIndex(0);
      setNextCursor(null);
      setHasMore(false);
      setError("");
      setFeedMode(nextFeed);
    },
    [authStatus, feedMode, navigation],
  );

  const replaceReelEngagement = useCallback(
    (
      reelID: number,
      values: {
        liked: boolean;
        saved: boolean;
        likeCount: number;
        saveCount: number;
      },
    ) => {
      setItems((current) =>
        current.map((candidate) => {
          if (candidate.reel.id !== reelID) {
            return candidate;
          }

          return {
            ...candidate,
            reel: {
              ...candidate.reel,
              like_count: values.likeCount,
              save_count: values.saveCount,
            },
            viewer: {
              ...candidate.viewer,
              liked: values.liked,
              saved: values.saved,
            },
          };
        }),
      );
    },
    [],
  );

  const handleMusicPress = useCallback(
    async (item: ReelFeedItem) => {
      const musicID = item.music?.id;

      if (!musicID) {
        return;
      }

      if (authStatus !== "authenticated") {
        navigation.navigate("LoginGate", {
          message: "Sign in to play the full song.",
        });

        return;
      }

      try {
        /*
         * Reel music metadata is intentionally lightweight.
         * Fetch the authoritative full MusicTrack before playback.
         */
        const track = await getMusicByID(musicID);

        if (!track.audio_url?.trim()) {
          return;
        }

        playTrackQueue({
          track,
          queue: [track],
          source: {
            type: "home",
            id: `reel-${item.reel.id}`,
            title: "Reels",
          },
        });
      } catch {
        /*
         * A failed track lookup must not crash or interrupt
         * the Reel feed.
         */
      }
    },
    [authStatus, navigation, playTrackQueue],
  );

  const handleLikePress = useCallback(
    async (item: ReelFeedItem) => {
      if (authStatus !== "authenticated") {
        navigation.navigate("LoginGate", {
          message: "Sign in to like Reels.",
        });
        return;
      }

      const reelID = item.reel.id;
      const requestKey = `like:${reelID}`;

      if (pendingEngagementRef.current.has(requestKey)) {
        return;
      }

      pendingEngagementRef.current.add(requestKey);

      const previous = {
        liked: item.viewer.liked,
        saved: item.viewer.saved,
        likeCount: item.reel.like_count,
        saveCount: item.reel.save_count,
      };

      const optimisticLiked = !item.viewer.liked;

      if (optimisticLiked) {
        void recordReelInteraction(item, "like");
      }

      replaceReelEngagement(reelID, {
        ...previous,
        liked: optimisticLiked,
        likeCount: Math.max(0, previous.likeCount + (optimisticLiked ? 1 : -1)),
      });

      try {
        const state = optimisticLiked
          ? await likeReel(reelID)
          : await unlikeReel(reelID);

        replaceReelEngagement(reelID, {
          liked: state.liked,
          saved: state.saved,
          likeCount: state.like_count,
          saveCount: state.save_count,
        });
      } catch {
        replaceReelEngagement(reelID, previous);
      } finally {
        pendingEngagementRef.current.delete(requestKey);
      }
    },
    [authStatus, navigation, replaceReelEngagement],
  );

  const handleSavePress = useCallback(
    async (item: ReelFeedItem) => {
      if (authStatus !== "authenticated") {
        navigation.navigate("LoginGate", {
          message: "Sign in to save Reels.",
        });
        return;
      }

      const reelID = item.reel.id;
      const requestKey = `save:${reelID}`;

      if (pendingEngagementRef.current.has(requestKey)) {
        return;
      }

      pendingEngagementRef.current.add(requestKey);

      const previous = {
        liked: item.viewer.liked,
        saved: item.viewer.saved,
        likeCount: item.reel.like_count,
        saveCount: item.reel.save_count,
      };

      const optimisticSaved = !item.viewer.saved;

      if (optimisticSaved) {
        void recordReelInteraction(item, "save");
      }

      replaceReelEngagement(reelID, {
        ...previous,
        saved: optimisticSaved,
        saveCount: Math.max(0, previous.saveCount + (optimisticSaved ? 1 : -1)),
      });

      try {
        const state = optimisticSaved
          ? await saveReel(reelID)
          : await unsaveReel(reelID);

        replaceReelEngagement(reelID, {
          liked: state.liked,
          saved: state.saved,
          likeCount: state.like_count,
          saveCount: state.save_count,
        });
      } catch {
        replaceReelEngagement(reelID, previous);
      } finally {
        pendingEngagementRef.current.delete(requestKey);
      }
    },
    [authStatus, navigation, replaceReelEngagement],
  );

  const updateReelCommentCount = useCallback(
    (reelID: number, delta: number) => {
      setItems((current) =>
        current.map((candidate) => {
          if (candidate.reel.id !== reelID) {
            return candidate;
          }

          return {
            ...candidate,
            reel: {
              ...candidate.reel,
              comment_count: Math.max(0, candidate.reel.comment_count + delta),
            },
          };
        }),
      );
    },
    [],
  );

  const updateReelShareCount = useCallback(
    (reelID: number, shareCount: number) => {
      setItems((current) =>
        current.map((candidate) => {
          if (candidate.reel.id !== reelID) {
            return candidate;
          }

          return {
            ...candidate,
            reel: {
              ...candidate.reel,
              share_count: shareCount,
            },
          };
        }),
      );
    },
    [],
  );

  const handleCommentPress = useCallback(
    (item: ReelFeedItem) => {
      if (authStatus !== "authenticated") {
        navigation.navigate("LoginGate", {
          message: "Sign in to join the conversation.",
        });

        return;
      }

      setCommentsReelID(item.reel.id);
    },
    [authStatus, navigation],
  );

  const handleSharePress = useCallback(
    async (item: ReelFeedItem) => {
      try {
        const result = await Share.share({
          message: item.reel.caption?.trim()
            ? `${item.reel.caption.trim()}\n${item.reel.video_url}`
            : item.reel.video_url,
          url: item.reel.video_url,
          title: "Share Salem-X Reel",
        });

        if (result.action !== Share.sharedAction) {
          return;
        }

        void recordReelInteraction(item, "share");

        if (authStatus !== "authenticated") {
          return;
        }

        const response = await recordReelShare(item.reel.id, "native");

        updateReelShareCount(item.reel.id, response.share_count);
      } catch {
        /*
         * Closing or failing the native share sheet should not
         * interrupt Reel playback or surface a blocking error.
         */
      }
    },
    [authStatus, updateReelShareCount],
  );

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 80,
    minimumViewTime: 120,
  }).current;

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<ViewToken<ReelFeedItem>> }) => {
      const visible = viewableItems.find(
        (entry) => entry.isViewable && typeof entry.index === "number",
      );

      if (typeof visible?.index === "number") {
        const nextIndex = visible.index;
        setActiveIndex(nextIndex);
        const nextItem = itemsRef.current[nextIndex];
        if (nextItem?.is_sponsored && nextItem.ad) {
          const campaignID = nextItem.ad.campaign_id;
          const isUnlocked =
            unlockedCampaignsRef.current.has(campaignID) ||
            (adSessionProgressRef.current.get(campaignID) ?? 0) >= 5;
          setIsSwipeLocked(!isUnlocked);
        } else {
          setIsSwipeLocked(false);
          if (nextItem) {
            void recordReelInteraction(nextItem, "view");
            void markReelSeen(nextItem.reel.id);
          }
        }
      }
    },
  ).current;

  useEffect(() => {
    const currentItem = items[activeIndex];
    if (!currentItem?.is_sponsored || !currentItem.ad) {
      setIsSwipeLocked(false);
      return;
    }

    const campaignID = currentItem.ad.campaign_id;
    const isUnlocked =
      unlockedCampaignsRef.current.has(campaignID) ||
      (adSessionProgressRef.current.get(campaignID) ?? 0) >= 5;

    setIsSwipeLocked(!isUnlocked);
  }, [activeIndex, items]);

  const handleAdLockChange = useCallback(
    (locked: boolean) => {
      setIsSwipeLocked(locked);
      if (!locked) {
        const currentItem = itemsRef.current[activeIndexRef.current];
        if (currentItem?.is_sponsored && currentItem.ad) {
          unlockedCampaignsRef.current.add(currentItem.ad.campaign_id);
        }
      }
    },
    [],
  );

  const handleAdProgressUpdate = useCallback(
    (campaignID: number, elapsedSeconds: number) => {
      adSessionProgressRef.current.set(campaignID, elapsedSeconds);
      if (elapsedSeconds >= 5) {
        unlockedCampaignsRef.current.add(campaignID);
      }
    },
    [],
  );

  const pruneConsumedAd = useCallback(
    (adIndex: number) => {
      const current = itemsRef.current;
      const { updatedItems, adjustedActiveIndex } = pruneConsumedAdFromFeed(
        current,
        adIndex,
      );
      if (updatedItems === current) {
        return;
      }

      setItems(updatedItems);
      setActiveIndex(adjustedActiveIndex);
      flatListRef.current?.scrollToOffset({
        offset: adjustedActiveIndex * height,
        animated: false,
      });
    },
    [height],
  );

  const handleSkipAd = useCallback(
    (skippedIndex: number) => {
      setIsSwipeLocked(false);
      const currentItem = itemsRef.current[skippedIndex];
      if (currentItem?.is_sponsored && currentItem.ad) {
        unlockedCampaignsRef.current.add(currentItem.ad.campaign_id);
      }

      const nextIndex = skippedIndex + 1;
      if (nextIndex < itemsRef.current.length) {
        pendingPruneAdIndexRef.current = skippedIndex;
        try {
          flatListRef.current?.scrollToIndex({
            index: nextIndex,
            animated: true,
          });
          setActiveIndex(nextIndex);
        } catch {
          flatListRef.current?.scrollToOffset({
            offset: nextIndex * height,
            animated: true,
          });
          setActiveIndex(nextIndex);
        }

        setTimeout(() => {
          if (pendingPruneAdIndexRef.current === skippedIndex) {
            pendingPruneAdIndexRef.current = null;
            pruneConsumedAd(skippedIndex);
          }
        }, 320);
      } else {
        if (hasMore && !loadingMore) {
          pendingSkipAfterLoadRef.current = true;
          pendingPruneAdIndexRef.current = skippedIndex;
          void loadMore();
        }
      }
    },
    [hasMore, height, loadMore, loadingMore, pruneConsumedAd],
  );

  const handleScrollBeginDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      dragStartYRef.current = event.nativeEvent.contentOffset.y;
      dragStartTimeRef.current = Date.now();
    },
    [],
  );

  const handleScrollEndDrag = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const currentY = event.nativeEvent.contentOffset.y;
      const deltaY = currentY - dragStartYRef.current;
      const velocityY = event.nativeEvent.velocity?.y ?? 0;
      const currentIdx = activeIndexRef.current;
      const currentItem = itemsRef.current[currentIdx];
      const locked = Boolean(currentItem?.is_sponsored && isSwipeLocked);

      // Sensitive slide: slight drag of >= 30px or quick flick velocity >= 0.1
      const isSensitiveSwipeUp = deltaY > 30 || (velocityY > 0.1 && deltaY > 10);
      const isSensitiveSwipeDown = deltaY < -30 || (velocityY < -0.1 && deltaY < -10);

      if (isSensitiveSwipeUp) {
        if (locked) {
          return;
        }
        const nextIndex = Math.min(itemsRef.current.length - 1, currentIdx + 1);
        if (nextIndex > currentIdx) {
          try {
            flatListRef.current?.scrollToIndex({
              index: nextIndex,
              animated: true,
            });
          } catch {
            flatListRef.current?.scrollToOffset({
              offset: nextIndex * height,
              animated: true,
            });
          }
        }
      } else if (isSensitiveSwipeDown) {
        const prevIndex = Math.max(0, currentIdx - 1);
        if (prevIndex < currentIdx) {
          try {
            flatListRef.current?.scrollToIndex({
              index: prevIndex,
              animated: true,
            });
          } catch {
            flatListRef.current?.scrollToOffset({
              offset: prevIndex * height,
              animated: true,
            });
          }
        }
      }
    },
    [height, isSwipeLocked],
  );

  const handleMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const offsetY = event.nativeEvent.contentOffset.y;
      const currentIndex = Math.round(offsetY / height);

      if (pendingPruneAdIndexRef.current !== null) {
        const pruneIdx = pendingPruneAdIndexRef.current;
        pendingPruneAdIndexRef.current = null;
        pruneConsumedAd(pruneIdx);
        return;
      }

      // If user swiped forward past a sponsored ad, prune it
      if (currentIndex > 0 && itemsRef.current[currentIndex - 1]?.is_sponsored) {
        pruneConsumedAd(currentIndex - 1);
      }
    },
    [height, pruneConsumedAd],
  );

  useEffect(() => {
    if (pendingSkipAfterLoadRef.current && items.length > activeIndex + 1) {
      pendingSkipAfterLoadRef.current = false;
      const pruneIdx = pendingPruneAdIndexRef.current;
      pendingPruneAdIndexRef.current = null;
      const nextIndex = activeIndex + 1;
      setTimeout(() => {
        try {
          flatListRef.current?.scrollToIndex({
            index: nextIndex,
            animated: true,
          });
          setActiveIndex(nextIndex);
        } catch {
          flatListRef.current?.scrollToOffset({
            offset: nextIndex * height,
            animated: true,
          });
          setActiveIndex(nextIndex);
        }

        if (pruneIdx !== null) {
          setTimeout(() => {
            pruneConsumedAd(pruneIdx);
          }, 320);
        }
      }, 50);
    }
  }, [activeIndex, height, items.length, pruneConsumedAd]);

  const handleOrganicRepeatedPlayTrigger = useCallback(
    async (reelID: number) => {
      const currentItem = itemsRef.current[activeIndex];
      if (!currentItem || currentItem.reel.id !== reelID || currentItem.is_sponsored) {
        return;
      }

      try {
        const ads = await fetchAdDelivery(
          "reels_feed_video",
          1,
          Array.from(seenAdCampaignIDs.current),
        );

        if (!ads || ads.length === 0) {
          // If no eligible ad exists, continue organic playback normally
          return;
        }

        const ad = ads[0];
        seenAdCampaignIDs.current.add(ad.campaign_id);

        // Prevent two consecutive ads if repeated-play trigger coincides with feed-position trigger
        setItems((current) => {
          const { updatedItems } = coordinateAdTriggers(current, activeIndex);
          return updatedItems;
        });

        const adItem = buildAdFeedItem(ad);
        setRepeatedPlayAd(adItem);
      } catch {
        // Fallback: keep organic playback running normally
      }
    },
    [activeIndex],
  );

  const handleDismissRepeatedPlayAd = useCallback(() => {
    setRepeatedPlayAd(null);
    // Resume organic Reel from its beginning and reset its repeated-play count
    setOrganicRestartTrigger((prev) => prev + 1);
  }, []);

  if (loading) {
    return (
      <View
        style={[
          styles.stateScreen,
          { paddingTop: topContentOffset, paddingBottom: insets.bottom },
        ]}
      >
        <ActivityIndicator size="small" color="#818CF8" />
        <Text style={styles.stateText}>Loading Reels…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View
        style={[
          styles.stateScreen,
          { paddingTop: topContentOffset, paddingBottom: insets.bottom },
        ]}
      >
        <Text style={styles.errorTitle}>Couldn&apos;t load Reels</Text>

        <Text style={styles.stateText}>{error}</Text>

        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void loadInitial();
          }}
          style={({ pressed }) => [
            styles.retryButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      </View>
    );
  }

  const currentItem = items[activeIndex];
  const effectiveSwipeLocked = Boolean(currentItem?.is_sponsored && isSwipeLocked);

  return (
    <View
      {...reelsToMusicSwipeResponder.panHandlers}
      style={[
        styles.screen,
        { paddingTop: topContentOffset, paddingBottom: insets.bottom },
      ]}
    >
      <View
        style={styles.viewport}
        onLayout={(event) => {
          const nextHeight = Math.round(event.nativeEvent.layout.height);
          if (nextHeight > 0 && nextHeight !== viewportHeight) {
            setViewportHeight(nextHeight);
          }
        }}
      >
        <FlatList
        ref={flatListRef}
        key={`reels-${feedMode}`}
        data={items}
        scrollEnabled={!effectiveSwipeLocked && !repeatedPlayAd}
        onScrollBeginDrag={handleScrollBeginDrag}
        onScrollEndDrag={handleScrollEndDrag}
        onMomentumScrollEnd={handleMomentumScrollEnd}
        snapToInterval={height}
        snapToAlignment="start"
        disableIntervalMomentum={true}
        onScrollToIndexFailed={(info) => {
          flatListRef.current?.scrollToOffset({
            offset: info.index * height,
            animated: true,
          });
        }}
        keyExtractor={(item) =>
          item.is_sponsored && item.ad
            ? `ad_${item.ad.campaign_id}_${item.ad.creative_id}`
            : String(item.reel.id)
        }
        pagingEnabled
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        bounces={false}
        initialNumToRender={2}
        maxToRenderPerBatch={3}
        windowSize={3}
        removeClippedSubviews
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        onEndReached={() => {
          void loadMore();
        }}
        onEndReachedThreshold={1.5}
        getItemLayout={(_, index) => ({
          length: height,
          offset: height * index,
          index,
        })}
        renderItem={({ item, index }) => (
          <ReelCard
            item={item}
            active={index === activeIndex}
            screenFocused={isFocused && !repeatedPlayAd}
            height={height}
            initialElapsedSeconds={
              item.ad
                ? (adSessionProgressRef.current.get(item.ad.campaign_id) ?? 0)
                : 0
            }
            onAdProgressUpdate={handleAdProgressUpdate}
            onAdLockChange={handleAdLockChange}
            onAdSkip={() => handleSkipAd(index)}
            onRepeatedPlayTrigger={handleOrganicRepeatedPlayTrigger}
            restartTrigger={organicRestartTrigger}
            ownUserID={currentUser?.id ?? null}
            signedIn={authStatus === "authenticated"}
            onSocialLogin={() => navigation.navigate("LoginGate", {message:"Sign in to follow Reels creators."})}
            onCreatorPress={(userID, name) => navigation.navigate("ReelSocialProfile", {userID, name})}
            onArtistPress={(artistID) => {
              navigation.navigate("ArtistDetails", {
                artistID,
              });
            }}
            onMusicPress={(reelItem) => {
              void handleMusicPress(reelItem);
            }}
            onLikePress={(reelItem) => {
              void handleLikePress(reelItem);
            }}
            onSavePress={(reelItem) => {
              void handleSavePress(reelItem);
            }}
            onCommentPress={handleCommentPress}
            onInlineCommentAuth={() => {
              if (authStatus === "authenticated") return true;
              navigation.navigate("LoginGate", { message: "Sign in to comment on a Reel." });
              return false;
            }}
            onCommentCreated={(reelID) => updateReelCommentCount(reelID, 1)}
            onSharePress={(reelItem) => {
              void handleSharePress(reelItem);
            }}
            ownArtistID={currentArtist?.id ?? null}
          />
        )}
        ListEmptyComponent={
          <View style={[styles.stateScreen, { height }]}>
            <Text style={styles.emptyTitle}>
              {feedMode === "following"
                ? "No Reels from followed creators yet"
                : "No Reels yet"}
            </Text>

            <Text style={styles.stateText}>
              {feedMode === "following"
                ? "Follow artists you enjoy. Their Reels will appear here."
                : "Fresh creator videos will appear here."}
            </Text>

            {feedMode === "following" ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => switchFeed("for_you")}
                style={({ pressed }) => [
                  styles.retryButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.retryText}>Explore For You</Text>
              </Pressable>
            ) : null}
          </View>
        }
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footer}>
              <ActivityIndicator size="small" color="#FFFFFF" />
            </View>
          ) : null
        }
      />

      {repeatedPlayAd ? (
        <View style={styles.repeatedPlayOverlay}>
          <ReelCard
            key={`repeated_ad_${repeatedPlayAd.ad?.campaign_id ?? 0}_${repeatedPlayAd.ad?.creative_id ?? 0}`}
            item={repeatedPlayAd}
            active={true}
            screenFocused={isFocused}
            height={height}
            initialElapsedSeconds={0}
            onAdProgressUpdate={handleAdProgressUpdate}
            onAdSkip={handleDismissRepeatedPlayAd}
            ownUserID={currentUser?.id ?? null}
            signedIn={authStatus === "authenticated"}
            onSocialLogin={() => navigation.navigate("LoginGate", { message: "Sign in to follow Reels creators." })}
            onCreatorPress={(userID, name) => navigation.navigate("ReelSocialProfile", { userID, name })}
            onArtistPress={(artistID) => navigation.navigate("ArtistDetails", { artistID })}
            onMusicPress={handleMusicPress}
            onLikePress={handleLikePress}
            onSavePress={handleSavePress}
            onCommentPress={handleCommentPress}
            onInlineCommentAuth={() => {
              if (authStatus === "authenticated") return true;
              navigation.navigate("LoginGate", { message: "Sign in to comment on a Reel." });
              return false;
            }}
            onCommentCreated={(reelID) => updateReelCommentCount(reelID, 1)}
            onSharePress={handleSharePress}
            ownArtistID={currentArtist?.id ?? null}
          />
        </View>
      ) : null}

      <ReelCommentsSheet
        visible={commentsReelID !== null}
        reelID={commentsReelID}
        currentUserID={currentUser?.id ?? null}
        onClose={() => {
          setCommentsReelID(null);
        }}
        onCommentCountChange={updateReelCommentCount}
      />

      <View
        pointerEvents="box-none"
        style={styles.topBar}
      >
        <Pressable
          accessibilityLabel="Close Reels"
          accessibilityRole="button"
          hitSlop={10}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => [
            styles.backButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.backIcon}>‹</Text>
        </Pressable>

        <View style={styles.feedTabs}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{
              selected: feedMode === "for_you",
            }}
            hitSlop={8}
            onPress={() => switchFeed("for_you")}
            style={styles.feedTab}
          >
            <Text
              style={[
                styles.feedTabText,
                feedMode === "for_you" && styles.feedTabTextActive,
              ]}
            >
              For You
            </Text>

            {feedMode === "for_you" ? (
              <View style={styles.feedTabIndicator} />
            ) : null}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{
              selected: feedMode === "following",
            }}
            hitSlop={8}
            onPress={() => switchFeed("following")}
            style={styles.feedTab}
          >
            <Text
              style={[
                styles.feedTabText,
                feedMode === "following" && styles.feedTabTextActive,
              ]}
            >
              Following
            </Text>

            {feedMode === "following" ? (
              <View style={styles.feedTabIndicator} />
            ) : null}
          </Pressable>
        </View>

        <View style={styles.reelHeaderActions}>
          <Pressable
            accessibilityLabel="My Reels"
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              if (authStatus !== "authenticated") {
                navigation.navigate("LoginGate", {
                  message: "Sign in to view your Reels.",
                });
                return;
              }

              navigation.navigate("MyReels");
            }}
            style={({ pressed }) => [
              styles.myReelsButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.myReelsText}>My</Text>
          </Pressable>

        </View>
      </View>
      </View>
      <ReelCelebrationOverlay enabled={isFocused && authStatus === "authenticated"} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#000000",
  },

  viewport: {
    flex: 1,
    position: "relative",
  },

  repeatedPlayOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#000000",
    zIndex: 80,
    elevation: 8,
  },

  topBar: {
    position: "absolute",
    top: 0,
    right: 12,
    left: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    zIndex: 120,
    elevation: 12,
  },

  feedTabs: {
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
  },

  feedTab: {
    minHeight: 38,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 2,
  },

  feedTabText: {
    color: "rgba(255,255,255,0.58)",
    fontSize: 14.5,
    fontWeight: "700",
  },

  feedTabTextActive: {
    color: "#FFFFFF",
    fontWeight: "900",
  },

  feedTabIndicator: {
    position: "absolute",
    bottom: 2,
    width: 20,
    height: 2.5,
    borderRadius: 10,
    backgroundColor: colors.accentTurquoise,
  },

  backButton: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.38)",
  },

  backIcon: {
    marginTop: -3,
    color: "#FFFFFF",
    fontSize: 32,
    lineHeight: 34,
    fontWeight: "400",
  },

  title: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 0.2,
  },

  reelHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },

  myReelsButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.38)",
    borderWidth: 0,
    borderColor: "transparent",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.28,
    shadowRadius: 6,
    elevation: 4,
  },

  myReelsText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "800",
    textAlign: "center",
  },

  createReelButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.30)",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  createReelIcon: {
    marginTop: -1,
    color: "#FFFFFF",
    fontSize: 22,
    lineHeight: 24,
    fontWeight: "400",
  },

  topSpacer: {
    width: 38,
  },

  footer: {
    height: 70,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#000000",
  },

  stateScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    backgroundColor: "#000000",
  },

  emptyTitle: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "900",
  },

  errorTitle: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "900",
  },

  stateText: {
    marginTop: 9,
    maxWidth: 300,
    color: "rgba(255,255,255,0.66)",
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },

  retryButton: {
    minWidth: 110,
    marginTop: 20,
    paddingHorizontal: 18,
    paddingVertical: 11,
    alignItems: "center",
    borderRadius: 10,
    backgroundColor: "#818CF8",
  },

  retryText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "900",
  },

  pressed: {
    opacity: 0.68,
  },
});
