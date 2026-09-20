import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";

import { getAPIErrorMessage } from "../../api/errorMessages";
import { getListeningHistory } from "../../api/playback";
import { Screen } from "../../components/layout/Screen";
import { CatalogTrackRow } from "../../components/music/CatalogTrackRow";
import { EmptyState, ErrorState, LoadingState } from "../../components/states";
import { usePlayTrackQueue } from "../../hooks/usePlayTrackQueue";
import { colors, radius, spacing } from "../../theme";
import type { ListeningHistoryItem } from "../../types/playback";

const PAGE_SIZE = 20;

export function RecentlyPlayedScreen() {
  const [history, setHistory] = useState<ListeningHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const playTrackQueue = usePlayTrackQueue();

  const load = useCallback(async (offset = 0, append = false) => {
    try {
      append ? setLoadingMore(true) : setLoading(true);
      setError("");
      const items = await getListeningHistory({ limit: PAGE_SIZE, offset });
      setHistory((current) => (append ? [...current, ...items] : items));
      setHasMore(items.length === PAGE_SIZE);
    } catch (loadError) {
      setError(
        getAPIErrorMessage(loadError, {
          fallback: "Unable to load your listening history.",
        }),
      );
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );
  const queue = history.map((item) => item.music);

  return (
    <Screen>
      <Text style={styles.eyebrow}>YOUR ACTIVITY</Text>
      <Text style={styles.title}>Recently Played</Text>
      <Text style={styles.subtitle}>
        The music you have been listening to, newest first.
      </Text>

      <View style={styles.content}>
        {loading ? <LoadingState title="Loading listening history" /> : null}
        {!loading && error ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : null}
        {!loading && !error && history.length === 0 ? (
          <EmptyState
            symbol="↺"
            title="Nothing played yet"
            message="Start listening and your history will appear here."
          />
        ) : null}
        {!loading &&
          !error &&
          history.map((item, index) => (
            <CatalogTrackRow
              key={item.music.id}
              track={item.music}
              index={index + 1}
              onPress={() =>
                playTrackQueue({
                  track: item.music,
                  queue,
                  source: {
                    type: "library",
                    id: "recent",
                    title: "Recently Played",
                  },
                })
              }
            />
          ))}
        {!loading && !error && hasMore ? (
          <Pressable
            disabled={loadingMore}
            onPress={() => void load(history.length, true)}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.buttonText}>
              {loadingMore ? "Loading…" : "Load more"}
            </Text>
          </Pressable>
        ) : null}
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
    fontSize: 28,
    fontWeight: "900",
  },
  subtitle: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 11,
  },
  content: { marginTop: spacing.xl },
  button: {
    minHeight: 44,
    marginTop: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    backgroundColor: colors.primaryOrange,
  },
  buttonText: { color: colors.textPrimary, fontSize: 11, fontWeight: "800" },
  pressed: { opacity: 0.72 },
});
