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
  Pressable,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewToken,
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
import { followArtist, unfollowArtist } from "../api/artists";
import { ReelCard } from "../components/reels/ReelCard";
import { ReelCommentsSheet } from "../components/reels/ReelCommentsSheet";
import { useAuth } from "../context/AuthContext";
import { usePlayback } from "../context/PlaybackContext";
import type { RootStackParamList } from "../navigation/types";
import type { ReelFeedItem } from "../types/reel";

export function ReelsScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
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

  /*
   * Prevent rapid repeated taps from sending concurrent mutations
   * for the same Reel/action while still allowing different Reels
   * to be updated independently.
   */
  const pendingEngagementRef = useRef(new Set<string>());

  const [items, setItems] = useState<ReelFeedItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [commentsReelID, setCommentsReelID] = useState<number | null>(null);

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
      const response = await getReels({
        limit: 10,
      });

      setItems(response.items);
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
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const loadMore = useCallback(async () => {
    if (loading || loadingMore || !hasMore || !nextCursor) {
      return;
    }

    setLoadingMore(true);

    try {
      const response = await getReels({
        limit: 10,
        cursor: nextCursor,
      });

      setItems((current) => {
        const existingIDs = new Set(current.map((item) => item.reel.id));

        return [
          ...current,
          ...response.items.filter((item) => !existingIDs.has(item.reel.id)),
        ];
      });

      setNextCursor(response.next_cursor ?? null);
      setHasMore(response.has_more);
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loading, loadingMore, nextCursor]);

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

  const replaceArtistFollowState = useCallback(
    (artistID: number, followed: boolean) => {
      setItems((current) =>
        current.map((candidate) => {
          if (candidate.artist?.id !== artistID) {
            return candidate;
          }

          return {
            ...candidate,
            viewer: {
              ...candidate.viewer,
              followed_creator: followed,
            },
          };
        }),
      );
    },
    [],
  );

  const handleFollowPress = useCallback(
    async (item: ReelFeedItem) => {
      const artistID = item.artist?.id;

      if (!artistID) {
        return;
      }

      if (authStatus !== "authenticated") {
        navigation.navigate("LoginGate", {
          message: "Sign in to follow this artist.",
        });
        return;
      }

      if (currentArtist?.id === artistID) {
        return;
      }

      const requestKey = `follow:${artistID}`;

      if (pendingEngagementRef.current.has(requestKey)) {
        return;
      }

      pendingEngagementRef.current.add(requestKey);

      const previous = item.viewer.followed_creator;

      const optimistic = !previous;

      replaceArtistFollowState(artistID, optimistic);

      try {
        const result = optimistic
          ? await followArtist(artistID)
          : await unfollowArtist(artistID);

        replaceArtistFollowState(artistID, result.is_following);
      } catch {
        replaceArtistFollowState(artistID, previous);
      } finally {
        pendingEngagementRef.current.delete(requestKey);
      }
    },
    [authStatus, currentArtist?.id, navigation, replaceArtistFollowState],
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
        setActiveIndex(visible.index);
      }
    },
  ).current;

  if (loading) {
    return (
      <View style={styles.stateScreen}>
        <ActivityIndicator size="small" color="#FF5E3A" />
        <Text style={styles.stateText}>Loading Reels…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.stateScreen}>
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

  if (items.length === 0) {
    return (
      <View style={styles.stateScreen}>
        <Text style={styles.emptyTitle}>Reels</Text>
        <Text style={styles.stateText}>
          Fresh creator videos will appear here.
        </Text>

        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.goBack()}
          style={({ pressed }) => [
            styles.retryButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.retryText}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.reel.id)}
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
            screenFocused={isFocused}
            height={height}
            onArtistPress={(artistID) => {
              navigation.navigate("ArtistDetails", {
                artistID,
              });
            }}
            onLikePress={(reelItem) => {
              void handleLikePress(reelItem);
            }}
            onSavePress={(reelItem) => {
              void handleSavePress(reelItem);
            }}
            onFollowPress={(reelItem) => {
              void handleFollowPress(reelItem);
            }}
            onCommentPress={handleCommentPress}
            onSharePress={(reelItem) => {
              void handleSharePress(reelItem);
            }}
            ownArtistID={currentArtist?.id ?? null}
          />
        )}
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footer}>
              <ActivityIndicator size="small" color="#FFFFFF" />
            </View>
          ) : null
        }
      />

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
        style={[
          styles.topBar,
          {
            paddingTop: insets.top + 6,
          },
        ]}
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

        <Text style={styles.title}>Reels</Text>

        <View style={styles.topSpacer} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#000000",
  },

  topBar: {
    position: "absolute",
    top: 0,
    right: 12,
    left: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  backButton: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 19,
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
    borderRadius: 22,
    backgroundColor: "#FF5E3A",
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
