import { useCallback, useRef, useState } from "react";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { getArtistProfile, getArtistFollowStatus, followArtist, unfollowArtist } from "../../api/artists";
import { useAuth } from "../../context/AuthContext";
import { usePlayTrackQueue } from "../../hooks/usePlayTrackQueue";
import type { ArtistProfile, ArtistFollowStatus } from "../../types/artist";
import type { RootStackParamList } from "../../navigation/types";
import { Artwork } from "../music/Artwork";
import { CatalogTrackRow } from "../music/CatalogTrackRow";
import { LoadingState, ErrorState } from "../states";
import { colors } from "../../theme";

export function NowPlayingArtist({ artistID }: { artistID: number }) {
  const { user, artist: ownArtist, status } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const play = usePlayTrackQueue();
  const [profile, setProfile] = useState<ArtistProfile | null>(null);
  const [follow, setFollow] = useState<ArtistFollowStatus | null>(null);
  const [error, setError] = useState("");
  const [followError, setFollowError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  const pending = useRef(false);
  useFocusEffect(useCallback(() => {
    const version = ++generation.current;
    setError(""); setFollowError(""); setFollow(null);
    void getArtistProfile(artistID).then(result => {
      if (generation.current === version) setProfile(result);
    }).catch(() => { if (generation.current === version) setError("Artist details could not load. Check your connection."); });
    if (status === "authenticated") void getArtistFollowStatus(artistID).then(result => {
      if (generation.current === version) setFollow(result);
    }).catch(() => { if (generation.current === version) setFollowError("Couldn't load follow status. Tap Retry."); });
    return () => { generation.current++; };
  }, [artistID, status, user?.id, attempt]));

  const toggleFollow = async () => {
    if (status !== "authenticated") { navigation.navigate("LoginGate", { message: "Sign in to follow this artist." }); return; }
    if (!follow || pending.current || ownArtist?.id === artistID) return;
    const version = generation.current;
    pending.current = true; setBusy(true); setFollowError("");
    try {
      const result = follow.is_following ? await unfollowArtist(artistID) : await followArtist(artistID);
      if (generation.current === version) setFollow(result);
    } catch { if (generation.current === version) setFollowError("Couldn't update follow status. Please try again."); }
    finally { pending.current = false; setBusy(false); }
  };
  if (!profile) return error ? <ErrorState message={error} onRetry={() => setAttempt(value => value + 1)} /> : <LoadingState title="Loading artist" />;
  const tracks = profile.tracks.filter(track => track.artist_id === artistID && track.audio_url?.trim());
  return <View style={styles.section}>
    <Text style={styles.heading}>About the artist</Text>
    <View style={styles.card}>
      <View style={styles.row}>
        <Artwork uri={profile.artist.profile_image_url} label={profile.artist.name} size={64} radiusValue={32} />
        <View style={styles.copy}>
          <Text style={styles.name}>{profile.artist.name}</Text>
          {follow && <Text style={styles.muted}>{follow.follower_count.toLocaleString()} followers</Text>}
        </View>
      </View>
      <Text style={styles.bio}>{profile.artist.bio?.trim() || "This artist hasn't added a bio yet."}</Text>
      {ownArtist?.id !== artistID && <Pressable accessibilityRole="button"
        accessibilityLabel={follow?.is_following ? "Unfollow artist" : "Follow artist"}
        disabled={busy || (status === "authenticated" && !follow)} onPress={() => void toggleFollow()}
        style={[styles.textAction, (busy || (status === "authenticated" && !follow)) && { opacity: 0.5 }]}>
        <Text style={styles.buttonText}>{busy ? "Updating…" : follow?.is_following ? "Following" : "Follow"}</Text>
      </Pressable>}
      {followError ? <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={styles.button}><Text style={styles.error}>{followError} Retry</Text></Pressable> : null}
    </View>
    <Text style={styles.heading}>More from {profile.artist.name}</Text>
    {tracks.slice(0, 3).map((track, index) => <View key={track.id} style={{borderWidth:0,borderColor:"transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,borderRadius:10,paddingHorizontal:10,backgroundColor:"rgba(129,140,248,0.08)"}}><CatalogTrackRow track={track} index={index + 1}
      onPress={() => play({ track, queue: tracks, source: { type: "artist", id: artistID, title: profile.artist.name } })} /></View>)}
    {!tracks.length && <Text style={styles.muted}>No playable songs are available for this artist yet.</Text>}
    <Pressable accessibilityRole="button" style={styles.textAction} onPress={() => navigation.navigate("ArtistDetails", { artistID })}>
      <Text style={styles.buttonText}>View artist</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  section: { paddingTop: 24, gap: 12 },
  heading: { color: colors.textPrimary, fontSize: 20, fontWeight: "800", marginTop: 12 },
  card: { backgroundColor: colors.nightshade, shadowColor: "#9CA3AF", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.3, shadowRadius: 6, elevation: 4, borderRadius: 10, padding: 18, gap: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 14 },
  copy: { flex: 1 }, name: { color: colors.textPrimary, fontSize: 21, fontWeight: "800" },
  muted: { color: colors.textSecondary, fontSize: 13, marginTop: 4 },
  bio: { color: colors.textSecondary, fontSize: 14, lineHeight: 22 },
  button: { backgroundColor: "rgba(129,140,248,0.12)", alignSelf: "flex-start", borderWidth: 0, borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4, borderRadius: 10, paddingHorizontal: 22, minHeight: 44, justifyContent: "center" },
  textAction: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 4 },
  buttonText: { color: colors.textPrimary, fontSize: 14, fontWeight: "800" },
  error: { color: colors.error, paddingVertical: 12 },
});
