import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import type { DiscoveryGenre } from "../../types/discovery";
import { getGenrePalette } from "../../utils/genrePalette";
import { formatDisplayLabel } from "../../utils/displayLabels";

type GenreCardProps = { genre: DiscoveryGenre; onPress?: () => void };

export function GenreCard({ genre, onPress }: GenreCardProps) {
  const { width } = useWindowDimensions();
  const palette = getGenrePalette(genre.name);
  const displayName = formatDisplayLabel(genre.name);
  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={`Browse ${displayName}, ${genre.track_count} ${genre.track_count === 1 ? "track" : "tracks"}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, width <= 480 && styles.smallCard, pressed && styles.pressed]}>
      <LinearGradient pointerEvents="none" colors={[palette.start, palette.end]}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View pointerEvents="none" style={[styles.corner, { backgroundColor: palette.accent }]} />
      <View style={styles.copy}>
        <Text numberOfLines={1} style={styles.name}>{displayName}</Text>
        <Text numberOfLines={1} style={styles.count}>
          {genre.track_count} {genre.track_count === 1 ? "track" : "tracks"}
        </Text>
      </View>
      <View pointerEvents="none" accessible={false} style={[styles.badge, { backgroundColor: palette.badge }]}>
        <Text accessible={false} style={styles.icon}>{palette.icon}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    position: "relative", overflow: "hidden", width: "100%", minHeight: 53,
    paddingVertical: 8, paddingLeft: 14, paddingRight: 50, justifyContent: "center",
    borderWidth: 0, borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4, borderRadius: 10,
  },
  smallCard: { minHeight: 46, paddingVertical: 7, paddingLeft: 11, paddingRight: 43 },
  corner: {
    position: "absolute", top: -31, right: -24, width: 82, height: 70,
    borderRadius: 10, opacity: 0.34, transform: [{ rotate: "28deg" }],
  },
  copy: { minWidth: 0 },
  name: { color: "#FFFFFF", fontSize: 14, lineHeight: 17, fontWeight: "900" },
  count: { marginTop: 2, color: "rgba(255,255,255,0.72)", fontSize: 9, lineHeight: 11, fontWeight: "600" },
  badge: {
    position: "absolute", top: "50%", marginTop: -14.5, right: 12, width: 29, height: 29,
    alignItems: "center", justifyContent: "center", borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4, borderRadius: 10, transform: [{ rotate: "7deg" }],
  },
  icon: { color: "#FFFFFF", fontSize: 15, fontWeight: "900" },
  pressed: { opacity: 0.8 },
});
