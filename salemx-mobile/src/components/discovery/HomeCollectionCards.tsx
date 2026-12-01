import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, radius, shadows, spacing } from "../../theme";

export const homeCollections = {
  releases: {
    title: "New releases",
    subtitle: "Singles, EPs and albums",
    symbol: "◎",
    accentColor: colors.accentTurquoise,
  },
  music: {
    title: "New music",
    subtitle: "Fresh tracks to discover",
    symbol: "♫",
    accentColor: colors.accentCyan,
  },
  trending: {
    title: "Trending now",
    subtitle: "What listeners are playing",
    symbol: "↗",
    accentColor: "#38BDF8",
  },
};
export type HomeCollection = keyof typeof homeCollections;

type Props = {
  onOpen: (collection: HomeCollection) => void;
  onLikedSongs: () => void;
  onPlaylists: () => void;
};

export function HomeCollectionCards({
  onOpen,
  onLikedSongs,
  onPlaylists,
}: Props) {
  const cards = [
    ...Object.entries(homeCollections).map(([key, value]) => ({
      ...value,
      key,
      onPress: () => onOpen(key as HomeCollection),
    })),
    {
      key: "playlists",
      title: "My Playlists",
      subtitle: "Create & enjoy your collections",
      symbol: "≡♫",
      accentColor: colors.accentCyan,
      onPress: onPlaylists,
    },
    {
      key: "liked",
      title: "Liked songs",
      subtitle: "Your personal favorites",
      symbol: "♥",
      accentColor: colors.accentTurquoise,
      onPress: onLikedSongs,
    },
  ];

  return (
    <View style={styles.grid}>
      {cards.map((card) => (
        <Pressable
          key={card.key}
          accessibilityRole="button"
          accessibilityLabel={card.title}
          accessibilityHint={card.subtitle}
          onPress={card.onPress}
          style={({ pressed }) => [
            styles.card,
            pressed && styles.pressed,
          ]}
        >
          <View style={styles.symbolBadge}>
            <Text
              accessible={false}
              style={[styles.symbol, { color: card.accentColor }]}
            >
              {card.symbol}
            </Text>
          </View>
          <View style={styles.copy}>
            <Text numberOfLines={1} style={styles.title}>
              {card.title}
            </Text>
            <Text numberOfLines={1} style={styles.subtitle}>
              {card.subtitle}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: spacing.md,
    marginBottom: spacing.lg,
  },
  card: {
    width: "48%",
    flexGrow: 1,
    height: 68,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.card,
    backgroundColor: colors.cardGraphite,
    borderWidth: 0,
    borderColor: "transparent",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    ...shadows.card,
  },
  symbolBadge: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphiteElevated,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
  },
  symbol: {
    fontSize: 16,
    fontWeight: "900",
    textAlign: "center",
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 13,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.98 }],
  },
});
