import { useCallback, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";

import { getAPIErrorMessage } from "../../api/errorMessages";
import { getLikedMusic, unlikeMusic } from "../../api/likes";
import { Screen } from "../../components/layout/Screen";
import { CatalogTrackRow } from "../../components/music/CatalogTrackRow";
import { EmptyState, ErrorState, LoadingState } from "../../components/states";
import { usePlayTrackQueue } from "../../hooks/usePlayTrackQueue";
import { colors, spacing } from "../../theme";
import type { MusicTrack } from "../../types/music";

export function LikedSongsScreen() {
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const playTrackQueue = usePlayTrackQueue();

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setTracks(await getLikedMusic());
    } catch (loadError) {
      setError(
        getAPIErrorMessage(loadError, {
          fallback: "Unable to load your liked songs.",
        }),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  function confirmUnlike(track: MusicTrack) {
    Alert.alert(
      "Remove liked song?",
      `${track.song_title} will be removed from your liked songs.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            void unlikeMusic(track.id)
              .then(() =>
                setTracks((current) =>
                  current.filter((item) => item.id !== track.id),
                ),
              )
              .catch((actionError) =>
                Alert.alert(
                  "Could not remove song",
                  getAPIErrorMessage(actionError),
                ),
              );
          },
        },
      ],
    );
  }

  return (
    <Screen>
      <Text style={styles.eyebrow}>YOUR LIBRARY</Text>
      <View style={styles.headingRow}>
        <Text style={styles.title}>Liked Songs</Text>
        <Text style={styles.count}>
          {tracks.length} {tracks.length === 1 ? "track" : "tracks"}
        </Text>
      </View>

      {loading ? <LoadingState title="Loading liked songs" /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : null}
      {!loading && !error && tracks.length === 0 ? (
        <EmptyState
          symbol="♥"
          title="Your library is empty"
          message="Like songs you enjoy and they will appear here."
        />
      ) : null}
      {!loading && !error && tracks.length > 0 ? (
        <View style={styles.list}>
          {tracks.map((track, index) => (
            <CatalogTrackRow
              key={track.id}
              track={track}
              index={index + 1}
              onPress={() =>
                playTrackQueue({
                  track,
                  queue: tracks,
                  source: {
                    type: "library",
                    id: "liked",
                    title: "Liked Songs",
                  },
                })
              }
              onMorePress={() => confirmUnlike(track)}
            />
          ))}
        </View>
      ) : null}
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
  headingRow: {
    marginTop: 4,
    marginBottom: spacing.xl,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  title: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 28,
    fontWeight: "900",
  },
  count: { color: colors.textMuted, fontSize: 10 },
  list: { marginTop: spacing.sm },
});
