import { Pressable, StyleSheet, Text, View } from "react-native";

import type { Podcast } from "../../types/podcast";
import { colors, radius, spacing } from "../../theme";
import { PodcastArtwork } from "./PodcastArtwork";

type Props = { podcast: Podcast; onPress: () => void };

export function PodcastCard({ podcast, onPress }: Props) {
  return (
    <Pressable
      accessibilityLabel={`Open ${podcast.title}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <PodcastArtwork
        uri={podcast.artwork_url}
        label={`${podcast.title} artwork`}
        size={92}
        radiusValue={radius.lg}
      />

      <View style={styles.copy}>
        <Text numberOfLines={2} style={styles.title}>
          {podcast.title}
        </Text>

        <View style={styles.meta}>
          {podcast.category ? (
            <Text numberOfLines={1} style={styles.category}>
              {podcast.category}
            </Text>
          ) : null}
          {podcast.is_explicit ? <Text style={styles.explicit}>E</Text> : null}
        </View>

        {podcast.description ? (
          <Text numberOfLines={2} style={styles.description}>
            {podcast.description}
          </Text>
        ) : null}
      </View>

      <Text style={styles.arrow}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  copy: { flex: 1, minWidth: 0 },
  title: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  meta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: 5,
  },
  category: { color: colors.primaryOrange, fontSize: 10, fontWeight: "800" },
  explicit: {
    paddingHorizontal: 4,
    borderRadius: 10,
    color: colors.background,
    backgroundColor: colors.textSecondary,
    fontSize: 9,
    fontWeight: "900",
  },
  description: {
    marginTop: spacing.sm,
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 16,
  },
  arrow: { color: colors.textMuted, fontSize: 26 },
  pressed: { opacity: 0.7 },
});
