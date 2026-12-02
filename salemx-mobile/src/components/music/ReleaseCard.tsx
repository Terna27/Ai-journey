import { Pressable, StyleSheet, Text } from "react-native";

import type { SearchRelease } from "../../types/release";

import { colors, spacing } from "../../theme";
import { RELEASE_CARD_DEFAULT_WIDTH } from "../../utils/carouselLayout";

import { Artwork } from "./Artwork";

type ReleaseCardProps = {
  release: SearchRelease;
  width?: number;
  onPress?: () => void;
};

export function ReleaseCard({ release, width, onPress }: ReleaseCardProps) {
  const cardWidth =
    width !== undefined && width > 0 ? width : RELEASE_CARD_DEFAULT_WIDTH;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${release.title} by ${release.artist_name}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { width: cardWidth },
        pressed && styles.pressed,
      ]}
    >
      <Artwork
        uri={release.cover_image_url}
        label={`${release.title} cover`}
        size={cardWidth}
      />

      <Text numberOfLines={1} style={styles.title}>
        {release.title}
      </Text>

      <Text numberOfLines={1} style={styles.subtitle}>
        {release.artist_name}
      </Text>

      <Text style={styles.meta}>{release.release_type}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: 150,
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
