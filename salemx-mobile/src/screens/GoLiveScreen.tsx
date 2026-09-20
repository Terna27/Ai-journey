import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import {
  getCurrentPodcastLive,
  getUpcomingPodcastLive,
} from "../api/podcastLive";
import { Screen } from "../components/layout/Screen";
import { LiveBroadcastCard } from "../components/podcast/LiveBroadcastCard";
import { ErrorState, LoadingState } from "../components/states";
import { useAuth } from "../context/AuthContext";
import type { RootStackParamList } from "../navigation/types";
import { colors, radius, spacing } from "../theme";
import type { PodcastLiveBroadcast } from "../types/podcastLive";

export function GoLiveScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { status } = useAuth();
  const [current, setCurrent] = useState<PodcastLiveBroadcast[]>([]);
  const [upcoming, setUpcoming] = useState<PodcastLiveBroadcast[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [live, scheduled] = await Promise.all([
        getCurrentPodcastLive(30, 0),
        getUpcomingPodcastLive(30, 0),
      ]);
      setCurrent(live);
      setUpcoming(scheduled);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Live audio could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => clearInterval(timer);
  }, [load]);

  const open = (item: PodcastLiveBroadcast) =>
    navigation.navigate("LiveRoom", { sessionID: item.live_session.id });

  return (
    <Screen>
      <Text style={styles.eyebrow}>LIVE AUDIO</Text>
      <Text style={styles.title}>Go Live</Text>
      <Text style={styles.subtitle}>
        Join live conversations or broadcast from your own podcast.
      </Text>

      <Pressable
        accessibilityRole="button"
        onPress={() => {
          if (status === "authenticated") navigation.navigate("StartLive");
          else
            navigation.navigate("LoginGate", {
              message: "Sign in to host a live broadcast.",
            });
        }}
        style={({ pressed }) => [styles.hostButton, pressed && styles.pressed]}
      >
        <Text style={styles.hostIcon}>●</Text>
        <View style={styles.hostCopy}>
          <Text style={styles.hostTitle}>Start a live broadcast</Text>
          <Text style={styles.hostText}>
            Choose a draft podcast episode and go on air.
          </Text>
        </View>
        <Text style={styles.hostArrow}>›</Text>
      </Pressable>

      {loading && current.length === 0 && upcoming.length === 0 ? (
        <View style={styles.state}>
          <LoadingState title="Loading live broadcasts…" />
        </View>
      ) : null}
      {error && current.length === 0 && upcoming.length === 0 ? (
        <View style={styles.state}>
          <ErrorState message={error} onRetry={() => void load()} />
        </View>
      ) : null}

      {current.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>On air now</Text>
          <View style={styles.list}>
            {current.map((item) => (
              <LiveBroadcastCard
                key={item.live_session.id}
                broadcast={item}
                onPress={() => open(item)}
              />
            ))}
          </View>
        </View>
      ) : null}

      {upcoming.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Upcoming</Text>
          <View style={styles.list}>
            {upcoming.map((item) => (
              <LiveBroadcastCard
                key={item.live_session.id}
                broadcast={item}
                onPress={() => open(item)}
              />
            ))}
          </View>
        </View>
      ) : null}

      {!loading && !error && current.length === 0 && upcoming.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>Nothing live right now</Text>
          <Text style={styles.emptyText}>
            Scheduled and active broadcasts will appear here.
          </Text>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  eyebrow: {
    color: colors.error,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  title: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 30,
    fontWeight: "900",
  },
  subtitle: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  hostButton: {
    marginTop: spacing.xxl,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.primaryOrange,
  },
  hostIcon: { color: colors.textPrimary, fontSize: 18 },
  hostCopy: { flex: 1 },
  hostTitle: { color: colors.textPrimary, fontSize: 14, fontWeight: "900" },
  hostText: { marginTop: 3, color: "rgba(255,255,255,0.78)", fontSize: 10 },
  hostArrow: { color: colors.textPrimary, fontSize: 26 },
  section: { marginTop: spacing.xxxl },
  sectionTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: "900" },
  list: { marginTop: spacing.md, gap: spacing.md },
  state: { marginTop: spacing.xxxl },
  empty: { paddingVertical: 56, alignItems: "center" },
  emptyTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
  emptyText: { marginTop: spacing.sm, color: colors.textMuted, fontSize: 11 },
  pressed: { opacity: 0.72 },
});
