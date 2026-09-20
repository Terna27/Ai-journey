import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { getPublishedPodcasts } from "../api/podcasts";
import { PodcastCard } from "../components/podcast/PodcastCard";
import { ErrorState, LoadingState } from "../components/states";
import { Screen } from "../components/layout/Screen";
import type { RootStackParamList } from "../navigation/types";
import { colors, spacing } from "../theme";
import type { Podcast } from "../types/podcast";

export function PodcastsScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [podcasts, setPodcasts] = useState<Podcast[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (refresh = false) => {
    refresh ? setRefreshing(true) : setLoading(true);
    setError("");
    try {
      setPodcasts(await getPublishedPodcasts(50, 0));
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to load podcasts.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => void load(), [load]);

  if (loading) {
    return <LoadingState title="Loading podcasts…" />;
  }

  if (error && podcasts.length === 0) {
    return <ErrorState message={error} onRetry={() => void load()} />;
  }

  return (
    <Screen>
      <Text style={styles.eyebrow}>PODCASTS</Text>
      <Text style={styles.title}>Listen and discover</Text>
      <Text style={styles.subtitle}>
        Conversations, interviews and stories from Salem-X creators.
      </Text>

      <View style={styles.list}>
        {podcasts.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No podcasts yet</Text>
            <Text style={styles.emptyText}>
              Published shows will appear here.
            </Text>
          </View>
        ) : (
          podcasts.map((podcast) => (
            <PodcastCard
              key={podcast.id}
              podcast={podcast}
              onPress={() =>
                navigation.navigate("PodcastDetails", { slug: podcast.slug })
              }
            />
          ))
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  eyebrow: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  title: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 28,
    fontWeight: "900",
  },
  subtitle: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  list: { marginTop: spacing.xxl, gap: spacing.md },
  empty: { paddingVertical: 56, alignItems: "center" },
  emptyTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: "800" },
  emptyText: { marginTop: spacing.sm, color: colors.textMuted, fontSize: 12 },
});
