import { Pressable, StyleSheet, Text, View } from "react-native";

import { SectionHeader } from "../discovery/SectionHeader";
import { ChartArtistRow, ChartSongRow } from "./ChartsRows";
import { colors, radius, shadows, spacing } from "../../theme";
import type { ChartArtistEntry, ChartSongEntry, ChartsResult } from "../../types/charts";
import { DEFAULT_CHARTS_SCOPE_LABEL, formatChartsAsOf } from "../../utils/charts";

type SalemXChartsHomeSectionProps = {
  charts: ChartsResult | null;
  loading: boolean;
  error: string;
  onRetry: () => void;
  onSeeCharts: () => void;
  onPlaySong: (entry: ChartSongEntry, queue: ChartSongEntry[]) => void;
  onSongMorePress?: (entry: ChartSongEntry) => void;
  onOpenArtist: (entry: ChartArtistEntry) => void;
};

const HOME_PREVIEW_COUNT = 3;

export function SalemXChartsHomeSection({
  charts,
  loading,
  error,
  onRetry,
  onSeeCharts,
  onPlaySong,
  onSongMorePress,
  onOpenArtist,
}: SalemXChartsHomeSectionProps) {
  const topSongs = (charts?.top_songs ?? []).slice(0, HOME_PREVIEW_COUNT);
  const topArtists = (charts?.top_artists ?? []).slice(0, HOME_PREVIEW_COUNT);
  const hasAnyEntries = topSongs.length > 0 || topArtists.length > 0;
  const asOfLabel = charts?.as_of ? formatChartsAsOf(charts.as_of) : "";
  const scopeLabel = charts?.scope_label || DEFAULT_CHARTS_SCOPE_LABEL;

  return (
    <View style={styles.section}>
      <SectionHeader
        title="Salem-X Charts"
        subtitle="Top Songs & Top Artists · Rolling 7 days"
        actionLabel="See charts"
        onActionPress={onSeeCharts}
      />

      <View style={styles.scopeRow}>
        <Text style={styles.scopeText}>
          {scopeLabel}
          {asOfLabel ? ` · As of ${asOfLabel}` : ""}
        </Text>
      </View>

      {loading && !charts ? (
        <View style={styles.panel}>
          <Text style={styles.mutedCopy}>Loading Salem-X Charts…</Text>
        </View>
      ) : null}

      {!loading && error && !charts ? (
        <View style={styles.panel}>
          <Text style={styles.mutedCopy}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={onRetry}
            style={({ pressed }) => [
              styles.retryButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.retryText}>Retry charts</Text>
          </Pressable>
        </View>
      ) : null}

      {charts && !hasAnyEntries ? (
        <View style={styles.panel}>
          <Text style={styles.emptyTitle}>No qualifying plays yet</Text>
          <Text style={styles.mutedCopy}>
            Rankings appear once signed-in listeners record qualified music
            streams in the 7-day chart window.
          </Text>
        </View>
      ) : null}

      {topSongs.length > 0 ? (
        <View style={styles.listCard}>
          <View style={styles.listHeader}>
            <Text style={styles.listTitle}>Top Songs</Text>
            <Text style={styles.listMeta}>7d streams</Text>
          </View>
          <View style={styles.rows}>
            {topSongs.map((entry) => (
              <ChartSongRow
                key={entry.track.id}
                entry={entry}
                onPress={() => onPlaySong(entry, charts?.top_songs ?? topSongs)}
                onMorePress={
                  onSongMorePress ? () => onSongMorePress(entry) : undefined
                }
              />
            ))}
          </View>
        </View>
      ) : null}

      {topArtists.length > 0 ? (
        <View style={styles.listCard}>
          <View style={styles.listHeader}>
            <Text style={styles.listTitle}>Top Artists</Text>
            <Text style={styles.listMeta}>7d streams</Text>
          </View>
          <View style={styles.rows}>
            {topArtists.map((entry) => (
              <ChartArtistRow
                key={entry.artist.id}
                entry={entry}
                onPress={() => onOpenArtist(entry)}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginBottom: spacing.sm,
  },

  scopeRow: {
    marginTop: -spacing.xs,
    marginBottom: spacing.md,
  },

  scopeText: {
    color: colors.textMuted,
    fontSize: 11,
    lineHeight: 15,
  },

  panel: {
    backgroundColor: colors.cardGraphite,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.sm,
    ...shadows.card,
  },

  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "800",
  },

  mutedCopy: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },

  retryButton: {
    alignSelf: "flex-start",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.accentCyanMuted,
    marginTop: spacing.xs,
  },

  retryText: {
    color: colors.accentTurquoise,
    fontSize: 12,
    fontWeight: "800",
  },

  listCard: {
    backgroundColor: colors.cardGraphite,
    borderRadius: radius.card,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadows.card,
  },

  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xs,
  },

  listTitle: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: "900",
    letterSpacing: -0.2,
  },

  listMeta: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "700",
  },

  rows: {
    gap: spacing.sm,
  },

  pressed: {
    opacity: 0.72,
  },
});
