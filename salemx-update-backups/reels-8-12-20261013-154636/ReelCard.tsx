import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";
import { Ionicons } from "@expo/vector-icons";

import { useReelViewTracking } from "../../hooks/useReelViewTracking";
import type { ReelFeedItem } from "../../types/reel";

type Props = {
  item: ReelFeedItem;
  active: boolean;
  screenFocused: boolean;
  height: number;
  onArtistPress?: (artistID: number) => void;
  onMusicPress?: (item: ReelFeedItem) => void;
  onLikePress?: (item: ReelFeedItem) => void;
  onSavePress?: (item: ReelFeedItem) => void;
  onFollowPress?: (item: ReelFeedItem) => void;
  onCommentPress?: (item: ReelFeedItem) => void;
  onSharePress?: (item: ReelFeedItem) => void;
  ownArtistID?: number | null;
};

function countLabel(value: number) {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  }

  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`;
  }

  return String(value);
}

export function ReelCard({
  item,
  active,
  screenFocused,
  height,
  onArtistPress,
  onMusicPress,
  onLikePress,
  onSavePress,
  onFollowPress,
  onCommentPress,
  onSharePress,
  ownArtistID,
}: Props) {
  const [manuallyPaused, setManuallyPaused] = useState(false);
  const [videoReady, setVideoReady] = useState(false);

  const videoURL = item.reel.video_url.trim();

  const player = useVideoPlayer(videoURL, (instance) => {
    instance.loop = true;
    instance.muted = false;
  });

  const shouldPlay = active && screenFocused && !manuallyPaused;

  const trackedPositionMSRef = useRef(0);
  const trackedDurationMSRef = useRef(item.reel.duration_ms || 0);

  useEffect(() => {
    if (!active || !screenFocused) {
      return;
    }

    const capturePlayerState = () => {
      try {
        const positionSeconds = Number(player.currentTime);

        if (Number.isFinite(positionSeconds) && positionSeconds >= 0) {
          trackedPositionMSRef.current = Math.round(positionSeconds * 1000);
        }

        const durationSeconds = Number(player.duration);

        if (Number.isFinite(durationSeconds) && durationSeconds > 0) {
          trackedDurationMSRef.current = Math.round(durationSeconds * 1000);
        }
      } catch {
        /*
         * expo-video may release its native shared object during
         * navigation/unmount. Tracking must never crash playback UI.
         */
      }
    };

    capturePlayerState();

    const interval = setInterval(capturePlayerState, 500);

    return () => {
      clearInterval(interval);
    };
  }, [active, player, screenFocused]);

  const getPositionMS = useCallback(() => {
    return trackedPositionMSRef.current;
  }, []);

  const getDurationMS = useCallback(() => {
    return trackedDurationMSRef.current;
  }, []);

  useReelViewTracking({
    reelID: item.reel.id,
    active,
    screenFocused,
    paused: manuallyPaused,
    getPositionMS,
    getDurationMS,
  });

  useEffect(() => {
    if (!active || !screenFocused) {
      player.pause();
      return;
    }

    if (!manuallyPaused) {
      player.play();
    }
  }, [active, manuallyPaused, player, screenFocused]);

  useEffect(() => {
    if (active) {
      setManuallyPaused(false);
    }
  }, [active]);

  const artist = item.artist;
  const creator = item.creator;

  const displayName =
    artist?.name?.trim() || creator?.name?.trim() || "Salem-X Creator";

  const avatar =
    artist?.profile_image_url?.trim() || creator?.avatar?.trim() || null;

  const openArtist = () => {
    if (artist?.id && onArtistPress) {
      onArtistPress(artist.id);
    }
  };

  const togglePlayback = () => {
    if (!active || !screenFocused) {
      return;
    }

    if (manuallyPaused) {
      setManuallyPaused(false);
      player.play();
      return;
    }

    setManuallyPaused(true);
    player.pause();
  };

  return (
    <View style={[styles.container, { height }]}>
      {/* SalemxLetterboxVideoRegion: top 15%, video 63%, bottom 22%. */}
      <View style={styles.videoRegion}>
        {item.reel.poster_url ? (
          <Image
            source={{ uri: item.reel.poster_url }}
            resizeMode="contain"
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
              opacity: videoReady ? 1 : 0,
            },
          ]}
          onFirstFrameRender={() => {
            setVideoReady(true);
          }}
        />

        {/* SalemxTapToPauseOverlay: above native video, below interactive controls. */}
        <Pressable
          accessibilityLabel={manuallyPaused ? "Play Reel" : "Pause Reel"}
          accessibilityRole="button"
          onPress={togglePlayback}
          style={StyleSheet.absoluteFill}
        />

        {!videoReady && active ? (
          <View pointerEvents="none" style={styles.loading}>
            <ActivityIndicator size="small" color="#FFFFFF" />
          </View>
        ) : null}

        {manuallyPaused && active ? (
          <View pointerEvents="none" style={styles.pauseIndicator}>
            <View style={styles.playCircle}>
              <Text style={styles.playIcon}>▶</Text>
            </View>
          </View>
        ) : null}
      </View>

      <View pointerEvents="none" style={styles.topShade} />
      <View pointerEvents="none" style={styles.bottomShade} />

      <View pointerEvents="box-none" style={styles.content}>
        <View pointerEvents="box-none" style={styles.details}>
          <Pressable
            disabled={!artist?.id}
            onPress={openArtist}
            style={({ pressed }) => [
              styles.creatorRow,
              pressed && styles.pressed,
            ]}
          >
            {avatar ? (
              <Image source={{ uri: avatar }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarFallbackText}>
                  {displayName.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}

            <Text numberOfLines={1} style={styles.creatorName}>
              {displayName}
            </Text>

            {artist?.id && artist.id !== ownArtistID ? (
              <Pressable
                accessibilityLabel={
                  item.viewer.followed_creator
                    ? `Unfollow ${displayName}`
                    : `Follow ${displayName}`
                }
                accessibilityRole="button"
                hitSlop={8}
                onPress={(event) => {
                  event.stopPropagation();
                  onFollowPress?.(item);
                }}
                style={({ pressed }) => [
                  styles.followButton,
                  item.viewer.followed_creator && styles.followingButton,
                  pressed && styles.followButtonPressed,
                ]}
              >
                <Text
                  style={[
                    styles.followButtonText,
                    item.viewer.followed_creator && styles.followingButtonText,
                  ]}
                >
                  {item.viewer.followed_creator ? "Following" : "Follow"}
                </Text>
              </Pressable>
            ) : null}

            {artist?.id ? <Text style={styles.artistArrow}>›</Text> : null}
          </Pressable>

          {item.reel.caption ? (
            <View pointerEvents="none">
              <Text numberOfLines={3} style={styles.caption}>
                {item.reel.caption}
              </Text>
            </View>
          ) : null}

          {item.music ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Play full song ${item.music.title}`}
              onPress={() => {
                /*
                 * Explicitly stop the Reel before handing playback
                 * to Salem-X's normal music player.
                 */
                if (active && screenFocused) {
                  setManuallyPaused(true);

                  try {
                    player.pause();
                  } catch {
                    // expo-video may release during navigation.
                  }
                }

                onMusicPress?.(item);
              }}
              style={({ pressed }) => [
                styles.musicPill,
                pressed && styles.musicPillPressed,
              ]}
            >
              <Ionicons name="musical-note" size={12} color="#FFFFFF" />

              <Text numberOfLines={1} style={styles.musicText}>
                {item.music.title} · {item.music.artist_name}
              </Text>

              <Ionicons
                name="play-circle-outline"
                size={15}
                color="rgba(255,255,255,0.86)"
              />
            </Pressable>
          ) : null}
        </View>

        <View pointerEvents="box-none" style={styles.actions}>
          <Pressable
            accessibilityLabel={item.viewer.liked ? "Unlike Reel" : "Like Reel"}
            accessibilityRole="button"
            onPress={() => onLikePress?.(item)}
            style={({ pressed }) => [
              styles.action,
              pressed && { opacity: 0.65 },
            ]}
          >
            <View style={styles.actionButton}>
              <Ionicons
                name={item.viewer.liked ? "thumbs-up" : "thumbs-up-outline"}
                size={21}
                color="#FFFFFF"
              />
            </View>
            <Text style={styles.actionCount}>
              {countLabel(item.reel.like_count)}
            </Text>
          </Pressable>

          <Pressable
            accessibilityLabel="Open Reel comments"
            accessibilityRole="button"
            onPress={() => onCommentPress?.(item)}
            style={({ pressed }) => [
              styles.action,
              pressed && { opacity: 0.65 },
            ]}
          >
            <View style={styles.actionButton}>
              <Ionicons name="chatbubble-outline" size={20} color="#FFFFFF" />
            </View>
            <Text style={styles.actionCount}>
              {countLabel(item.reel.comment_count)}
            </Text>
          </Pressable>

          <Pressable
            accessibilityLabel={
              item.viewer.saved ? "Remove saved Reel" : "Save Reel"
            }
            accessibilityRole="button"
            onPress={() => onSavePress?.(item)}
            style={({ pressed }) => [
              styles.action,
              pressed && { opacity: 0.65 },
            ]}
          >
            <View style={styles.actionButton}>
              <Ionicons
                name={item.viewer.saved ? "bookmark" : "bookmark-outline"}
                size={21}
                color="#FFFFFF"
              />
            </View>
            <Text style={styles.actionCount}>
              {countLabel(item.reel.save_count)}
            </Text>
          </Pressable>

          <Pressable
            accessibilityLabel="Share Reel"
            accessibilityRole="button"
            onPress={() => onSharePress?.(item)}
            style={({ pressed }) => [
              styles.action,
              pressed && { opacity: 0.65 },
            ]}
          >
            <View style={styles.actionButton}>
              <Ionicons name="arrow-redo-outline" size={20} color="#FFFFFF" />
            </View>
            <Text style={styles.actionCount}>
              {countLabel(item.reel.share_count)}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#000000",
  },

  videoRegion: {
    position: "absolute",
    top: "15%",
    bottom: "22%",
    left: 0,
    right: 0,
    backgroundColor: "#000000",
    overflow: "hidden",
  },

  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#000000",
  },

  pauseIndicator: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },

  playCircle: {
    width: 58,
    height: 58,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.52)",
  },

  playIcon: {
    marginLeft: 3,
    color: "#FFFFFF",
    fontSize: 22,
  },

  topShade: {
    position: "absolute",
    top: 0,
    right: 0,
    left: 0,
    height: "8%",
    backgroundColor: "rgba(0,0,0,0.18)",
  },

  bottomShade: {
    position: "absolute",
    right: 0,
    bottom: 0,
    left: 0,
    height: "13%",
    backgroundColor: "rgba(0,0,0,0.38)",
  },

  content: {
    position: "absolute",
    right: 14,
    bottom: "22%",
    left: 14,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12,
  },

  details: {
    flex: 1,
    minWidth: 0,
    paddingBottom: 4,
  },

  creatorRow: {
    alignSelf: "flex-start",
    maxWidth: "92%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  avatar: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  avatarFallback: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#818CF8",
  },

  avatarFallbackText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
  },

  creatorName: {
    flexShrink: 1,
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
  },

  artistArrow: {
    color: "#FFFFFF",
    fontSize: 20,
    lineHeight: 20,
  },

  followButton: {
    minHeight: 26,
    marginLeft: 2,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#818CF8",
  },

  followingButton: {
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: "rgba(0,0,0,0.32)",
  },

  followButtonText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "900",
  },

  followingButtonText: {
    color: "#FFFFFF",
  },

  followButtonPressed: {
    opacity: 0.68,
  },

  caption: {
    marginTop: 9,
    maxWidth: 290,
    color: "#FFFFFF",
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "500",
  },

  musicPill: {
    alignSelf: "flex-start",
    maxWidth: 280,
    marginTop: 10,
    minHeight: 30,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.46)",
  },

  musicPillPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.98 }],
  },

  musicText: {
    flexShrink: 1,
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },

  actions: {
    width: 48,
    alignItems: "center",
    gap: 13,
  },

  action: {
    minWidth: 52,
    alignItems: "center",
  },

  actionButton: {
    width: 42,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },

  actionCount: {
    marginTop: 0,
    color: "#FFFFFF",
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.75)",
    textShadowOffset: {
      width: 0,
      height: 1,
    },
    textShadowRadius: 2,
  },

  actionLabel: {
    marginTop: 3,
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "700",
  },

  pressed: {
    opacity: 0.7,
  },
});
