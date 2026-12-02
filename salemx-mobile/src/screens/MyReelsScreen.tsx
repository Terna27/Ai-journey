import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenTopSpacing } from "../components/layout/Screen";
import { resolveScreenTopPadding } from "../components/layout/screenSpacing";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { VideoView, useVideoPlayer } from "expo-video";

import { APIError } from "../api/errors";
import { getMyReels } from "../api/myReels";
import { loadReelDrafts } from "../api/reelDrafts";
import { useAuth } from "../context/AuthContext";
import { deleteMyReel } from "../api/reels";
import { usePlayback } from "../context/PlaybackContext";
import type { RootStackParamList } from "../navigation/types";
import { colors } from "../theme";
import type {

  ReelFeedItem,
  ReelModerationStatus,
  ReelProcessingStatus,
} from "../types/reel";

function resolveErrorMessage(error: unknown) {
  if (error instanceof APIError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Could not load your Reels.";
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

function statusLabel(item: ReelFeedItem) {
  return (
    processingLabel(item.reel.processing_status) ??
    moderationLabel(item.reel.moderation_status)
  );
}

function compactCount(value: number) {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  }

  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`;
  }

  return String(value);
}

function MyReelGridItem({
  item,
  width,
  onPress,
  onLongPress,
}: {
  item: ReelFeedItem;
  width: number;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const status = statusLabel(item);

  const poster =
    item.reel.poster_url?.trim() || item.music?.image_url?.trim() || null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play ${item.reel.caption?.trim() || "Reel"}`}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={450}
      style={({ pressed }) => [
        styles.gridItem,
        {
          width,
          height: width * (16 / 9),
        },
        pressed && styles.pressed,
      ]}
    >
      {poster ? (
        <Image
          source={{
            uri: poster,
          }}
          resizeMode="cover"
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View style={styles.gridFallback}>
          <Text style={styles.gridFallbackIcon}>▶</Text>
        </View>
      )}

      <View style={styles.gridShade} />

      <View style={styles.gridPlayCircle}>
        <Text style={styles.gridPlayIcon}>▶</Text>
      </View>

      <View style={styles.gridTopRow}>
        <View
          style={[
            styles.gridStatus,
            item.reel.moderation_status === "APPROVED" &&
              item.reel.processing_status === "READY" &&
              styles.gridStatusPublished,

            (item.reel.moderation_status === "REJECTED" ||
              item.reel.moderation_status === "BLOCKED" ||
              item.reel.processing_status === "FAILED") &&
              styles.gridStatusDanger,
          ]}
        >
          <Text numberOfLines={1} style={styles.gridStatusText}>
            {status}
          </Text>
        </View>
      </View>

      <View style={styles.gridBottom}>
        <Text numberOfLines={1} style={styles.gridCaption}>
          {item.reel.caption?.trim() || "Untitled Reel"}
        </Text>

        <View style={styles.gridStatsRow}>
          <Text style={styles.gridStat}>
            ▶ {compactCount(item.reel.view_count)}
          </Text>

          <Text style={styles.gridStat}>
            ♥ {compactCount(item.reel.like_count)}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function MyReelPlayer({
  item,
  visible,
  onClose,
  onEdit,
}: {
  item: ReelFeedItem | null;
  visible: boolean;
  onClose: () => void;
  onEdit: () => void;
}) {
  const videoURL = item?.reel.video_url?.trim() ?? null;

  const player = useVideoPlayer(videoURL, (instance) => {
    instance.loop = true;
  });

  const [paused, setPaused] = useState(false);

  const [ready, setReady] = useState(false);

  /*
   * Play whenever the owner opens a Reel.
   */
  useFocusEffect(
    useCallback(() => {
      if (visible && videoURL) {
        try {
          player.currentTime = 0;
          player.play();

          setPaused(false);
        } catch {
          // Native player may still be preparing.
        }
      }

      return () => {
        /*
         * Do not manually pause during component destruction.
         * expo-video owns native release lifecycle.
         */
      };
    }, [player, videoURL, visible]),
  );

  const togglePlayback = () => {
    if (!videoURL) {
      return;
    }

    try {
      if (paused) {
        player.play();
        setPaused(false);
      } else {
        player.pause();
        setPaused(true);
      }
    } catch {
      // Ignore a native lifecycle race.
    }
  };

  const insets = useSafeAreaInsets();
  const modalTopPadding = resolveScreenTopPadding({
    insetTop: insets.top,
    headerShown: false,
  });

  if (!item) {
    return null;
  }

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.playerScreen}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={paused ? "Play Reel" : "Pause Reel"}
          onPress={togglePlayback}
          style={StyleSheet.absoluteFill}
        >
          {item.reel.poster_url ? (
            <Image
              source={{
                uri: item.reel.poster_url,
              }}
              resizeMode="cover"
              style={StyleSheet.absoluteFill}
            />
          ) : null}

          <VideoView
            player={player}
            nativeControls={false}
            contentFit="contain"
            style={[
              StyleSheet.absoluteFill,
              {
                opacity: ready ? 1 : 0,
              },
            ]}
            onFirstFrameRender={() => setReady(true)}
          />

          {!ready ? (
            <View style={styles.playerLoading}>
              <ActivityIndicator size="small" color="#FFFFFF" />
            </View>
          ) : null}

          {paused ? (
            <View pointerEvents="none" style={styles.playerPaused}>
              <View style={styles.playerPlayCircle}>
                <Text style={styles.playerPlayIcon}>▶</Text>
              </View>
            </View>
          ) : null}
        </Pressable>

        <View pointerEvents="none" style={styles.playerTopShade} />

        <View pointerEvents="none" style={styles.playerBottomShade} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close Reel"
          hitSlop={12}
          onPress={onClose}
          style={({ pressed }) => [
            styles.closeButton,
            { top: modalTopPadding },
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.closeText}>×</Text>
        </Pressable>

        {/* salemx-published-edit-placeholder: displayed below video; backend editing pending */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Edit published Reel"
          onPress={onEdit}
          style={{ position: "absolute", bottom: 18, alignSelf: "center", zIndex: 20,
            backgroundColor: "#6D5BD0", paddingHorizontal: 32, paddingVertical: 12,
            borderRadius: 12, borderWidth: 1, borderColor: "#FFFFFF44" }}
        >
          <Text style={{ color: "#FFFFFF", fontWeight: "800" }}>Edit</Text>
        </Pressable>

        <View pointerEvents="none" style={styles.playerDetails}>
          <Text numberOfLines={3} style={styles.playerCaption}>
            {item.reel.caption?.trim() || "Untitled Reel"}
          </Text>

          {item.music ? (
            <View style={styles.playerMusic}>
              <Text style={styles.playerMusicIcon}>♪</Text>

              <Text numberOfLines={1} style={styles.playerMusicText}>
                {item.music.title} · {item.music.artist_name}
              </Text>
            </View>
          ) : null}

          <Text style={styles.playerStats}>
            {compactCount(item.reel.view_count)} views ·{" "}
            {compactCount(item.reel.like_count)} likes
          </Text>
        </View>
      </View>
    </Modal>
  );
}

function SalemxReelInsightsPanel({
  item,
  onClose,
}: {
  item: ReelFeedItem;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const modalTopPadding = resolveScreenTopPadding({
    insetTop: insets.top,
    headerShown: false,
  });
  const reel = item.reel;
  const metrics = [
    ["Views", reel.view_count],
    ["Likes", reel.like_count],
    ["Comments", reel.comment_count],
    ["Saves", reel.save_count],
    ["Shares", reel.share_count],
  ] as const;
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000000", padding: 20, paddingTop: modalTopPadding }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close Insights"
          onPress={onClose} style={{ alignSelf: "flex-end", padding: 12 }}>
          <Text style={{ color: "#FFFFFF", fontSize: 18 }}>Close ×</Text>
        </Pressable>
        <Text style={{ color: "#FFFFFF", fontSize: 25, fontWeight: "900", marginBottom: 8 }}>
          Reel Insights
        </Text>
        <Text numberOfLines={2} style={{ color: "#CBC9E8", marginBottom: 20 }}>
          {reel.caption?.trim() || "Untitled Reel"}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {metrics.map(([label, value]) => (
            <View key={label} style={{
              width: "47%", borderRadius: 14, padding: 18,
              backgroundColor: "#302E4D", borderWidth: 1, borderColor: "#55516E",
            }}>
              <Text style={{ color: "#D6D3E8", marginBottom: 6 }}>{label}</Text>
              <Text style={{ color: "#FFFFFF", fontSize: 26, fontWeight: "900" }}>
                {compactCount(value)}
              </Text>
            </View>
          ))}
        </View>
        <Text style={{ color: "#C9C7DC", marginTop: 22, lineHeight: 21 }}>
          These totals use Salemx's existing Reel counters. Detailed watch-time
          and completion analytics will be available in a later update.
        </Text>
      </View>
    </Modal>
  );
}

export function MyReelsScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const topPadding = useScreenTopSpacing();
  const insets = useSafeAreaInsets();
  const modalTopPadding = resolveScreenTopPadding({
    insetTop: insets.top,
    headerShown: false,
  });
  const { user, artist } = useAuth();

  const { width: screenWidth } = useWindowDimensions();

  const {
    isPlaying: normalMusicPlaying,
    pause: pauseNormalMusic,
    resume: resumeNormalMusic,
  } = usePlayback();

  const normalMusicWasPlayingRef = useRef(false);

  const [items, setItems] = useState<ReelFeedItem[]>([]);

  const [selectedItem, setSelectedItem] = useState<ReelFeedItem | null>(null);
  const [insightsItem, setInsightsItem] = useState<ReelFeedItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [profileInsightsOpen, setProfileInsightsOpen] = useState(false);
  const [reelDraftCount, setReelDraftCount] = useState(0);
  const [manageItem, setManageItem] = useState<ReelFeedItem | null>(null);

  const [nextCursor, setNextCursor] = useState<string | null>(null);

  const [hasMore, setHasMore] = useState(false);

  const [loading, setLoading] = useState(true);

  const [refreshing, setRefreshing] = useState(false);

  const [loadingMore, setLoadingMore] = useState(false);

  const [error, setError] = useState("");

  /*
   * 3-column grid.
   *
   * Keep 2px gaps between items and a small
   * screen-edge padding.
   */
  const gridPadding = 4;
  const gridGap = 2;

  const availableWidth = Math.min(screenWidth, 600) - gridPadding * 2;

  const gridItemWidth = Math.floor((availableWidth - gridGap * 2) / 3);

  const loadInitial = useCallback(async (refresh = false, silent = false) => {
    if (refresh) {
      setRefreshing(true);
    } else if (!silent) {
      setLoading(true);
    }

    if (!silent) {
      setError("");
    }

    try {
      const result = await getMyReels({
        limit: 30,
      });

      setItems(result.items);

      setNextCursor(result.next_cursor ?? null);

      setHasMore(result.has_more);
    } catch (loadError) {
      if (!silent) {
        setError(resolveErrorMessage(loadError));
      }
    } finally {
      if (!silent) {
        setLoading(false);
      }
      setRefreshing(false);
    }
  }, []);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || !nextCursor) {
      return;
    }

    setLoadingMore(true);

    try {
      const result = await getMyReels({
        cursor: nextCursor,
        limit: 30,
      });

      setItems((current) => {
        const knownIDs = new Set(current.map((entry) => entry.reel.id));

        return [
          ...current,

          ...result.items.filter((entry) => !knownIDs.has(entry.reel.id)),
        ];
      });

      setNextCursor(result.next_cursor ?? null);

      setHasMore(result.has_more);
    } catch (loadError) {
      setError(resolveErrorMessage(loadError));
    } finally {
      setLoadingMore(false);
    }
  }, [hasMore, loadingMore, nextCursor]);

  useFocusEffect(
    useCallback(() => {
      void loadInitial();
      let active = true;
      void loadReelDrafts()
        .then((saved) => { if (active) setReelDraftCount(saved.length); })
        .catch(() => { if (active) setReelDraftCount(0); });
      return () => { active = false; };
    }, [loadInitial]),
  );

  useEffect(() => {
    const hasPending = items.some(
      (entry) =>
        entry.reel.processing_status === "PENDING" ||
        entry.reel.processing_status === "PROCESSING"
    );

    if (!hasPending) {
      return;
    }

    const timer = setInterval(() => {
      void loadInitial(false, true);
    }, 4000);

    return () => clearInterval(timer);
  }, [items, loadInitial]);

  const openReel = (item: ReelFeedItem) => {
    if (
      item.reel.processing_status === "PENDING" ||
      item.reel.processing_status === "PROCESSING"
    ) {
      Alert.alert(
        "Rendering Audio",
        "This Reel is still rendering background audio. It will be ready to play shortly.",
        [{ text: "OK" }]
      );
      return;
    }

    if (item.reel.processing_status === "FAILED") {
      Alert.alert(
        "Processing Failed",
        "Audio processing failed for this Reel. Please delete or re-upload it.",
        [{ text: "OK" }]
      );
      return;
    }

    normalMusicWasPlayingRef.current = normalMusicPlaying;

    if (normalMusicPlaying) {
      pauseNormalMusic();
    }

    setSelectedItem(item);
  };

  const closeReel = () => {
    setSelectedItem(null);

    if (normalMusicWasPlayingRef.current) {
      normalMusicWasPlayingRef.current = false;

      resumeNormalMusic();
    }
  };

  const confirmDelete = (target?: ReelFeedItem | null) => {
    const reel = target ?? selectedItem;
    if (!reel || deleting) return;
    const reelID = reel.reel.id;
    Alert.alert("Delete Reel?", "This Reel will disappear from Salemx. This action cannot be undone in the app.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => {
        setDeleting(true);
        void (async () => {
          try {
            await deleteMyReel(reelID);
            if (selectedItem?.reel.id === reelID) closeReel();
            setManageItem(null);
            setItems((current) => current.filter((entry) => entry.reel.id !== reelID));
          } catch (deleteError) {
            Alert.alert("Could not delete Reel", resolveErrorMessage(deleteError));
          } finally {
            setDeleting(false);
          }
        })();
      } },
    ]);
  };

  const displayName = artist?.name?.trim() || user?.name?.trim() || "Salemx Creator";
  const avatarURL = artist?.profile_image_url?.trim() || null;
  const initials = displayName.split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase()).join("");
  const totalLikes = items.reduce((sum, entry) => sum + (entry.reel.like_count || 0), 0);
  const totalViews = items.reduce((sum, entry) => sum + (entry.reel.view_count || 0), 0);
  // Counts below summarize loaded Reels only; pagination can hide older Reels.
  const loadedComments = items.reduce((sum, entry) => sum + (entry.reel.comment_count || 0), 0);
  const loadedSaves = items.reduce((sum, entry) => sum + (entry.reel.save_count || 0), 0);
  const loadedShares = items.reduce((sum, entry) => sum + (entry.reel.share_count || 0), 0);
  const profileHeader = (
    <View style={styles.profileCard}>
      <View style={styles.profileTop}>
        {avatarURL ? (
          <Image source={{ uri: avatarURL }} style={styles.profileAvatar} />
        ) : (
          <View style={[styles.profileAvatar, styles.profileAvatarFallback]}>
            <Text style={styles.profileInitials}>{initials || "S"}</Text>
          </View>
        )}
        <View style={styles.profileIdentity}>
          <Text style={styles.profileName}>{displayName}</Text>
          <Text style={styles.profileSubtitle}>Salemx creator</Text>
          <View style={styles.profileStats}>
            <View style={styles.profileStat}><Text style={styles.profileStatNumber}>{items.length}{hasMore ? "+" : ""}</Text><Text style={styles.profileStatLabel}>Reels</Text></View>
            <View style={styles.profileStat}><Text style={styles.profileStatNumber}>{compactCount(totalLikes)}</Text><Text style={styles.profileStatLabel}>Likes</Text></View>
            <View style={styles.profileStat}><Text style={styles.profileStatNumber}>{compactCount(totalViews)}</Text><Text style={styles.profileStatLabel}>Views</Text></View>
          </View>
        </View>
      </View>
      {artist?.bio?.trim() ? <Text style={styles.profileBio}>{artist.bio.trim()}</Text> : null}
      <Pressable accessibilityRole="button" onPress={() => navigation.navigate("Profile")}
        style={styles.profileButton}>
        <Text style={styles.profileButtonText}>View Account Profile</Text>
      </Pressable>
      {/* SalemxProfileActionGrid: primary creator actions */}
      <View style={styles.profileActions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Reel Analytics"
          onPress={() => setProfileInsightsOpen(true)} style={styles.profileAction}>
          <Text style={styles.profileActionText}>▥  Reel Analytics</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Create Reel"
          onPress={() => navigation.navigate("CreateReel")} style={styles.profileAction}>
          <Text style={styles.profileActionText}>＋  Create Reel</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Reel Drafts"
          onPress={() => navigation.navigate("ReelDrafts")} style={styles.profileAction}>
          <Text style={styles.profileActionText}>▣  Drafts ({reelDraftCount})</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Account Profile"
          onPress={() => navigation.navigate("Profile")} style={styles.profileAction}>
          <Text style={styles.profileActionText}>✎  Account Profile</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Share Salemx"
          onPress={() => {
            void Share.share({ message: "Find me on Salemx! https://salemx.com.ng" })
              .catch(() => Alert.alert("Share unavailable", "Please try again."));
          }} style={styles.profileAction}>
          <Text style={styles.profileActionText}>↗  Share Salemx</Text>
        </Pressable>
      </View>
      <Text style={styles.profileSectionTitle}>▦  My Reels</Text>
      <Text style={styles.profileHint}>Tap to watch · Press and hold for options</Text>
    </View>
  );

  return (
    <View style={[styles.screen, { paddingTop: topPadding }]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={10}
          onPress={() => navigation.goBack()}
          style={({ pressed }) => [
            styles.headerButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.backIcon}>‹</Text>
        </Pressable>

        <Text style={styles.headerTitle}>My Profile</Text>
      </View>

      {loading ? (
        <View style={styles.state}>
          <ActivityIndicator size="small" color={colors.primaryOrange} />

          <Text style={styles.stateText}>Loading your Reels...</Text>
        </View>
      ) : error && items.length === 0 ? (
        <View style={styles.state}>
          <Text style={styles.stateTitle}>Could not load My Reels</Text>

          <Text style={styles.stateText}>{error}</Text>

          <Pressable
            onPress={() => void loadInitial()}
            style={({ pressed }) => [
              styles.retryButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          key="my-reels-grid-3"
          data={items}
          numColumns={3}
          columnWrapperStyle={{
            gap: gridGap,
          }}
          keyExtractor={(item) => String(item.reel.id)}
          renderItem={({ item }) => (
            <MyReelGridItem
              item={item}
              width={gridItemWidth}
              onPress={() => openReel(item)}
              onLongPress={() => setManageItem(item)}
            />
          )}
          contentContainerStyle={[
            styles.list,
            {
              paddingHorizontal: gridPadding,
            },
            items.length === 0 && styles.emptyList,
          ]}
          ItemSeparatorComponent={() => (
            <View
              style={{
                height: gridGap,
              }}
            />
          )}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              tintColor={colors.primaryOrange}
              onRefresh={() => void loadInitial(true)}
            />
          }
          onEndReachedThreshold={0.5}
          onEndReached={() => void loadMore()}
          ListHeaderComponent={profileHeader}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.stateTitle}>No Reels yet</Text>

              <Text style={styles.stateText}>
                Create your first Salem-X Reel and it will appear here
                immediately.
              </Text>

              <Pressable
                onPress={() => navigation.navigate("CreateReel")}
                style={({ pressed }) => [
                  styles.createButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.createButtonText}>Create Reel</Text>
              </Pressable>
            </View>
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footer}>
                <ActivityIndicator size="small" color={colors.primaryOrange} />
              </View>
            ) : null
          }
        />
      )}

      <Modal transparent visible={manageItem !== null} animationType="fade"
        onRequestClose={() => setManageItem(null)}>
        <Pressable style={styles.manageBackdrop} onPress={() => setManageItem(null)}>
          <View style={styles.manageSheet} onStartShouldSetResponder={() => true}>
            <Text style={styles.manageTitle}>Manage Reel</Text>
            <Text numberOfLines={2} style={styles.manageCaption}>
              {manageItem?.reel.caption?.trim() || "Untitled Reel"}
            </Text>
            <Pressable accessibilityRole="button"
              accessibilityLabel="Delete Reel"
              accessibilityHint="Asks for confirmation before deleting this Reel"
              disabled={deleting}
              style={[styles.manageDelete, deleting && { opacity: 0.5 }]}
              onPress={() => confirmDelete(manageItem)}>
              <Text style={styles.manageDeleteText}>
                {deleting ? "Deleting…" : "Delete Reel"}
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.manageCancel}
              onPress={() => setManageItem(null)}>
              <Text style={styles.manageCancelText}>Cancel</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
      <Modal visible={profileInsightsOpen} animationType="slide"
        onRequestClose={() => setProfileInsightsOpen(false)}>
        <View style={[styles.profileInsightsScreen, { paddingTop: modalTopPadding }]}>
          <Pressable accessibilityRole="button" onPress={() => setProfileInsightsOpen(false)}
            style={styles.profileInsightsClose}>
            <Text style={styles.profileActionText}>Close ×</Text>
          </Pressable>
          <Text style={styles.profileInsightsTitle}>Reel Analytics</Text>
          <Text style={styles.profileInsightsNote}>
            Summary of loaded Reels{hasMore ? " (more Reels available)" : ""}.
          </Text>
          {([
            ["Reels", items.length],
            ["Views", totalViews],
            ["Likes", totalLikes],
            ["Comments", loadedComments],
            ["Saves", loadedSaves],
            ["Shares", loadedShares],
          ] as const).map(([label, value]) => (
            <View key={label} style={styles.profileInsightsRow}>
              <Text style={styles.profileInsightsLabel}>{label}</Text>
              <Text style={styles.profileInsightsValue}>{compactCount(value)}</Text>
            </View>
          ))}
          <Text style={styles.profileInsightsNote}>
            Your overall Reel analytics are shown above.
          </Text>
        </View>
      </Modal>
      <MyReelPlayer
        item={selectedItem}
        visible={selectedItem !== null}
        onClose={closeReel}
        onEdit={() => {
          Alert.alert(
            "Published Reel editing",
            "Full editing needs a backend update that replaces this Reel without losing its views, likes or comments. Your Reel has not been changed.",
          );
        }}
      />
      {insightsItem ? (
        <SalemxReelInsightsPanel
          item={insightsItem}
          onClose={() => setInsightsItem(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  profileActions: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 16 },
  profileAction: { width: "48%", minHeight: 50, justifyContent: "center", alignItems: "center",
    borderRadius: 12, borderWidth: 1, borderColor: "#6D63A4", backgroundColor: "#36315D", padding: 8 },
  profileActionText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  profileInsightsScreen: { flex: 1, backgroundColor: "#000000", padding: 22, paddingTop: 58 },
  profileInsightsClose: { alignSelf: "flex-end", padding: 12 },
  profileInsightsTitle: { color: "#FFFFFF", fontSize: 26, fontWeight: "900", marginBottom: 8 },
  profileInsightsNote: { color: "#C9C7DC", marginBottom: 18, marginTop: 12 },
  profileInsightsRow: { flexDirection: "row", justifyContent: "space-between",
    paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#4A4568" },
  profileInsightsLabel: { color: "#DDD9F1", fontSize: 16 },
  profileInsightsValue: { color: "#FFFFFF", fontSize: 18, fontWeight: "900" },
  profileCard: { paddingHorizontal: 14, paddingTop: 16, paddingBottom: 16 },
  profileTop: { flexDirection: "row", alignItems: "center", gap: 16 },
  profileAvatar: { width: 90, height: 90, borderRadius: 45, borderWidth: 2, borderColor: "#B7A6FF" },
  profileAvatarFallback: { backgroundColor: "#4C438F", alignItems: "center", justifyContent: "center" },
  profileInitials: { color: "#FFFFFF", fontWeight: "900", fontSize: 30 },
  profileIdentity: { flex: 1 },
  profileName: { color: "#FFFFFF", fontSize: 20, fontWeight: "900" },
  profileSubtitle: { color: "#C9C5F2", marginTop: 2, fontSize: 12 },
  profileStats: { flexDirection: "row", justifyContent: "space-between", marginTop: 14 },
  profileStat: { alignItems: "center", minWidth: 52 },
  profileStatNumber: { color: "#FFFFFF", fontWeight: "900", fontSize: 17 },
  profileStatLabel: { color: "#D6D2F4", fontSize: 11, marginTop: 2 },
  profileBio: { color: "#F2F0FF", marginTop: 15, lineHeight: 20 },
  profileButton: { backgroundColor: "#4D46A1", borderWidth: 1, borderColor: "#928BE0", borderRadius: 12, alignItems: "center", padding: 12, marginTop: 18 },
  profileButtonText: { color: "#FFFFFF", fontWeight: "800" },
  profileSectionTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "900", marginTop: 24 },
  profileHint: { color: "#D1CDF4", fontSize: 12, marginTop: 6 },
  manageBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "flex-end" },
  manageSheet: { backgroundColor: "#000000", borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22, paddingBottom: 40 },
  manageTitle: { color: "#FFFFFF", fontWeight: "900", fontSize: 20 },
  manageCaption: { color: "#D2CEEB", marginTop: 8, marginBottom: 20 },
  manageDelete: { padding: 16, backgroundColor: "#9F263A", borderRadius: 12, alignItems: "center" },
  manageDeleteText: { color: "#FFFFFF", fontWeight: "900" },
  manageCancel: { padding: 16, marginTop: 10, alignItems: "center" },
  manageCancelText: { color: "#FFFFFF", fontWeight: "700" },
  screen: {
    flex: 1,
    backgroundColor: "#000000",
  },

  header: {
    height: 58,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 0,
    borderBottomColor: "#E6BE55",
  },

  headerButton: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  headerTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900",
  },

  backIcon: {
    marginTop: -3,
    color: "#FFFFFF",
    fontSize: 30,
    lineHeight: 32,
  },

  addIcon: {
    color: "#FFFFFF",
    fontSize: 22,
    lineHeight: 24,
  },

  list: {
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
    paddingTop: 4,
    paddingBottom: 40,
  },

  emptyList: {
    flexGrow: 1,
  },

  gridItem: {
    position: "relative",
    overflow: "hidden",
    borderRadius: 10,
    backgroundColor: "#1D1D20",
  },

  gridFallback: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#232327",
  },

  gridFallbackIcon: {
    color: "rgba(255,255,255,0.32)",
    fontSize: 20,
  },

  gridShade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.10)",
  },

  gridPlayCircle: {
    position: "absolute",
    top: "43%",
    left: "50%",
    width: 28,
    height: 28,
    marginTop: -14,
    marginLeft: -14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.48)",
  },

  gridPlayIcon: {
    marginLeft: 2,
    color: "#FFFFFF",
    fontSize: 11,
  },

  gridTopRow: {
    position: "absolute",
    top: 5,
    right: 5,
    left: 5,
    alignItems: "flex-start",
  },

  gridStatus: {
    maxWidth: "100%",
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: "rgba(255,174,66,0.85)",
  },

  gridStatusPublished: {
    backgroundColor: "rgba(45,175,100,0.86)",
  },

  gridStatusDanger: {
    backgroundColor: "rgba(210,55,65,0.88)",
  },

  gridStatusText: {
    color: "#FFFFFF",
    fontSize: 7,
    fontWeight: "900",
  },

  gridBottom: {
    position: "absolute",
    right: 6,
    bottom: 7,
    left: 6,
  },

  gridCaption: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "700",
  },

  gridStatsRow: {
    marginTop: 4,
    flexDirection: "row",
    gap: 8,
  },

  gridStat: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 7,
    fontWeight: "700",
  },

  playerScreen: {
    flex: 1,
    backgroundColor: "#000000",
  },

  playerLoading: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },

  playerPaused: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },

  playerPlayCircle: {
    width: 58,
    height: 58,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.58)",
  },

  playerPlayIcon: {
    marginLeft: 4,
    color: "#FFFFFF",
    fontSize: 22,
  },

  playerTopShade: {
    position: "absolute",
    top: 0,
    right: 0,
    left: 0,
    height: 140,
    backgroundColor: "rgba(0,0,0,0.24)",
  },

  playerBottomShade: {
    position: "absolute",
    right: 0,
    bottom: 0,
    left: 0,
    height: 220,
    backgroundColor: "rgba(0,0,0,0.34)",
  },

  closeButton: {
    position: "absolute",
    top: 42,
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.50)",
  },

  closeText: {
    marginTop: -2,
    color: "#FFFFFF",
    fontSize: 28,
    lineHeight: 29,
    fontWeight: "400",
  },

  playerDetails: {
    position: "absolute",
    right: 18,
    bottom: 78,
    left: 18,
  },

  playerCaption: {
    maxWidth: 330,
    color: "#FFFFFF",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },

  playerMusic: {
    alignSelf: "flex-start",
    maxWidth: 300,
    marginTop: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.45)",
  },

  playerMusicIcon: {
    marginRight: 6,
    color: colors.primaryOrange,
    fontSize: 12,
    fontWeight: "900",
  },

  playerMusicText: {
    flexShrink: 1,
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "700",
  },

  playerStats: {
    marginTop: 9,
    color: "rgba(255,255,255,0.68)",
    fontSize: 9,
    fontWeight: "600",
  },

  state: {
    flex: 1,
    paddingHorizontal: 30,
    alignItems: "center",
    justifyContent: "center",
  },

  stateTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900",
    textAlign: "center",
  },

  stateText: {
    marginTop: 8,
    maxWidth: 300,
    color: "rgba(255,255,255,0.50)",
    fontSize: 11,
    lineHeight: 17,
    textAlign: "center",
  },

  retryButton: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: colors.primaryOrange,
  },

  retryText: {
    color: "#312E81",
    fontSize: 10,
    fontWeight: "900",
  },

  empty: {
    flex: 1,
    minHeight: 360,
    paddingHorizontal: 30,
    alignItems: "center",
    justifyContent: "center",
  },

  createButton: {
    marginTop: 14,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.primaryOrange,
  },

  createButtonText: {
    color: "#312E81",
    fontSize: 10,
    fontWeight: "900",
  },

  footer: {
    paddingVertical: 20,
    alignItems: "center",
  },

  pressed: {
    opacity: 0.72,
  },
});
