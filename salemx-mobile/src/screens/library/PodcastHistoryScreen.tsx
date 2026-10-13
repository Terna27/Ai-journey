import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { getPodcastListeningHistory } from "../../api/podcasts";
import { Screen } from "../../components/layout/Screen";
import { PodcastArtwork } from "../../components/podcast/PodcastArtwork";
import { ErrorState, LoadingState } from "../../components/states";
import { usePlayPodcastEpisode } from "../../hooks/usePlayPodcastEpisode";
import { colors, radius, spacing } from "../../theme";
import type { PodcastListeningHistoryItem } from "../../types/podcast";

export function PodcastHistoryScreen() {
  const playEpisode = usePlayPodcastEpisode();
  const [items, setItems] = useState<PodcastListeningHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setItems(await getPodcastListeningHistory(50, 0));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to load podcast history.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => void load(), [load]);
  if (loading) return <LoadingState title="Loading podcast history…" />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <Screen>
      <Text style={styles.eyebrow}>YOUR PODCASTS</Text>
      <Text style={styles.title}>Listening history</Text>
      <View style={styles.list}>
        {items.length === 0 ? (
          <Text style={styles.empty}>
            Episodes you listen to will appear here.
          </Text>
        ) : (
          items.map((item) => {
            const progress =
              item.duration_ms > 0
                ? Math.min(1, item.last_position_ms / item.duration_ms)
                : 0;
            return (
              <Pressable
                key={item.episode.id}
                accessibilityRole="button"
                accessibilityLabel={`Resume ${item.episode.title}`}
                onPress={() =>
                  playEpisode(
                    item.podcast,
                    item.episode,
                    [item.episode],
                    item.last_position_ms / 1000,
                  )
                }
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <PodcastArtwork
                  uri={item.episode.artwork_url || item.podcast.artwork_url}
                  label={`${item.episode.title} artwork`}
                  size={64}
                />
                <View style={styles.copy}>
                  <Text numberOfLines={1} style={styles.episode}>
                    {item.episode.title}
                  </Text>
                  <Text numberOfLines={1} style={styles.podcast}>
                    {item.podcast.title}
                  </Text>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${progress * 100}%` },
                      ]}
                    />
                  </View>
                </View>
                <Text style={styles.play}>▶</Text>
              </Pressable>
            );
          })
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
    fontSize: 27,
    fontWeight: "900",
  },
  list: { marginTop: spacing.xxl, gap: spacing.sm },
  row: {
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
  episode: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  podcast: { marginTop: 3, color: colors.textSecondary, fontSize: 11 },
  progressTrack: {
    height: 3,
    marginTop: spacing.sm,
    overflow: "hidden",
    borderRadius: radius.pill,
    backgroundColor: colors.border,
  },
  progressFill: { height: "100%", backgroundColor: colors.primaryOrange },
  play: { color: colors.primaryOrange, fontSize: 17 },
  empty: { paddingVertical: 56, color: colors.textMuted, textAlign: "center" },
  pressed: { opacity: 0.7 },
});
