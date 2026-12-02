import { useCallback, useEffect, useState } from "react";

import { StyleSheet, Text, View } from "react-native";

import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import { getMoodTracks } from "../../api/moods";

import { getAPIErrorMessage } from "../../api/errorMessages";

import { Screen } from "../../components/layout/Screen";

import { TrackCard } from "../../components/music/TrackCard";

import { ErrorState, LoadingState } from "../../components/states";

import { usePlayTrackQueue } from "../../hooks/usePlayTrackQueue";

import { colors, spacing } from "../../theme";
import { formatDisplayLabel } from "../../utils/displayLabels";

import type { MoodTracksResponse } from "../../types/mood";

import type { RootStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<RootStackParamList, "MoodDetails">;

export function MoodDetailsScreen({ route, navigation }: Props) {
  const { slug, name } = route.params;

  const playTrackQueue = usePlayTrackQueue();

  const [result, setResult] = useState<MoodTracksResponse | null>(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const displayParamName = formatDisplayLabel(name);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await getMoodTracks(slug);

      setResult(response);

      navigation.setOptions({
        title: formatDisplayLabel(response.mood.name),
      });
    } catch (loadError) {
      setResult(null);

      setError(
        getAPIErrorMessage(loadError, {
          network: "Cannot load this mood right now.",
          fallback: "This mood could not be loaded.",
        }),
      );
    } finally {
      setLoading(false);
    }
  }, [navigation, slug]);

  useEffect(() => {
    navigation.setOptions({
      title: displayParamName,
    });

    void load();
  }, [displayParamName, load, navigation]);

  if (loading) {
    return (
      <Screen>
        <LoadingState
          title={`Loading ${displayParamName}`}
          message="Finding matching songs."
        />
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen>
        <ErrorState
          title="Mood unavailable"
          message={error}
          onRetry={() => {
            void load();
          }}
        />
      </Screen>
    );
  }

  if (!result) {
    return null;
  }

  const displayMoodName = formatDisplayLabel(result.mood.name);
  const displayMoodDescription = formatDisplayLabel(result.mood.description);

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>MOOD</Text>

        <Text style={styles.title}>{displayMoodName}</Text>

        {displayMoodDescription ? (
          <Text style={styles.description}>{displayMoodDescription}</Text>
        ) : null}

        <Text style={styles.count}>
          {result.tracks.length} {result.tracks.length === 1 ? "song" : "songs"}
        </Text>
      </View>

      {result.tracks.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No songs here yet</Text>

          <Text style={styles.emptyCopy}>
            Songs assigned to {displayMoodName} will appear here.
          </Text>
        </View>
      ) : (
        <View style={styles.tracks}>
          {result.tracks.map((track) => (
            <TrackCard
              key={track.id}
              track={track}
              onPress={() => {
                playTrackQueue({
                  track,
                  queue: result.tracks,
                  source: {
                    type: "mood",
                    id: result.mood.slug,
                    title: result.mood.name,
                  },
                });
              }}
            />
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginBottom: spacing.xl,
  },

  eyebrow: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.5,
  },

  title: {
    marginTop: spacing.sm,
    color: colors.textPrimary,
    fontSize: 30,
    fontWeight: "800",
  },

  description: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
  },

  count: {
    marginTop: spacing.md,
    color: colors.primaryOrange,
    fontSize: 12,
    fontWeight: "700",
  },

  tracks: {
    gap: spacing.md,
  },

  empty: {
    paddingVertical: spacing.xxxl,
  },

  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: "800",
  },

  emptyCopy: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
  },
});
