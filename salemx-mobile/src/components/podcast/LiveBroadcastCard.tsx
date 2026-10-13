import { Pressable, StyleSheet, Text, View } from "react-native";

import type { PodcastLiveBroadcast } from "../../types/podcastLive";
import { colors, radius, spacing } from "../../theme";
import { PodcastArtwork } from "./PodcastArtwork";

type Props = { broadcast: PodcastLiveBroadcast; onPress: () => void };

export function LiveBroadcastCard({ broadcast, onPress }: Props) {
  const live = broadcast.live_session.status === "LIVE";
  const artwork =
    broadcast.episode.artwork_url || broadcast.podcast.artwork_url;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Open ${broadcast.episode.title}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        live && styles.liveCard,
        pressed && styles.pressed,
      ]}
    >
      <PodcastArtwork uri={artwork} label={broadcast.episode.title} size={72} />
      <View style={styles.copy}>
        <View style={styles.statusRow}>
          <View style={[styles.badge, !live && styles.upcomingBadge]}>
            <Text style={styles.badgeText}>{live ? "LIVE" : "UPCOMING"}</Text>
          </View>
        </View>
        <Text numberOfLines={2} style={styles.title}>
          {broadcast.episode.title}
        </Text>
        <Text numberOfLines={1} style={styles.podcast}>
          {broadcast.podcast.title}
        </Text>
        {!live ? (
          <Text style={styles.when}>
            {new Date(
              broadcast.live_session.scheduled_start_at,
            ).toLocaleString()}
          </Text>
        ) : null}
      </View>
      <Text style={styles.arrow}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  liveCard: { borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4 },
  copy: { flex: 1, minWidth: 0 },
  statusRow: { flexDirection: "row" },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.error,
  },
  upcomingBadge: { backgroundColor: colors.amber },
  badgeText: {
    color: colors.textPrimary,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.7,
  },
  title: {
    marginTop: 5,
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: "800",
  },
  podcast: { marginTop: 3, color: colors.textSecondary, fontSize: 11 },
  when: { marginTop: 4, color: colors.textMuted, fontSize: 9 },
  arrow: { color: colors.textMuted, fontSize: 26 },
  pressed: { opacity: 0.7 },
});
