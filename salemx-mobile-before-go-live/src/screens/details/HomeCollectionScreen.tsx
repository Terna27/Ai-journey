import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { getDiscovery } from "../../api/discovery";
import { getAPIErrorMessage } from "../../api/errorMessages";
import { homeCollections } from "../../components/discovery/HomeCollectionCards";
import { Screen } from "../../components/layout/Screen";
import { CatalogTrackRow } from "../../components/music/CatalogTrackRow";
import { ReleaseCard } from "../../components/music/ReleaseCard";
import { EmptyState, ErrorState, LoadingState } from "../../components/states";
import { usePlayTrackQueue } from "../../hooks/usePlayTrackQueue";
import type { RootStackParamList } from "../../navigation/types";
import type { DiscoveryResult } from "../../types/discovery";
import { colors, spacing } from "../../theme";

type Props = NativeStackScreenProps<RootStackParamList, "HomeCollection">;

export function HomeCollectionScreen({ route, navigation }: Props) {
  const { collection } = route.params;
  const info = homeCollections[collection];
  const [data, setData] = useState<DiscoveryResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const playTrackQueue = usePlayTrackQueue();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setData(null);
    void getDiscovery().then(result => {
      if (active) setData(result);
    }).catch(caught => {
      if (active) setError(getAPIErrorMessage(caught, {
        network: "Connect to the internet to load this collection, then tap Retry.",
        fallback: "This collection could not be loaded. Please try again.",
      }));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [collection, attempt]);

  const tracks = collection === "trending" ? data?.trending_tracks ?? [] : data?.new_tracks ?? [];
  const releases = data?.new_releases ?? [];
  const empty = collection === "releases" ? releases.length === 0 : tracks.length === 0;

  return (
    <Screen>
      <Text style={styles.title}>{info.title}</Text>
      <Text style={styles.subtitle}>{info.subtitle}</Text>
      {loading ? <LoadingState title="Loading collection" /> :
        error ? <ErrorState message={error} onRetry={() => setAttempt(value => value + 1)} /> :
        empty ? <EmptyState title="Nothing here yet" message="Check back soon for more music." /> :
        collection === "releases" ? (
          <View style={styles.grid}>
            {releases.map(release => <ReleaseCard key={release.id} release={release}
              onPress={() => navigation.navigate("ReleaseDetails", { releaseID: release.id })} />)}
          </View>
        ) : (
          <View>
            {tracks.map((track, index) => <CatalogTrackRow key={track.id} track={track} index={index + 1}
              onPress={() => playTrackQueue({
                track, queue: tracks,
                source: { type: "home", id: collection === "trending" ? "trending" : "new-music", title: info.title },
              })} />)}
          </View>
        )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { color: colors.textPrimary, fontSize: 28, fontWeight: "800", marginTop: spacing.lg },
  subtitle: { color: colors.textSecondary, fontSize: 14, marginTop: spacing.sm, marginBottom: spacing.xl },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg },
});
