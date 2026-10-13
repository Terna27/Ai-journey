import { Pressable, StyleSheet, Text, View } from "react-native";
import { radius, spacing } from "../../theme";

export const homeCollections = {
  releases: { title: "New releases", subtitle: "Singles, EPs and albums", symbol: "◎", color: "#174D41" },
  music: { title: "New music", subtitle: "Fresh tracks to discover", symbol: "♫", color: "#784021" },
  trending: { title: "Trending now", subtitle: "What listeners are playing", symbol: "↗", color: "#254D70" },
};
export type HomeCollection = keyof typeof homeCollections;

type Props = {
  onOpen: (collection: HomeCollection) => void;
  onLikedSongs: () => void;
  onPlaylists: () => void;
};

export function HomeCollectionCards({ onOpen, onLikedSongs, onPlaylists }: Props) {
  const cards = [
    ...Object.entries(homeCollections).map(([key, value]) => ({
      ...value, key, onPress: () => onOpen(key as HomeCollection),
    })),
    { key: "playlists", title: "My Playlists", subtitle: "Create and enjoy your collections", symbol: "≡♫", color: "#312E81", onPress: onPlaylists },
    { key: "liked", title: "Liked songs", subtitle: "Your personal favorites", symbol: "♥", color: "#713443", onPress: onLikedSongs },
  ];

  return (
    <View style={styles.grid}>
      {cards.map(card => (
        <Pressable key={card.key} accessibilityRole="button"
          accessibilityLabel={card.title} accessibilityHint={card.subtitle}
          onPress={card.onPress}
          style={({ pressed }) => [styles.card, { backgroundColor: card.color }, pressed && styles.pressed]}>
          <Text accessible={false} style={styles.symbol}>{card.symbol}</Text>
          <View style={styles.copy}>
            <Text numberOfLines={1} style={styles.title}>{card.title}</Text>
            <Text numberOfLines={2} style={styles.subtitle}>{card.subtitle}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: spacing.xl },
  card: { width: "48%", flexGrow: 1, height: 74, padding: 10, borderRadius: radius.xl, flexDirection: "row", alignItems: "center", gap: 8 },
  symbol: { color: "#FFFFFF", fontSize: 22, width: 24, textAlign: "center" },
  copy: { flex: 1, minWidth: 0 },
  title: { color: "#FFFFFF", fontSize: 14, lineHeight: 18, fontWeight: "800" },
  subtitle: { color: "#F0F3F2", fontSize: 10, lineHeight: 13, marginTop: 3 },
  pressed: { opacity: 0.75 },
});
