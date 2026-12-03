import { Pressable, StyleSheet, Text, View } from "react-native";

import type { MusicTrack } from "../../types/music";

import { colors, radius, spacing } from "../../theme";

import { Artwork } from "./Artwork";

type TrackCardProps = {
  track: MusicTrack;
  onPress?: () => void;
  onMorePress?: () => void;
};

export function TrackCard({ track, onPress, onMorePress }: TrackCardProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${track.song_title} by ${track.artist_name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.artworkWrap}>
        <Artwork uri={track.image_url} label={`${track.song_title} artwork`} />
        {onMorePress ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`More options for ${track.song_title}`}
            hitSlop={8}
            onPress={(event) => {
              event.stopPropagation?.();
              onMorePress();
            }}
            style={({ pressed }) => [styles.moreBadge, pressed && styles.pressed]}
          >
            <Text style={styles.moreBadgeText}>•••</Text>
          </Pressable>
        ) : null}
      </View>

      <Text numberOfLines={1} style={styles.title}>
        {track.song_title}
      </Text>

      <Text numberOfLines={1} style={styles.subtitle}>
        {track.artist_name}
      </Text>

      {track.genre ? (
        <Text numberOfLines={1} style={styles.meta}>
          {track.genre}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 150,
  },

  artworkWrap: {
    position: "relative",
  },

  moreBadge: {
    position: "absolute",
    right: 6,
    top: 6,
    width: 28,
    height: 24,
    borderRadius: radius.pill,
    backgroundColor: "rgba(14, 16, 21, 0.82)",
    alignItems: "center",
    justifyContent: "center",
  },

  moreBadgeText: {
    color: colors.textPrimary,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
  },

  title: {
    marginTop: spacing.sm,
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "800",
  },

  subtitle: {
    marginTop: 3,
    color: colors.textSecondary,
    fontSize: 10,
  },

  meta: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 9,
    textTransform: "capitalize",
  },

  pressed: {
    opacity: 0.72,
  },
});
