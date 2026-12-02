import { useCallback, useEffect, useState } from "react";

import { Pressable, StyleSheet, Text, View } from "react-native";

import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import { getMoods } from "../../api/moods";

import { getAPIErrorMessage } from "../../api/errorMessages";

import { Screen } from "../../components/layout/Screen";

import { ErrorState, LoadingState } from "../../components/states";

import { colors, radius, spacing } from "../../theme";
import { formatDisplayLabel } from "../../utils/displayLabels";

import type { Mood } from "../../types/mood";

import type { RootStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<RootStackParamList, "Moods">;

export function MoodsScreen({ navigation }: Props) {
  const [moods, setMoods] = useState<Mood[]>([]);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const result = await getMoods();

      setMoods(result.moods ?? []);
    } catch (loadError) {
      setError(
        getAPIErrorMessage(loadError, {
          network: "Cannot load moods right now.",
          fallback: "Moods could not be loaded.",
        }),
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <Screen>
        <LoadingState
          title="Loading moods"
          message="Finding music for every moment."
        />
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen>
        <ErrorState
          title="Moods are unavailable"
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
        <Text style={styles.eyebrow}>MOODS</Text>

        <Text style={styles.title}>Find music for how you feel</Text>

        <Text style={styles.subtitle}>
          Choose a mood to explore matching songs.
        </Text>
      </View>

      <View style={styles.grid}>
        {moods.map((mood, index) => {
          const displayName = formatDisplayLabel(mood.name);
          const displayDescription = formatDisplayLabel(mood.description);

          return (
            <Pressable
              key={mood.id}
              accessibilityRole="button"
              accessibilityLabel={`Open ${displayName} mood`}
              onPress={() => {
                navigation.navigate("MoodDetails", {
                  slug: mood.slug,
                  name: mood.name,
                });
              }}
              style={({ pressed }) => [
                styles.card,
                index % 3 === 1 && styles.cardAmber,
                index % 3 === 2 && styles.cardRed,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.cardIndex}>
                {String(index + 1).padStart(2, "0")}
              </Text>

              <View>
                <Text style={styles.cardTitle}>{displayName}</Text>

                {displayDescription ? (
                  <Text numberOfLines={2} style={styles.cardDescription}>
                    {displayDescription}
                  </Text>
                ) : null}

                <Text style={styles.count}>
                  {mood.track_count} {mood.track_count === 1 ? "track" : "tracks"}
                </Text>
              </View>

              <Text style={styles.arrow}>→</Text>
            </Pressable>
          );
        })}
      </View>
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
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "800",
  },

  subtitle: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 20,
  },

  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.md,
  },

  card: {
    width: "47.5%",
    minHeight: 180,
    justifyContent: "space-between",
    padding: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: "rgba(129,140,248,0.12)",
  },

  cardAmber: {
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: "rgba(244,140,6,0.12)",
  },

  cardRed: {
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: "rgba(214,40,40,0.12)",
  },

  cardIndex: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: "800",
  },

  cardTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: "800",
  },

  cardDescription: {
    marginTop: 5,
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },

  count: {
    marginTop: spacing.sm,
    color: colors.primaryOrange,
    fontSize: 11,
    fontWeight: "700",
  },

  arrow: {
    position: "absolute",
    top: spacing.md,
    right: spacing.md,
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: "800",
  },

  pressed: {
    opacity: 0.72,
  },
});
