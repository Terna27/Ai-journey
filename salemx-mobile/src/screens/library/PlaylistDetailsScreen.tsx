import { useCallback, useLayoutEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useFocusEffect } from "@react-navigation/native";

import { useAuth } from "../../context/AuthContext";
import { PlaylistCollaborationPanel } from "../../components/playlists/PlaylistCollaborationPanel";
import { AddPlaylistSongsSheet } from "../../components/playlists/AddPlaylistSongsSheet";
import { getAPIErrorMessage } from "../../api/errorMessages";
import {
  deletePlaylist,
  getPlaylist,
  removeTrackFromPlaylist,
} from "../../api/playlists";
import { Screen } from "../../components/layout/Screen";
import { CatalogTrackRow } from "../../components/music/CatalogTrackRow";
import { EmptyState, ErrorState, LoadingState } from "../../components/states";
import { usePlayTrackQueue } from "../../hooks/usePlayTrackQueue";
import type { RootStackParamList } from "../../navigation/types";
import { colors, radius, spacing } from "../../theme";
import type { PlaylistDetails } from "../../types/playlist";

type Props = NativeStackScreenProps<RootStackParamList, "PlaylistDetails">;

export function PlaylistDetailsScreen({ route, navigation }: Props) {
  const { playlistID } = route.params;
  const { user } = useAuth();
  const [adding, setAdding] = useState(false);
  const [details, setDetails] = useState<PlaylistDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const playTrackQueue = usePlayTrackQueue();

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setDetails(await getPlaylist(playlistID));
    } catch (loadError) {
      setError(
        getAPIErrorMessage(loadError, {
          fallback: "Unable to load this playlist.",
        }),
      );
    } finally {
      setLoading(false);
    }
  }, [playlistID]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useLayoutEffect(() => {
    navigation.setOptions({ title: details?.playlist.name ?? "Playlist" });
  }, [details?.playlist.name, navigation]);

  const isOwner = Boolean(details && Number(user?.id) === details.playlist.user_id);
  const canAdd = isOwner || details?.can_add_tracks === true;

  function confirmRemoveTrack(trackID: number, title: string) {
    Alert.alert(
      "Remove from playlist?",
      `${title} will be removed from this playlist.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            void removeTrackFromPlaylist(playlistID, trackID)
              .then(() =>
                setDetails((current) =>
                  current
                    ? {
                        ...current,
                        tracks: current.tracks.filter(
                          (track) => track.id !== trackID,
                        ),
                      }
                    : current,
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

  function confirmDelete() {
    if (!details) return;
    Alert.alert(
      "Delete playlist?",
      `“${details.playlist.name}” and its track list will be deleted.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void deletePlaylist(playlistID)
              .then(() => navigation.goBack())
              .catch((actionError) =>
                Alert.alert(
                  "Could not delete playlist",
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
      {loading ? <LoadingState title="Loading playlist" /> : null}
      {!loading && error ? (
        <ErrorState message={error} onRetry={() => void load()} />
      ) : null}
      {!loading && !error && details ? (
        <>
          <Text style={styles.eyebrow}>PLAYLIST</Text>
          <Text style={styles.title}>{details.playlist.name}</Text>
          <View style={styles.metaRow}>
            <Text style={styles.badge}>
              {details.playlist.is_public ? "PUBLIC" : "PRIVATE"}
            </Text>
            <Text style={styles.count}>
              {details.tracks.length}{" "}
              {details.tracks.length === 1 ? "track" : "tracks"}
            </Text>
          </View>
          {details.playlist.description ? (
            <Text style={styles.description}>
              {details.playlist.description}
            </Text>
          ) : null}

          {isOwner && <Pressable
            onPress={confirmDelete}
            style={({ pressed }) => [
              styles.deleteButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.deleteText}>Delete playlist</Text>
          </Pressable>}

          <Pressable accessibilityRole="button" onPress={() => void load()} style={styles.actionButton}><Text style={styles.actionText}>Refresh playlist</Text></Pressable>
          {canAdd && <>
            <Pressable accessibilityRole="button" onPress={() => setAdding(true)} style={styles.actionButton}><Text style={styles.actionText}>Add songs</Text></Pressable>
            <AddPlaylistSongsSheet visible={adding} playlistID={playlistID} existingIDs={details.tracks.map(track => track.id)} onClose={() => setAdding(false)} onAdded={track => setDetails(current => current && !current.tracks.some(item => item.id === track.id) ? { ...current, tracks: [...current.tracks, track] } : current)} />
            <PlaylistCollaborationPanel playlistID={playlistID} name={details.playlist.name} onChanged={() => void load()} onLeft={() => navigation.goBack()} />
          </>}
          <View style={styles.list}>
            {details.tracks.length === 0 ? (
              <EmptyState
                symbol="♫"
                title="This playlist is empty"
                message={canAdd ? "Use Add songs to build this playlist." : "The owner has not added songs yet."}
              />
            ) : null}
            {details.tracks.map((track, index) => (
              <CatalogTrackRow
                key={track.id}
                track={track}
                index={index + 1}
                onPress={() =>
                  playTrackQueue({
                    track,
                    queue: details.tracks,
                    source: {
                      type: "playlist",
                      id: details.playlist.id,
                      title: details.playlist.name,
                    },
                  })
                }
                onRemoveFromPlaylist={isOwner ? () => confirmRemoveTrack(track.id, track.song_title) : undefined}
              />
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actionButton: { minHeight: 44, justifyContent: "center", marginTop: 12 },
  actionText: { color: colors.primaryOrange, fontWeight: "800" },
  eyebrow: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.4,
  },
  title: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 28,
    fontWeight: "900",
  },
  metaRow: {
    marginTop: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    color: colors.primaryOrange,
    backgroundColor: "rgba(129,140,248,0.12)",
    fontSize: 9,
    fontWeight: "800",
  },
  count: { color: colors.textMuted, fontSize: 10 },
  description: {
    marginTop: spacing.md,
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 17,
  },
  deleteButton: {
    alignSelf: "flex-start",
    marginTop: spacing.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.sm,
  },
  deleteText: { color: colors.error, fontSize: 10, fontWeight: "800" },
  list: { marginTop: spacing.xl },
  pressed: { opacity: 0.72 },
});
