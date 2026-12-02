import { Pressable, StyleSheet, Text, View } from "react-native";

import type { MusicTrack } from "../../types/music";

import { colors, radius, shadows, spacing } from "../../theme";
import { formatDisplayLabel } from "../../utils/displayLabels";

import { Artwork } from "./Artwork";

type TrackCardProps = {
  track: MusicTrack;
  onPress?: () => void;
};

export function TrackCard({ track, onPress }: TrackCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${track.song_title} by ${track.artist_name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.artworkWrapper}>
        <Artwork
          uri={track.image_url}
          label={`${track.song_title} artwork`}
          size={136}
          radiusValue={radius.tile}
        />
        <View style={styles.playBadge}>
          <Text style={styles.playBadgeIcon}>▶</Text>
        </View>
      </View>

      <View style={styles.infoWrapper}>
        <Text numberOfLines={1} style={styles.title}>
          {track.song_title}
        </Text>

        <Text numberOfLines={1} style={styles.subtitle}>
          {track.artist_name}
        </Text>

        {track.genre ? (
          <View style={styles.genrePill}>
            <Text numberOfLines={1} style={styles.meta}>
              {formatDisplayLabel(track.genre)}
            </Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 156,
    backgroundColor: colors.cardGraphite,
    borderRadius: radius.card,
    borderWidth: 0,
    borderColor: "transparent",
    padding: 10,
    ...shadows.card,
  },

  artworkWrapper: {
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },

  playBadge: {
    position: "absolute",
    right: 6,
    bottom: 6,
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: "rgba(14, 16, 21, 0.8)",
    borderWidth: 1,
    borderColor: colors.accentTurquoise,
    alignItems: "center",
    justifyContent: "center",
  },

  playBadgeIcon: {
    color: colors.accentTurquoise,
    fontSize: 10,
    fontWeight: "900",
    marginLeft: 1,
  },

  infoWrapper: {
    marginTop: spacing.sm,
  },

  title: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: -0.2,
  },

  subtitle: {
    marginTop: 2,
    color: colors.textSecondary,
    fontSize: 11,
  },

  genrePill: {
    alignSelf: "flex-start",
    backgroundColor: colors.cardGraphiteElevated,
    borderRadius: radius.pill,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginTop: 4,
  },

  meta: {
    color: colors.accentCyan,
    fontSize: 9,
    fontWeight: "700",
    textTransform: "capitalize",
  },

  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.98 }],
  },
});
