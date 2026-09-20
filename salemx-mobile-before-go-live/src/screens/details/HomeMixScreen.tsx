import { useEffect, useState } from "react";
import { Text } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen } from "../../components/layout/Screen";
import { CatalogTrackRow } from "../../components/music/CatalogTrackRow";
import { EmptyState, ErrorState, LoadingState } from "../../components/states";
import { usePlayTrackQueue } from "../../hooks/usePlayTrackQueue";
import type { RootStackParamList } from "../../navigation/types";
import type { MusicTrack } from "../../types/music";
import { loadMix, mixes, mixKey, readCache } from "../../utils/homeMixes";
import { colors } from "../../theme";

export function HomeMixScreen({ route }: NativeStackScreenProps<RootStackParamList, "HomeMix">) {
  const { mix } = route.params;
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const play = usePlayTrackQueue();
  useEffect(() => {
    let active = true;
    setTracks([]); setLoading(true); setError(false);
    void (async () => {
      const cached = await readCache<MusicTrack[]>(mixKey(mix));
      if (active && Array.isArray(cached)) setTracks(cached);
      try { const fresh = await loadMix(mix); if (active) setTracks(fresh); }
      catch { if (active) setError(true); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [mix, attempt]);
  return <Screen>
    <Text style={{ color: colors.textSecondary, marginBottom: 16 }}>{mixes[mix].description}</Text>
    {error && <ErrorState message="Couldn't refresh this mix. Saved tracks are shown when available; playback needs a connection." onRetry={() => setAttempt(value => value + 1)} />}
    {loading && !tracks.length ? <LoadingState title="Loading mix" /> : null}
    {!loading && !error && !tracks.length ? <EmptyState title="This mix is waiting for music" message={mix === "afromix" ? "Add songs with an Afrobeat or Afrobeats genre to the catalog." : "Add songs to a Party mood in the catalog."} /> : null}
    {tracks.map((track, index) => <CatalogTrackRow key={track.id} track={track} index={index + 1}
      onPress={() => play({ track, queue: tracks, source: { type: "home", id: mix, title: mixes[mix].title } })} />)}
  </Screen>;
}
