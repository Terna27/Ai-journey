import { LinearGradient } from "expo-linear-gradient";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { DiscoveryGenre } from "../../types/discovery";
import { colors, radius, spacing } from "../../theme";

type GenreCardProps = {
  genre: DiscoveryGenre;
  onPress?: () => void;
};

type GenreStyle = {
  gradient: readonly [string, string];
  accent: string;
  iconBackground: string;
  icon: string;
};

const fallbackStyles: readonly GenreStyle[] = [
  {
    gradient: ["#5B21B6", "#312E81"],
    accent: "#C4B5FD",
    iconBackground: "#7C3AED",
    icon: "♫",
  },
  {
    gradient: ["#0F766E", "#134E4A"],
    accent: "#5EEAD4",
    iconBackground: "#0D9488",
    icon: "♪",
  },
  {
    gradient: ["#BE123C", "#7F1D1D"],
    accent: "#FDA4AF",
    iconBackground: "#E11D48",
    icon: "◆",
  },
  {
    gradient: ["#B45309", "#78350F"],
    accent: "#FCD34D",
    iconBackground: "#D97706",
    icon: "✦",
  },
] as const;

const genreStyles: Record<string, GenreStyle> = {
  afrobeats: {
    gradient: ["#E85D04", "#9D0208"],
    accent: "#FFD166",
    iconBackground: "#FF9F1C",
    icon: "✦",
  },
  amapiano: {
    gradient: ["#6D28D9", "#312E81"],
    accent: "#C4B5FD",
    iconBackground: "#8B5CF6",
    icon: "♬",
  },
  blues: {
    gradient: ["#1D4ED8", "#172554"],
    accent: "#93C5FD",
    iconBackground: "#2563EB",
    icon: "♪",
  },
  classical: {
    gradient: ["#7C2D12", "#431407"],
    accent: "#FED7AA",
    iconBackground: "#C2410C",
    icon: "𝄞",
  },
  country: {
    gradient: ["#A16207", "#713F12"],
    accent: "#FDE68A",
    iconBackground: "#CA8A04",
    icon: "★",
  },
  dancehall: {
    gradient: ["#15803D", "#14532D"],
    accent: "#FDE047",
    iconBackground: "#22C55E",
    icon: "⚡",
  },
  electronic: {
    gradient: ["#0E7490", "#164E63"],
    accent: "#67E8F9",
    iconBackground: "#0891B2",
    icon: "◈",
  },
  folk: {
    gradient: ["#92400E", "#451A03"],
    accent: "#FBBF24",
    iconBackground: "#B45309",
    icon: "◇",
  },
  gospel: {
    gradient: ["#BE185D", "#831843"],
    accent: "#FBCFE8",
    iconBackground: "#DB2777",
    icon: "✧",
  },
  highlife: {
    gradient: ["#047857", "#064E3B"],
    accent: "#6EE7B7",
    iconBackground: "#059669",
    icon: "☀",
  },
  "hip hop": {
    gradient: ["#7E22CE", "#3B0764"],
    accent: "#E879F9",
    iconBackground: "#A855F7",
    icon: "▰",
  },
  jazz: {
    gradient: ["#4338CA", "#1E1B4B"],
    accent: "#A5B4FC",
    iconBackground: "#4F46E5",
    icon: "♩",
  },
  pop: {
    gradient: ["#DB2777", "#9D174D"],
    accent: "#F9A8D4",
    iconBackground: "#EC4899",
    icon: "★",
  },
  rap: {
    gradient: ["#334155", "#0F172A"],
    accent: "#94A3B8",
    iconBackground: "#475569",
    icon: "▰",
  },
  reggae: {
    gradient: ["#15803D", "#854D0E"],
    accent: "#FACC15",
    iconBackground: "#16A34A",
    icon: "☀",
  },
  rock: {
    gradient: ["#B91C1C", "#450A0A"],
    accent: "#FCA5A5",
    iconBackground: "#DC2626",
    icon: "⚡",
  },
  soul: {
    gradient: ["#C2410C", "#7C2D12"],
    accent: "#FDBA74",
    iconBackground: "#EA580C",
    icon: "♥",
  },
};

function normalizeGenre(value: string) {
  return value.trim().toLowerCase().replace(/[-_]+/g, " ").replace(/\s+/g, " ");
}

function getGenreStyle(name: string): GenreStyle {
  const normalized = normalizeGenre(name);
  const exactStyle = genreStyles[normalized];

  if (exactStyle) {
    return exactStyle;
  }

  if (normalized.includes("r&b") || normalized.includes("rnb")) {
    return {
      gradient: ["#9333EA", "#581C87"],
      accent: "#D8B4FE",
      iconBackground: "#A855F7",
      icon: "♥",
    };
  }

  let hash = 0;
  for (const character of normalized) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }

  return fallbackStyles[hash % fallbackStyles.length];
}

export function GenreCard({ genre, onPress }: GenreCardProps) {
  const genreStyle = getGenreStyle(genre.name);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Browse ${genre.name}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <LinearGradient
        colors={genreStyle.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradient}
      >
        <View
          style={[styles.cornerShape, { backgroundColor: genreStyle.accent }]}
        />

        <View
          style={[
            styles.iconBadge,
            { backgroundColor: genreStyle.iconBackground },
          ]}
        >
          <Text style={styles.icon}>{genreStyle.icon}</Text>
        </View>

        <View style={styles.copy}>
          <Text numberOfLines={1} style={styles.name}>
            {genre.name}
          </Text>
          <Text style={styles.count}>
            {genre.track_count === 1
              ? "1 track"
              : `${genre.track_count} tracks`}
          </Text>
        </View>
      </LinearGradient>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: "center",
    width: "85%",
    minHeight: 71,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.lg,
  },
  gradient: {
    minHeight: 69,
    position: "relative",
    overflow: "hidden",
    justifyContent: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  cornerShape: {
    position: "absolute",
    top: -28,
    right: -22,
    width: 76,
    height: 64,
    borderRadius: radius.xl,
    opacity: 0.34,
    transform: [{ rotate: "28deg" }],
  },
  iconBadge: {
    position: "absolute",
    top: 19,
    right: 12,
    width: 30,
    height: 30,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.24)",
    borderRadius: radius.md,
    transform: [{ rotate: "7deg" }],
  },
  icon: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900",
    transform: [{ rotate: "-7deg" }],
  },
  copy: { maxWidth: "78%" },
  name: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900",
    letterSpacing: -0.2,
  },
  count: {
    marginTop: spacing.xs,
    color: "rgba(255,255,255,0.72)",
    fontSize: 9,
    fontWeight: "600",
  },
  pressed: { opacity: 0.78, transform: [{ scale: 0.98 }] },
});
