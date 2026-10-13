import { Pressable, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { Screen } from "../components/layout/Screen";
import type { RootStackParamList } from "../navigation/types";
import { colors, radius, spacing } from "../theme";

const sections = [
 {symbol:"?",title:"Music trivia",subtitle:"Guess songs and challenge friends",route:"MusicTrivia" as const},
 {symbol:"🔔",title:"Artist alerts",subtitle:"New releases and live broadcasts",route:"ArtistAlerts" as const},
 {symbol:"◷",title:"Listening recap",subtitle:"Your month in music",route:"ListeningRecap" as const},
  { symbol: "♫", title: "Listening parties", subtitle: "Listen together with friends", route: "ListeningParties" as const },
  {
    symbol: "♥",
    title: "Liked songs",
    subtitle: "Music you saved",
    route: "LikedSongs" as const,
  },
  {
    symbol: "≡",
    title: "Playlists",
    subtitle: "Your collections",
    route: "Playlists" as const,
  },
  {
    symbol: "↺",
    title: "Recently played",
    subtitle: "Continue listening",
    route: "RecentlyPlayed" as const,
  },
  {
    symbol: "◉",
    title: "Podcast history",
    subtitle: "Episodes and listening progress",
    route: "PodcastHistory" as const,
  },
];

export function LibraryScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  return (
    <Screen>
      <Text style={styles.eyebrow}>YOUR MUSIC</Text>

      <Text style={styles.title}>Library</Text>

      <Text style={styles.subtitle}>
        Everything you save, follow and listen to.
      </Text>

      <View style={styles.list}>
        {sections.map((item) => (
          <Pressable
            key={item.title}
            accessibilityRole="button"
            accessibilityLabel={item.title}
            disabled={!item.route}
            onPress={() => {
              if (item.route) {
                navigation.navigate(item.route);
              }
            }}
            style={({ pressed }) => [
              styles.row,
              !item.route && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.iconBox}>
              <Text style={styles.icon}>{item.symbol}</Text>
            </View>

            <View style={styles.copy}>
              <Text style={styles.rowTitle}>{item.title}</Text>

              <Text style={styles.rowSubtitle}>{item.subtitle}</Text>
            </View>

            <Text style={styles.arrow}>›</Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  eyebrow: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.4,
  },

  title: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 30,
    fontWeight: "900",
    letterSpacing: -0.8,
  },

  subtitle: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 11,
  },

  list: {
    gap: spacing.sm,
    marginTop: spacing.xxxl,
  },

  row: {
    minHeight: 74,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },

  iconBox: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: "rgba(129,140,248,0.10)",
  },

  icon: {
    color: colors.primaryOrange,
    fontSize: 18,
    fontWeight: "800",
  },

  copy: {
    flex: 1,
  },

  rowTitle: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "800",
  },

  rowSubtitle: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 10,
  },

  arrow: {
    color: colors.textMuted,
    fontSize: 24,
  },

  pressed: {
    opacity: 0.72,
  },

  disabled: {
    opacity: 0.5,
  },
});
