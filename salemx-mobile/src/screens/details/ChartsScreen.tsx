import { useCallback, useState } from "react";
import {
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { MaterialCommunityIcons } from "@expo/vector-icons";

import { getCharts } from "../../api/charts";
import { getAPIErrorMessage } from "../../api/errorMessages";
import { ChartArtistRow, ChartSongRow } from "../../components/charts/ChartsRows";
import { TrackActionsModal } from "../../components/music/TrackActionsModal";
import type { MusicTrack } from "../../types/music";
import { Screen } from "../../components/layout/Screen";
import { EmptyState, ErrorState, LoadingState } from "../../components/states";
import { usePlayTrackQueue } from "../../hooks/usePlayTrackQueue";
import type { RootStackParamList } from "../../navigation/types";
import { colors, radius, shadows, spacing } from "../../theme";
import type { ChartsResult } from "../../types/charts";
import {
  DEFAULT_CHARTS_SCOPE_LABEL,
  formatChartsAsOf,
  GOLD_CROWN_COLOR,
  normalizeChartsResult,
} from "../../utils/charts";

type Props = NativeStackScreenProps<RootStackParamList, "Charts">;
type ChartFilter = "all" | "songs" | "artists";

const CHARTS_LIMIT = 25;

export function ChartsScreen({ navigation }: Props) {
  const playTrackQueue = usePlayTrackQueue();
  const [charts, setCharts] = useState<ChartsResult | null>(null);
  const [filter, setFilter] = useState<ChartFilter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [menuTrack, setMenuTrack] = useState<MusicTrack | null>(null);

  const loadCharts = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError("");
      const result = await getCharts({ limit: CHARTS_LIMIT });
      setCharts(normalizeChartsResult(result));
    } catch (caught) {
      setError(
        getAPIErrorMessage(caught, {
          network: "Connect to the internet to load Salem-X Charts.",
          fallback: "Unable to load Salem-X Charts right now.",
        }),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadCharts(false);
    }, [loadCharts]),
  );

  const topSongs = charts?.top_songs ?? [];
  const topArtists = charts?.top_artists ?? [];
  const songQueue = topSongs.map((entry) => entry.track);
  const asOfLabel = charts?.as_of ? formatChartsAsOf(charts.as_of) : "";
  const windowDays = charts?.window_days ?? 7;
  const scopeLabel = charts?.scope_label || DEFAULT_CHARTS_SCOPE_LABEL;
  const showSongs = filter === "all" || filter === "songs";
  const showArtists = filter === "all" || filter === "artists";
  const hasAnyEntries = topSongs.length > 0 || topArtists.length > 0;

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadCharts(true)}
          tintColor={colors.accentTurquoise}
        />
      }
    >
      <View style={styles.headerBlock}>
        <View style={styles.eyebrowRow}>
          <MaterialCommunityIcons
            name="crown"
            size={14}
            color={GOLD_CROWN_COLOR}
          />
          <Text style={styles.eyebrow}>
            ROLLING {windowDays}-DAY RANKINGS
          </Text>
        </View>
        <Text style={styles.title}>Salem-X Charts</Text>
        <Text style={styles.subtitle}>
          Top Songs and Top Artists ranked by qualified stream count, then total
          listening time.
        </Text>
      </View>

      <View style={styles.metaCard}>
        <Text style={styles.metaLine}>Scope: {scopeLabel}</Text>
        <Text style={styles.metaSub}>
          {asOfLabel
            ? `As of ${asOfLabel} · Same ${windowDays}-day window for both lists`
            : `Rolling ${windowDays}-day window · Music streams only`}
        </Text>
      </View>

      <View style={styles.filterRow}>
        {(
          [
            { key: "all", label: "All charts" },
            { key: "songs", label: "Top Songs" },
            { key: "artists", label: "Top Artists" },
          ] as const
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => setFilter(tab.key)}
              style={({ pressed }) => [
                styles.filterChip,
                active && styles.filterChipActive,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  active && styles.filterChipTextActive,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading && !charts ? <LoadingState title="Loading Salem-X Charts" /> : null}

      {!loading && error && !charts ? (
        <ErrorState
          title="Charts unavailable"
          message={error}
          onRetry={() => void loadCharts(false)}
        />
      ) : null}

      {charts && !hasAnyEntries ? (
        <EmptyState
          symbol="♪"
          title="No qualifying plays yet"
          message="Tracks and artists appear here once signed-in listeners record qualified music streams in the past 7 days."
        />
      ) : null}

      {charts && hasAnyEntries ? (
        <>
          {showSongs ? (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>Top Songs</Text>
              {topSongs.length === 0 ? (
                <Text style={styles.emptySectionCopy}>
                  No qualifying songs in this 7-day window.
                </Text>
              ) : (
                <View style={styles.listRows}>
                  {topSongs.map((entry) => (
                    <ChartSongRow
                      key={entry.track.id}
                      entry={entry}
                      onPress={() =>
                        playTrackQueue({
                          track: entry.track,
                          queue: songQueue,
                          source: {
                            type: "home",
                            id: "salemx-charts",
                            title: "Salem-X Charts",
                          },
                        })
                      }
                      onMorePress={() => setMenuTrack(entry.track)}
                    />
                  ))}
                </View>
              )}
            </View>
          ) : null}

          {showArtists ? (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>Top Artists</Text>
              {topArtists.length === 0 ? (
                <Text style={styles.emptySectionCopy}>
                  No qualifying artists in this 7-day window.
                </Text>
              ) : (
                <View style={styles.listRows}>
                  {topArtists.map((entry) => (
                    <ChartArtistRow
                      key={entry.artist.id}
                      entry={entry}
                      onPress={() =>
                        navigation.navigate("ArtistDetails", {
                          artistID: entry.artist.id,
                        })
                      }
                    />
                  ))}
                </View>
              )}
            </View>
          ) : null}
        </>
      ) : null}
      <TrackActionsModal
        visible={menuTrack !== null}
        track={menuTrack}
        onClose={() => setMenuTrack(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerBlock: {
    marginBottom: spacing.md,
  },

  eyebrowRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },

  eyebrow: {
    color: GOLD_CROWN_COLOR,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
  },

  title: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: -0.5,
  },

  subtitle: {
    marginTop: spacing.xs,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },

  metaCard: {
    backgroundColor: colors.cardGraphite,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 4,
    marginBottom: spacing.lg,
    ...shadows.card,
  },

  metaLine: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "700",
  },

  metaSub: {
    color: colors.textMuted,
    fontSize: 11,
  },

  filterRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },

  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.cardGraphite,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.08)",
  },

  filterChipActive: {
    backgroundColor: colors.accentCyanMuted,
    borderColor: colors.accentTurquoise,
  },

  filterChipText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "800",
  },

  filterChipTextActive: {
    color: colors.accentTurquoise,
  },

  sectionBlock: {
    marginBottom: spacing.xxl,
  },

  sectionHeading: {
    color: colors.textPrimary,
    fontSize: 19,
    fontWeight: "900",
    letterSpacing: -0.3,
    marginBottom: spacing.md,
  },

  listRows: {
    gap: spacing.sm,
  },

  emptySectionCopy: {
    color: colors.textSecondary,
    fontSize: 13,
  },

  pressed: {
    opacity: 0.72,
  },
});
