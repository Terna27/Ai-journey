import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { PlaybackQueue } from "./PlaybackQueue";
import { Artwork } from "../music/Artwork";
import { PodcastArtwork } from "../podcast/PodcastArtwork";
import { usePlayback } from "../../context/PlaybackContext";
import { colors, radius, spacing } from "../../theme";

type Props = {
  onPress?: () => void;
};

export function MiniPlayer({ onPress }: Props) {
  const {
    currentTrack,
    currentPodcast,
    currentEpisode,
    playableKind,
    isPlaying,
    isBuffering,
    playbackError,
    progress,
    togglePlayPause,
    retry,
  } = usePlayback();

  if (!currentTrack && !currentEpisode) {
    return null;
  }

  const title =
    playableKind === "podcast"
      ? (currentEpisode?.title ?? "Podcast episode")
      : (currentTrack?.song_title ?? "Track");
  const subtitle =
    playableKind === "podcast"
      ? (currentPodcast?.title ?? "Salem-X Podcast")
      : (currentTrack?.artist_name ?? "Salem-X");
  const artworkURL =
    playableKind === "podcast"
      ? currentEpisode?.artwork_url || currentPodcast?.artwork_url
      : currentTrack?.image_url;

  const progressPercent = Math.max(0, Math.min(1, progress)) * 100;

  return (
    <View style={styles.container}>
      <View style={styles.progressTrack}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${progressPercent}%`,
            },
          ]}
        />
      </View>

      <View style={styles.content}>
        <Pressable
          accessibilityLabel={`Open Now Playing for ${title} by ${subtitle}`}
          accessibilityRole="button"
          disabled={!onPress}
          onPress={onPress}
          style={({ pressed }) => [
            styles.trackButton,
            pressed && onPress && styles.pressed,
          ]}
        >
          {playableKind === "podcast" ? (
            <PodcastArtwork label={title} size={46} uri={artworkURL} />
          ) : (
            <Artwork label={title} size={46} uri={artworkURL} />
          )}

          <View style={styles.metadata}>
            <Text numberOfLines={1} style={styles.title}>
              {title}
            </Text>

            <Text
              numberOfLines={1}
              style={[styles.artist, playbackError && styles.errorText]}
            >
              {playbackError ? "Playback unavailable" : subtitle}
            </Text>
          </View>
        </Pressable>

        {playbackError ? (
          <Pressable
            accessibilityLabel="Retry playback"
            accessibilityRole="button"
            hitSlop={10}
            onPress={retry}
            style={({ pressed }) => [
              styles.controlButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.controlIcon}>↻</Text>
          </Pressable>
        ) : isBuffering ? (
          <View
            accessibilityLabel="Buffering"
            accessibilityRole="progressbar"
            style={styles.controlButton}
          >
            <ActivityIndicator size="small" color={colors.primaryOrange} />
          </View>
        ) : (
          <Pressable
            accessibilityLabel={isPlaying ? "Pause" : "Play"}
            accessibilityRole="button"
            hitSlop={10}
            onPress={togglePlayPause}
            style={({ pressed }) => [
              styles.controlButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.controlIcon}>{isPlaying ? "Ⅱ" : "▶"}</Text>
          </Pressable>
        )}
        {playableKind === "music" && <PlaybackQueue compact />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.nightshade,
    borderRadius: 0,
    shadowOpacity: 0,
    elevation: 0,
    borderTopWidth: 0,
    borderTopColor: "transparent",
  },

  progressTrack: {
    height: 2,
    backgroundColor: colors.border,
    overflow: "hidden",
  },

  progressFill: {
    height: "100%",
    backgroundColor: colors.primaryOrange,
  },

  content: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },

  trackButton: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
  },

  metadata: {
    flex: 1,
    minWidth: 0,
    marginLeft: spacing.md,
  },

  title: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "700",
  },

  artist: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 12,
  },

  errorText: {
    color: colors.error,
  },

  controlButton: {
    width: 48,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    marginLeft: spacing.sm,
  },

  controlIcon: {
    color: colors.textPrimary,
    fontSize: 22,
    fontWeight: "800",
  },

  pressed: {
    opacity: 0.62,
  },
});
