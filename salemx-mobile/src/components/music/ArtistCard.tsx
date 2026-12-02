import { Image, Pressable, StyleSheet, Text, View } from "react-native";

import type { SearchArtist } from "../../types/artist";

import { colors, radius, shadows, spacing } from "../../theme";
import {
  ARTIST_CARD_DEFAULT_WIDTH,
  ARTIST_CARD_HORIZONTAL_PADDING,
  computeArtistRingSize,
} from "../../utils/carouselLayout";

type ArtistCardProps = {
  artist: SearchArtist;
  width?: number;
  onPress?: () => void;
};

export function ArtistCard({ artist, width, onPress }: ArtistCardProps) {
  const initial = artist.name.trim().charAt(0).toUpperCase() || "A";
  const cardWidth =
    width !== undefined && width > 0 ? width : ARTIST_CARD_DEFAULT_WIDTH;
  const ringSize = computeArtistRingSize(cardWidth);
  const fallbackFontSize = Math.max(20, Math.round(ringSize * (26 / 90)));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open artist ${artist.name}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { width: cardWidth },
        pressed && styles.pressed,
      ]}
    >
      <View
        style={[
          styles.imageRing,
          { width: ringSize, height: ringSize },
        ]}
      >
        {artist.profile_image_url ? (
          <Image
            accessibilityLabel={`${artist.name} profile`}
            source={{
              uri: artist.profile_image_url,
            }}
            resizeMode="cover"
            style={styles.image}
          />
        ) : (
          <View style={[styles.image, styles.fallback]}>
            <Text style={[styles.fallbackText, { fontSize: fallbackFontSize }]}>
              {initial}
            </Text>
          </View>
        )}
      </View>

      <Text numberOfLines={1} style={styles.name}>
        {artist.name}
      </Text>

      <View style={styles.labelPill}>
        <Text style={styles.label}>Artist</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    width: ARTIST_CARD_DEFAULT_WIDTH,
    backgroundColor: colors.cardGraphite,
    borderRadius: radius.card,
    borderWidth: 0,
    borderColor: "transparent",
    paddingVertical: 12,
    paddingHorizontal: ARTIST_CARD_HORIZONTAL_PADDING,
    alignItems: "center",
    ...shadows.card,
  },

  imageRing: {
    width: 90,
    height: 90,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.accentTurquoise,
    padding: 2,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: colors.accentTurquoise,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },

  image: {
    width: "100%",
    height: "100%",
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphiteElevated,
  },

  fallback: {
    alignItems: "center",
    justifyContent: "center",
  },

  fallbackText: {
    color: colors.accentTurquoise,
    fontSize: 26,
    fontWeight: "900",
  },

  name: {
    width: "100%",
    marginTop: spacing.sm,
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "800",
    textAlign: "center",
  },

  labelPill: {
    backgroundColor: colors.cardGraphiteElevated,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginTop: 4,
  },

  label: {
    color: colors.accentCyan,
    fontSize: 9,
    fontWeight: "700",
  },

  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }],
  },
});
