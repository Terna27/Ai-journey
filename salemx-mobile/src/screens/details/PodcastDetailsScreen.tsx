import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { RouteProp } from "@react-navigation/native";

import { recordPodcastVisit, getPodcastBySlug } from "../../api/podcasts";
import { Screen } from "../../components/layout/Screen";
import { PodcastArtwork } from "../../components/podcast/PodcastArtwork";
import { ErrorState, LoadingState } from "../../components/states";
import { usePlayback } from "../../context/PlaybackContext";
import { usePlayPodcastEpisode } from "../../hooks/usePlayPodcastEpisode";
import type { RootStackParamList } from "../../navigation/types";
import { colors, radius, spacing } from "../../theme";
import type { PodcastDetails, PodcastEpisode } from "../../types/podcast";

type Props = { route: RouteProp<RootStackParamList, "PodcastDetails"> };

function episodeMeta(episode: PodcastEpisode) {
  const parts: string[] = [];
  if (episode.season_number > 0) parts.push(`S${episode.season_number}`);
  if (episode.episode_number) parts.push(`E${episode.episode_number}`);
  parts.push(episode.episode_type);
  return parts.join(" · ");
}

function formatDuration(durationMS: number) {
  const minutes = Math.max(0, Math.round(durationMS / 60000));
  return minutes > 0 ? `${minutes} min` : "";
}

export function PodcastDetailsScreen({ route }: Props) {
  const { currentEpisode, isPlaying, togglePlayPause } = usePlayback();
  const playEpisode = usePlayPodcastEpisode();
  const [details, setDetails] = useState<PodcastDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void getPodcastBySlug(route.params.slug)
      .then((value) => {if(active){setDetails(value);void recordPodcastVisit(value.podcast.id).catch(()=>{})}})
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load this podcast.",
          );
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [route.params.slug]);

  if (loading) return <LoadingState title="Loading podcast…" />;
  if (error || !details)
    return <ErrorState message={error || "Podcast not found."} />;

  const { podcast, episodes } = details;

  return (
    <Screen>
      <View style={styles.hero}>
        <PodcastArtwork
          uri={podcast.artwork_url}
          label={`${podcast.title} artwork`}
          size={176}
          radiusValue={radius.xl}
        />
        <Text style={styles.eyebrow}>PODCAST</Text>
        <Text style={styles.title}>{podcast.title}</Text>
        <View style={styles.metaRow}>
          {podcast.category ? (
            <Text style={styles.category}>{podcast.category}</Text>
          ) : null}
          <Text style={styles.count}>
            {episodes.length} {episodes.length === 1 ? "episode" : "episodes"}
          </Text>
          {podcast.is_explicit ? <Text style={styles.explicit}>E</Text> : null}
        </View>
        {podcast.description ? (
          <Text style={styles.description}>{podcast.description}</Text>
        ) : null}
      </View>

      <Text style={styles.sectionTitle}>Latest episodes</Text>
      <View style={styles.list}>
        {episodes.length === 0 ? (
          <Text style={styles.empty}>No published episodes yet.</Text>
        ) : (
          episodes.map((episode) => {
            const active = currentEpisode?.id === episode.id;
            return (
              <View key={episode.id} style={styles.episode}>
                <PodcastArtwork
                  uri={episode.artwork_url || podcast.artwork_url}
                  label={`${episode.title} artwork`}
                  size={76}
                />
                <View style={styles.episodeCopy}>
                  <Text style={styles.episodeMeta}>
                    {episodeMeta(episode)}
                    {formatDuration(episode.duration_ms)
                      ? ` · ${formatDuration(episode.duration_ms)}`
                      : ""}
                  </Text>
                  <Text numberOfLines={2} style={styles.episodeTitle}>
                    {episode.title}
                  </Text>
                  {episode.description ? (
                    <Text numberOfLines={2} style={styles.episodeDescription}>
                      {episode.description}
                    </Text>
                  ) : null}
                </View>
                <Pressable
                  accessibilityLabel={`${active && isPlaying ? "Pause" : "Play"} ${episode.title}`}
                  accessibilityRole="button"
                  disabled={!episode.audio_url}
                  onPress={() =>
                    active
                      ? togglePlayPause()
                      : playEpisode(podcast, episode, episodes)
                  }
                  style={({ pressed }) => [
                    styles.playButton,
                    !episode.audio_url && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.playIcon}>
                    {active && isPlaying ? "Ⅱ" : "▶"}
                  </Text>
                </Pressable>
              </View>
            );
          })
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: "center", paddingTop: spacing.lg },
  eyebrow: {
    marginTop: spacing.lg,
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  title: {
    marginTop: spacing.xs,
    color: colors.textPrimary,
    fontSize: 26,
    fontWeight: "900",
    textAlign: "center",
  },
  metaRow: {
    marginTop: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  category: { color: colors.primaryOrange, fontSize: 11, fontWeight: "800" },
  count: { color: colors.textMuted, fontSize: 11 },
  explicit: {
    paddingHorizontal: 4,
    borderRadius: 10,
    color: colors.background,
    backgroundColor: colors.textSecondary,
    fontSize: 9,
    fontWeight: "900",
  },
  description: {
    marginTop: spacing.md,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  sectionTitle: {
    marginTop: spacing.xxxl,
    color: colors.textPrimary,
    fontSize: 19,
    fontWeight: "900",
  },
  list: { marginTop: spacing.md, gap: spacing.md },
  episode: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  episodeCopy: { flex: 1, minWidth: 0 },
  episodeMeta: { color: colors.primaryOrange, fontSize: 9, fontWeight: "800" },
  episodeTitle: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: "800",
    lineHeight: 18,
  },
  episodeDescription: {
    marginTop: 4,
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 14,
  },
  playButton: {
    width: 42,
    height: 42,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    backgroundColor: colors.primaryOrange,
  },
  playIcon: { color: colors.background, fontSize: 16, fontWeight: "900" },
  empty: {
    paddingVertical: spacing.xxxl,
    color: colors.textMuted,
    textAlign: "center",
  },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.68 },
});
