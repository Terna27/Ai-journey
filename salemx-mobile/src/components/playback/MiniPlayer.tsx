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
            style={[styles.controlButton, styles.playButtonCircle]}
          >
            <ActivityIndicator size="small" color={colors.accentTurquoise} />
          </View>
        ) : (
          <Pressable
            accessibilityLabel={isPlaying ? "Pause" : "Play"}
            accessibilityRole="button"
            hitSlop={10}
            onPress={togglePlayPause}
            style={({ pressed }) => [
              styles.controlButton,
              styles.playButtonCircle,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.playIcon}>{isPlaying ? "❚❚" : "▶"}</Text>
          </Pressable>
        )}
        {playableKind === "music" && <PlaybackQueue compact />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.cardGraphiteElevated,
    borderRadius: radius.card,
    borderWidth: 0,
    borderColor: "transparent",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.65,
    shadowRadius: 20,
    elevation: 14,
    overflow: "hidden",
  },

  progressTrack: {
    height: 2.5,
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    overflow: "hidden",
  },

  progressFill: {
    height: "100%",
    backgroundColor: colors.accentTurquoise,
  },

  content: {
    minHeight: 60,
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
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: -0.2,
  },

  artist: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 11,
  },

  errorText: {
    color: colors.error,
  },

  controlButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    marginLeft: spacing.xs,
  },

  playButtonCircle: {
    backgroundColor: colors.accentTurquoise,
    shadowColor: colors.accentTurquoise,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },

  playIcon: {
    color: colors.darkCharcoal,
    fontSize: 14,
    fontWeight: "900",
    marginLeft: 1,
  },

  controlIcon: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: "800",
  },

  pressed: {
    opacity: 0.75,
    transform: [{ scale: 0.95 }],
  },
});
