import { StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useCallback, useEffect, useState } from "react";

import { APIError } from "../../api/errors";
import { getMusic } from "../../api/music";
import { Screen } from "../../components/layout/Screen";
import { TrackCard } from "../../components/music/TrackCard";
import { ErrorState, LoadingState } from "../../components/states";
import { usePlayTrackQueue } from "../../hooks/usePlayTrackQueue";
import type { RootStackParamList } from "../../navigation/types";
import { colors, spacing } from "../../theme";
import { formatDisplayLabel } from "../../utils/displayLabels";
import type { MusicTrack } from "../../types/music";

type Props = NativeStackScreenProps<RootStackParamList, "GenreBrowse">;

function messageFromError(error: unknown) {
  if (error instanceof APIError) {
    return error.message;
  }

  return "Unable to load this genre right now.";
}

export function GenreBrowseScreen({ route, navigation }: Props) {
  const { genre } = route.params;
  const displayGenre = formatDisplayLabel(genre);

  const playTrackQueue = usePlayTrackQueue();

  const [tracks, setTracks] = useState<MusicTrack[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const result = await getMusic({
        genre,
        page: 1,
        limit: 50,
      });

      setTracks(result);
    } catch (loadError) {
      setError(messageFromError(loadError));
    } finally {
      setLoading(false);
    }
  }, [genre]);

  useEffect(() => {
    navigation.setOptions({
      title: displayGenre,
    });

    void load();
  }, [displayGenre, load, navigation]);

  if (loading && tracks.length === 0) {
    return (
      <Screen>
        <LoadingState message={`Loading ${displayGenre}...`} />
      </Screen>
    );
  }

  if (error && tracks.length === 0) {
    return (
      <Screen>
        <ErrorState
          title="Genre unavailable"
          message={error}
          onRetry={() => {
            void load();
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>GENRE</Text>

        <Text style={styles.title}>{displayGenre}</Text>

        <Text style={styles.subtitle}>Explore music in {displayGenre}.</Text>
      </View>

      {error ? (
        <Text style={styles.notice}>
          Some content may be temporarily unavailable.
        </Text>
      ) : null}

      {tracks.length > 0 ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Tracks</Text>

          <View style={styles.trackGrid}>
            {tracks.map((track) => (
              <TrackCard
                key={track.id}
                track={track}
                onPress={() => {
                  playTrackQueue({
                    track,
                    queue: tracks,
                    source: {
                      type: "genre",
                      id: genre,
                      title: genre,
                    },
                  });
                }}
              />
            ))}
          </View>
        </View>
      ) : (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No music yet</Text>

          <Text style={styles.emptyText}>
            There are currently no published tracks in {genre}.
          </Text>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginBottom: spacing.xxxl,
  },

  eyebrow: {
    color: colors.primaryOrange,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.2,
  },

  title: {
    marginTop: spacing.sm,
    color: colors.textPrimary,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: "800",
  },

  subtitle: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },

  notice: {
    marginBottom: spacing.lg,
    color: colors.textMuted,
    fontSize: 13,
  },

  section: {
    gap: spacing.md,
    marginBottom: spacing.xxxl,
  },

  sectionTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: "800",
  },

  trackGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
  },

  empty: {
    alignItems: "center",
    paddingVertical: spacing.xxxl,
  },

  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: "800",
  },

  emptyText: {
    marginTop: spacing.sm,
    maxWidth: 300,
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
});
