import { useCallback, useState } from "react";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getPodcastListeningHistory } from "../../api/podcasts";
import { useAuth } from "../../context/AuthContext";
import { usePlayTrackQueue } from "../../hooks/usePlayTrackQueue";
import { usePlayPodcastEpisode } from "../../hooks/usePlayPodcastEpisode";
import type { RootStackParamList } from "../../navigation/types";
import type { MusicTrack } from "../../types/music";
import type { ListeningHistoryItem } from "../../types/playback";
import type { PodcastListeningHistoryItem } from "../../types/podcast";
import { loadMix, loadMostPlayed, mixes, mixKey, personalKey, readCache, writeCache, type LastMix, type MixID } from "../../utils/homeMixes";
import { Artwork } from "../music/Artwork";
import { colors, radius, shadows } from "../../theme";
import { formatDisplayLabel } from "../../utils/displayLabels";

type Personal = { lastMix: LastMix | null; podcast: PodcastListeningHistoryItem | null; favourite: ListeningHistoryItem | null };
const empty: Personal = { lastMix: null, podcast: null, favourite: null };

export function PersonalHomeCards() {
  const { user, status } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const play = usePlayTrackQueue();
  const playPodcast = usePlayPodcastEpisode();
  const [covers, setCovers] = useState<Partial<Record<MixID, MusicTrack>>>({});
  const [personal, setPersonal] = useState<Personal>(empty);
  const [owner, setOwner] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const userID = status === "authenticated" ? user?.id : undefined;
  // Account switches must never display another listener's cached details.
  const data = owner === userID ? personal : empty;

  useFocusEffect(useCallback(() => {
    let active = true;
    setFailed(false); setLoading(true);
    const loadCover = async (id: MixID) => {
      const cached = await readCache<MusicTrack[]>(mixKey(id));
      if (active && Array.isArray(cached)) setCovers(value => ({ ...value, [id]: cached[0] }));
      try {
        const tracks = await loadMix(id);
        if (active) setCovers(value => ({ ...value, [id]: tracks[0] }));
      } catch { if (active) setFailed(true); }
    };
    const loadPersonal = async () => {
      if (userID === undefined) { setPersonal(empty); setOwner(null); return; }
      const [cached, lastMix] = await Promise.all([
        readCache<Personal>(personalKey(userID, "cards")),
        readCache<LastMix>(personalKey(userID, "last-mix")),
      ]);
      if (!active) return;
      const next: Personal = { ...empty, ...cached, lastMix };
      setOwner(userID); setPersonal(next);
      const results = await Promise.allSettled([
        getPodcastListeningHistory(1), loadMostPlayed(() => active),
      ]);
      if (!active) return;
      if (results[0].status === "fulfilled") next.podcast = results[0].value[0] ?? null;
      if (results[1].status === "fulfilled") next.favourite = results[1].value;
      if (results.some(result => result.status === "rejected")) setFailed(true);
      setPersonal({ ...next });
      await writeCache(personalKey(userID, "cards"), next);
    };
    void Promise.allSettled([loadCover("afromix"), loadCover("partyjam"), loadPersonal()])
      .then(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userID, attempt]));

  const requireLogin = () => {
    if (userID !== undefined) return false;
    navigation.navigate("LoginGate", { message: "Sign in to see your personal listening cards." });
    return true;
  };
  const openLastMix = () => {
    if (requireLogin()) return;
    const source = data.lastMix?.source;
    if (source?.type === "playlist" && Number(source.id) > 0) navigation.navigate("PlaylistDetails", { playlistID: Number(source.id) });
    else if (source?.type === "mood" && source.id) navigation.navigate("MoodDetails", { slug: String(source.id), name: source.title || "Mix" });
    else if (source?.id === "afromix" || source?.id === "partyjam") navigation.navigate("HomeMix", { mix: source.id });
    else navigation.navigate("HomeMix", { mix: "afromix" });
  };
  const emptyLabel = (message: string) => userID === undefined ? "Sign in to discover yours" : loading ? "Loading your history…" : failed ? "History unavailable — retry below" : message;
  const cards = [
    ...(["afromix", "partyjam"] as MixID[]).map(id => ({
      title: mixes[id].title, subtitle: covers[id]?.artist_name || mixes[id].description,
      artwork: covers[id]?.image_url, color: id === "afromix" ? "#174D41" : "#713443",
      onPress: () => navigation.navigate("HomeMix", { mix: id }),
    })),
    { title: "Last mix played", subtitle: data.lastMix ? `${formatDisplayLabel(data.lastMix.source.title) || "Mix"} · ${data.lastMix.track.artist_name}` : emptyLabel("Play a mix to start"),
      artwork: data.lastMix?.track.image_url, color: "#254D70", onPress: openLastMix },
    { title: "Last podcast", subtitle: data.podcast?.episode.title || emptyLabel("Find your next podcast"),
      artwork: data.podcast?.episode.artwork_url || data.podcast?.podcast.artwork_url, color: "#4338CA",
      onPress: () => {
        if (requireLogin()) return;
        const item = data.podcast;
        if (item) playPodcast(item.podcast, item.episode, [item.episode], item.completed ? 0 : item.last_position_ms / 1000);
        else navigation.navigate("Podcasts");
      } },
    { title: "Your most-played", subtitle: data.favourite ? `${data.favourite.music.song_title} · ${data.favourite.music.artist_name}` : emptyLabel("Keep listening to find yours"),
      artwork: data.favourite?.music.image_url, color: "#784021",
      onPress: () => {
        if (requireLogin()) return;
        if (data.favourite) play({ track: data.favourite.music, queue: [data.favourite.music], source: { type: "home", id: "most-played", title: "Your most-played" } });
        else navigation.navigate("RecentlyPlayed");
      } },
  ];

  return (
    <View style={styles.section}>
      <View style={styles.headerRow}>
        <Text style={styles.heading}>Made for your listening</Text>
        <Text style={styles.headerTag}>✦ Personal</Text>
      </View>
      <View style={styles.grid}>
        {cards.map((card, index) => (
          <Pressable
            key={card.title}
            accessibilityRole="button"
            accessibilityLabel={`${card.title}. ${card.subtitle}`}
            onPress={card.onPress}
            style={({ pressed }) => [
              styles.card,
              index >= 2 && styles.fullWidthCard,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.copy}>
              <Text numberOfLines={1} style={styles.title}>
                {card.title}
              </Text>
              <Text numberOfLines={2} style={styles.subtitle}>
                {card.subtitle}
              </Text>
            </View>
            <Artwork
              uri={card.artwork}
              label={`${card.title} artwork`}
              size={52}
              radiusValue={radius.tile}
            />
          </Pressable>
        ))}
      </View>
      {failed ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setAttempt((value) => value + 1)}
          style={styles.retry}
        >
          <Text style={styles.notice}>
            Some cards couldn't refresh. Showing saved details. Tap to retry.
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 24, marginBottom: 12 },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  heading: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
  headerTag: {
    color: colors.accentTurquoise,
    fontSize: 11,
    fontWeight: "800",
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  card: {
    width: "48%",
    flexGrow: 1,
    height: 76,
    borderRadius: radius.card,
    backgroundColor: colors.cardGraphite,
    borderWidth: 0,
    borderColor: "transparent",
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    ...shadows.card,
  },
  fullWidthCard: {
    width: "100%",
  },
  copy: { flex: 1, minWidth: 0 },
  title: {
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 10.5,
    lineHeight: 14,
    marginTop: 3,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.98 }],
  },
  retry: { paddingVertical: 12, minHeight: 44 },
  notice: { color: colors.textSecondary, fontSize: 12 },
});
