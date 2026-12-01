import { useCallback, useState } from "react";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  AppState,
} from "react-native";
import { getMonthlyPodcasts, type MonthlyPodcast } from "../../api/podcasts";
import type { RootStackParamList } from "../../navigation/types";
import { colors, radius, shadows, spacing } from "../../theme";

export function HomePodcastSpotlight() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [items, setItems] = useState<MonthlyPodcast[]>([]);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const load = async () => {
        try {
          const next = await getMonthlyPodcasts();
          if (active) {
            setItems(next.slice(0, 10));
            setIndex((value) =>
              next.length ? value % Math.min(next.length, 10) : 0,
            );
            setError(false);
          }
        } catch {
          if (active) setError(true);
        } finally {
          if (active) setLoading(false);
        }
      };
      void load();
      const rotate = setInterval(() => {
        if (AppState.currentState === "active")
          setIndex((value) => value + 1);
      }, 6000);
      const refresh = setInterval(() => {
        if (AppState.currentState === "active") void load();
      }, 60000);
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") void load();
      });
      return () => {
        active = false;
        clearInterval(rotate);
        clearInterval(refresh);
        subscription.remove();
      };
    }, [attempt]),
  );

  const item = items.length ? items[index % items.length] : null;

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.heading}>Podcasts Spotlight</Text>
          <Text style={styles.subheading}>Most visited this month</Text>
        </View>
        <Text style={styles.headerBadge}>🎙 Live & Episodic</Text>
      </View>

      {item ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${item.podcast.title}`}
            onPress={() =>
              navigation.navigate("PodcastDetails", {
                slug: item.podcast.slug,
              })
            }
            style={({ pressed }) => [
              styles.card,
              pressed && styles.pressed,
            ]}
          >
            {item.podcast.artwork_url ? (
              <Image
                source={{ uri: item.podcast.artwork_url }}
                style={styles.image}
                resizeMode="cover"
              />
            ) : (
              <View style={styles.imageFallback}>
                <Text style={styles.fallbackIcon}>♫</Text>
              </View>
            )}

            <View style={styles.content}>
              <View style={styles.badgeRow}>
                <View style={styles.rankBadge}>
                  <Text style={styles.rankBadgeText}>
                    #{(index % items.length) + 1} ·{" "}
                    {item.monthly_visits.toLocaleString()} visits
                  </Text>
                </View>

                {item.podcast.category ? (
                  <View style={styles.categoryBadge}>
                    <Text style={styles.categoryBadgeText}>
                      {item.podcast.category}
                    </Text>
                  </View>
                ) : null}
              </View>

              <Text numberOfLines={2} style={styles.title}>
                {item.podcast.title}
              </Text>

              <Text numberOfLines={2} style={styles.description}>
                {item.podcast.description}
              </Text>
            </View>
          </Pressable>

          <View style={styles.dotsRow}>
            {items.map((entry, i) => {
              const active = i === index % items.length;
              return (
                <Pressable
                  key={entry.podcast.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Show podcast ${i + 1}`}
                  onPress={() => setIndex(i)}
                  hitSlop={8}
                  style={styles.dotTouch}
                >
                  <View
                    style={[
                      styles.dot,
                      active ? styles.dotActive : styles.dotInactive,
                    ]}
                  />
                </Pressable>
              );
            })}
          </View>
        </>
      ) : (
        <View style={styles.placeholderCard}>
          <Text style={styles.placeholderText}>
            {loading
              ? "Loading podcasts…"
              : error
                ? "Podcasts could not be loaded."
                : "Published podcasts will appear here."}
          </Text>
        </View>
      )}

      {error ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAttempt((v) => v + 1)}
          style={styles.retryButton}
        >
          <Text style={styles.retryText}>Retry podcasts</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: spacing.xl,
  },

  headerRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginBottom: spacing.md,
  },

  heading: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: -0.3,
  },

  subheading: {
    color: colors.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },

  headerBadge: {
    color: colors.accentTurquoise,
    fontSize: 11,
    fontWeight: "800",
  },

  card: {
    backgroundColor: colors.cardGraphite,
    borderRadius: radius.card,
    borderWidth: 0,
    borderColor: "transparent",
    overflow: "hidden",
    ...shadows.cardElevated,
  },

  image: {
    width: "100%",
    height: 190,
  },

  imageFallback: {
    height: 150,
    backgroundColor: colors.cardGraphiteElevated,
    alignItems: "center",
    justifyContent: "center",
  },

  fallbackIcon: {
    color: colors.accentTurquoise,
    fontSize: 48,
  },

  content: {
    padding: spacing.lg,
    gap: 8,
  },

  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },

  rankBadge: {
    backgroundColor: "rgba(0, 242, 254, 0.12)",
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: "rgba(0, 242, 254, 0.25)",
  },

  rankBadgeText: {
    color: colors.accentTurquoise,
    fontSize: 11,
    fontWeight: "800",
  },

  categoryBadge: {
    backgroundColor: colors.cardGraphiteElevated,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: radius.pill,
  },

  categoryBadgeText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontWeight: "600",
  },

  title: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: -0.4,
  },

  description: {
    color: colors.textSecondary,
    fontSize: 12.5,
    lineHeight: 18,
  },

  dotsRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.md,
  },

  dotTouch: {
    padding: 4,
    alignItems: "center",
    justifyContent: "center",
  },

  dot: {
    height: 6,
    borderRadius: 3,
  },

  dotActive: {
    width: 20,
    backgroundColor: colors.accentTurquoise,
  },

  dotInactive: {
    width: 6,
    backgroundColor: colors.cardGraphiteElevated,
  },

  placeholderCard: {
    padding: spacing.xl,
    backgroundColor: colors.cardGraphite,
    borderRadius: radius.card,
    alignItems: "center",
    justifyContent: "center",
  },

  placeholderText: {
    color: colors.textSecondary,
    fontSize: 13,
  },

  retryButton: {
    paddingVertical: 10,
    alignItems: "center",
  },

  retryText: {
    color: colors.accentTurquoise,
    fontSize: 12,
    fontWeight: "700",
  },

  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
});
