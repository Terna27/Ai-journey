import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { usePlayback } from "../../context/PlaybackContext";
import { usePlayTrackQueue } from "../../hooks/usePlayTrackQueue";
import type { RootStackParamList } from "../../navigation/types";
import { colors, radius, shadows, spacing } from "../../theme";
import type { MusicTrack } from "../../types/music";
import { formatRemainingAdTime } from "../../utils/musicAudioAds";
import { Artwork } from "../music/Artwork";
import { PodcastArtwork } from "../podcast/PodcastArtwork";

type FeaturedMusicCardProps = {
  featuredTrack?: MusicTrack | null;
  queue?: MusicTrack[];
};

function formatTime(totalSeconds: number): string {
  if (!totalSeconds || isNaN(totalSeconds) || totalSeconds < 0) return "0:00";
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.floor(totalSeconds % 60);
  return `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
}

export function FeaturedMusicCard({
  featuredTrack,
  queue = [],
}: FeaturedMusicCardProps) {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const {
    currentTrack,
    currentEpisode,
    currentPodcast,
    playableKind,
    activeAd,
    isPlaying,
    isBuffering,
    playbackError,
    progress,
    positionSeconds,
    durationSeconds,
    togglePlayPause,
    next,
    previous,
    hasPrevious,
    hasNext,
  } = usePlayback();

  const playQueue = usePlayTrackQueue();

  // Active track from playback engine takes priority, otherwise premier discovery track
  const hasActivePlayback = Boolean(currentTrack || currentEpisode);

  const displayTrack = hasActivePlayback ? currentTrack : featuredTrack;
  const displayEpisode = hasActivePlayback ? currentEpisode : null;

  if (!displayTrack && !displayEpisode) {
    return null;
  }

  const isAd = Boolean(activeAd);
  const title = isAd
    ? (activeAd?.ad.name || "Sponsored Audio")
    : playableKind === "podcast" && displayEpisode
      ? displayEpisode.title
      : (displayTrack?.song_title ?? "Featured track");

  const artist = isAd
    ? `Advertisement · ${activeAd?.ad.advertiser_name || "Salem-X"}`
    : playableKind === "podcast" && currentPodcast
      ? currentPodcast.title
      : (displayTrack?.artist_name ?? "Salem-X Music");

  const artworkUri = isAd
    ? null
    : playableKind === "podcast" && displayEpisode
      ? displayEpisode.artwork_url || currentPodcast?.artwork_url
      : displayTrack?.image_url;

  const currentDuration =
    hasActivePlayback && durationSeconds > 0
      ? durationSeconds
      : 210;

  const currentPosition = hasActivePlayback ? positionSeconds : 0;
  const progressRatio = Math.max(
    0,
    Math.min(1, hasActivePlayback ? progress : 0),
  );

  const elapsedText = formatTime(currentPosition);
  const remainingText = isAd
    ? activeAd?.isLoading
      ? "Loading…"
      : `-${formatRemainingAdTime(activeAd?.remainingSeconds ?? 0)}`
    : `-${formatTime(Math.max(0, currentDuration - currentPosition))}`;

  const handleCardPress = () => {
    if (hasActivePlayback) {
      navigation.navigate("NowPlaying");
    } else if (displayTrack) {
      playQueue({
        track: displayTrack,
        queue: queue.length > 0 ? queue : [displayTrack],
        source: {
          type: "home",
          id: "featured-spotlight",
          title: "Featured Spotlight",
        },
      });
      navigation.navigate("NowPlaying");
    }
  };

  const handlePlayPause = () => {
    if (hasActivePlayback) {
      togglePlayPause();
    } else if (displayTrack) {
      playQueue({
        track: displayTrack,
        queue: queue.length > 0 ? queue : [displayTrack],
        source: {
          type: "home",
          id: "featured-spotlight",
          title: "Featured Spotlight",
        },
      });
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Featured music card: ${title} by ${artist}`}
      onPress={handleCardPress}
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
    >
      <View style={styles.cardHeader}>
        {/* Left Artwork */}
        <View style={styles.artworkContainer}>
          {playableKind === "podcast" ? (
            <PodcastArtwork
              uri={artworkUri}
              label={title}
              size={84}
              radiusValue={radius.tile}
            />
          ) : (
            <Artwork
              uri={artworkUri}
              label={title}
              size={84}
              radiusValue={radius.tile}
            />
          )}
        </View>

        {/* Right Info and Controls */}
        <View style={styles.infoColumn}>
          {/* Title Row with Earbuds / Audio Pill */}
          <View style={styles.titleRow}>
            <View style={styles.titleTextContainer}>
              <Text numberOfLines={1} style={styles.title}>
                {title}
              </Text>
              <Text numberOfLines={1} style={styles.artist}>
                {artist}
              </Text>
            </View>

            {/* Elevated Earbuds / Audio Badge */}
            <View
              style={styles.deviceBadge}
              accessibilityLabel="Audio streaming badge"
            >
              <Text style={styles.deviceIcon}>🎧</Text>
            </View>
          </View>

          {/* Controls Row */}
          <View style={styles.controlsRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Previous track"
              hitSlop={12}
              onPress={(e) => {
                e.stopPropagation();
                if (hasActivePlayback && hasPrevious) {
                  previous();
                }
              }}
              style={({ pressed }) => [
                styles.skipButton,
                pressed && styles.controlPressed,
              ]}
            >
              <Text style={styles.skipIcon}>◄◄</Text>
            </Pressable>

            {/* Main Play/Pause Button */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isPlaying ? "Pause music" : "Play music"}
              hitSlop={8}
              onPress={(e) => {
                e.stopPropagation();
                handlePlayPause();
              }}
              style={({ pressed }) => [
                styles.playButton,
                pressed && styles.playPressed,
              ]}
            >
              {isBuffering ? (
                <ActivityIndicator size="small" color={colors.accentTurquoise} />
              ) : (
                <Text style={styles.playIcon}>
                  {isPlaying ? "❚❚" : "▶"}
                </Text>
              )}
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next track"
              hitSlop={12}
              onPress={(e) => {
                e.stopPropagation();
                if (hasActivePlayback && hasNext) {
                  next();
                }
              }}
              style={({ pressed }) => [
                styles.skipButton,
                pressed && styles.controlPressed,
              ]}
            >
              <Text style={styles.skipIcon}>►►</Text>
            </Pressable>
          </View>

          {/* Progress Bar & Timestamps */}
          <View style={styles.progressContainer}>
            <View style={styles.progressBarTrack}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${progressRatio * 100}%` },
                ]}
              />
            </View>

            <View style={styles.timestampRow}>
              <Text style={styles.timestampText}>{elapsedText}</Text>
              <Text style={styles.timestampText}>{remainingText}</Text>
            </View>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.cardGraphite,
    borderRadius: radius.featured,
    borderWidth: 0,
    borderColor: "transparent",
    padding: spacing.md,
    marginBottom: spacing.lg,
    ...shadows.cardElevated,
  },

  pressed: {
    opacity: 0.94,
    transform: [{ scale: 0.995 }],
  },

  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
  },

  artworkContainer: {
    borderRadius: radius.tile,
    overflow: "hidden",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 6,
  },

  infoColumn: {
    flex: 1,
    marginLeft: spacing.md,
    justifyContent: "space-between",
  },

  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },

  titleTextContainer: {
    flex: 1,
    marginRight: spacing.sm,
  },

  title: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.3,
  },

  artist: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "500",
  },

  deviceBadge: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphiteElevated,
    borderWidth: 1,
    borderColor: colors.cardBorderTurquoise,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.accentTurquoise,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },

  deviceIcon: {
    fontSize: 14,
  },

  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
    marginTop: 10,
    marginBottom: 6,
  },

  skipButton: {
    padding: 6,
    alignItems: "center",
    justifyContent: "center",
  },

  skipIcon: {
    color: colors.accentCyan,
    fontSize: 14,
    fontWeight: "800",
    opacity: 0.85,
  },

  playButton: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphiteElevated,
    borderWidth: 1.5,
    borderColor: colors.accentTurquoise,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.accentTurquoise,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 5,
  },

  playIcon: {
    color: colors.accentTurquoise,
    fontSize: 13,
    fontWeight: "900",
    marginLeft: 1.5,
  },

  controlPressed: {
    opacity: 0.6,
  },

  playPressed: {
    opacity: 0.75,
    transform: [{ scale: 0.94 }],
  },

  progressContainer: {
    marginTop: 4,
  },

  progressBarTrack: {
    height: 3,
    backgroundColor: "rgba(255, 255, 255, 0.10)",
    borderRadius: 2,
    overflow: "hidden",
  },

  progressBarFill: {
    height: "100%",
    backgroundColor: colors.accentTurquoise,
    borderRadius: 2,
  },

  timestampRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
  },

  timestampText: {
    color: colors.textMuted,
    fontSize: 9.5,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
});
