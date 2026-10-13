import { useCallback, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { JoinPlaylistPanel } from "../../components/playlists/JoinPlaylistPanel";
import { getAPIErrorMessage } from "../../api/errorMessages";
import { createPlaylist, getMyPlaylists } from "../../api/playlists";
import { Screen } from "../../components/layout/Screen";
import { EmptyState, ErrorState, LoadingState } from "../../components/states";
import { useAuth } from "../../context/AuthContext";
import type { RootStackParamList } from "../../navigation/types";
import { colors, radius, spacing } from "../../theme";
import type { Playlist } from "../../types/playlist";

const NAME_MAX_LENGTH = 120;

export function PlaylistsScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formMessage, setFormMessage] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      setPlaylists(await getMyPlaylists());
    } catch (loadError) {
      setError(
        getAPIErrorMessage(loadError, {
          fallback: "Unable to load your playlists.",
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

  async function handleCreate() {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormMessage("Please enter a playlist name.");
      return;
    }

    try {
      setCreating(true);
      setFormMessage("");
      const created = await createPlaylist({
        name: trimmedName,
        description: description.trim(),
        is_public: isPublic,
      });
      setPlaylists((current) => [created, ...current]);
      setName("");
      setDescription("");
      setIsPublic(false);
      setFormMessage(`Created “${created.name}”.`);
    } catch (createError) {
      setFormMessage(
        getAPIErrorMessage(createError, {
          fallback: "Unable to create the playlist.",
        }),
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <Screen>
      <Text style={styles.eyebrow}>YOUR LIBRARY</Text>
      <View style={styles.headingRow}>
        <Text style={styles.title}>Playlists</Text>
        <Text style={styles.count}>
          {playlists.length} {playlists.length === 1 ? "playlist" : "playlists"}
        </Text>
      </View>

      {!user?.email_verified ? (
        <EmptyState
          symbol="✉"
          title="Verify your email address"
          message="Playlist creation requires a verified email address."
        />
      ) : (
        <View style={styles.form}>
          <Text style={styles.formTitle}>Create a playlist</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={NAME_MAX_LENGTH}
            editable={!creating}
            placeholder="Playlist name"
            placeholderTextColor={colors.textMuted}
            style={styles.input}
          />
          <TextInput
            value={description}
            onChangeText={setDescription}
            editable={!creating}
            multiline
            placeholder="Description (optional)"
            placeholderTextColor={colors.textMuted}
            style={[styles.input, styles.description]}
          />
          <View style={styles.switchRow}>
            <View style={styles.switchCopy}>
              <Text style={styles.switchTitle}>Public playlist</Text>
              <Text style={styles.switchSubtitle}>
                {isPublic ? "Anyone can view it" : "Only you can view it"}
              </Text>
            </View>
            <Switch
              value={isPublic}
              onValueChange={setIsPublic}
              disabled={creating}
              trackColor={{ false: colors.border, true: colors.primaryOrange }}
            />
          </View>
          {formMessage ? (
            <Text style={styles.message}>{formMessage}</Text>
          ) : null}
          <Pressable
            disabled={creating}
            onPress={() => void handleCreate()}
            style={({ pressed }) => [
              styles.createButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.createText}>
              {creating ? "Creating…" : "Create playlist"}
            </Text>
          </Pressable>
        </View>
      )}

      {user?.email_verified && <JoinPlaylistPanel onJoined={id => navigation.navigate("PlaylistDetails", { playlistID: id })} />}
      <View style={styles.collection}>
        {loading ? <LoadingState title="Loading playlists" /> : null}
        {!loading && error ? (
          <ErrorState message={error} onRetry={() => void load()} />
        ) : null}
        {!loading && !error && playlists.length === 0 ? (
          <EmptyState
            symbol="≡"
            title="No playlists yet"
            message="Create your first collection above."
          />
        ) : null}
        {!loading &&
          !error &&
          playlists.map((playlist) => (
            <Pressable
              key={playlist.id}
              onPress={() =>
                navigation.navigate("PlaylistDetails", {
                  playlistID: playlist.id,
                })
              }
              style={({ pressed }) => [
                styles.playlist,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.cover}>
                <Text style={styles.coverText}>♫</Text>
              </View>
              <View style={styles.playlistCopy}>
                <Text numberOfLines={1} style={styles.playlistName}>
                  {playlist.name}
                </Text>
                <Text style={styles.playlistMeta}>
                  {playlist.is_collaborative ? "Collaborative · " : ""}{Number(user?.id) === playlist.user_id ? "Your playlist" : "Joined playlist"} · {playlist.is_public ? "Public" : "Private"}
                </Text>
                {playlist.description ? (
                  <Text numberOfLines={2} style={styles.playlistDescription}>
                    {playlist.description}
                  </Text>
                ) : null}
              </View>
              <Text style={styles.arrow}>›</Text>
            </Pressable>
          ))}
      </View>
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
  },
  title: { color: colors.textPrimary, fontSize: 28, fontWeight: "900" },
  count: { color: colors.textMuted, fontSize: 10 },
  form: {
    gap: spacing.md,
    padding: spacing.lg,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  formTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  input: {
    minHeight: 46,
    paddingHorizontal: spacing.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.sm,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    fontSize: 12,
  },
  description: {
    minHeight: 76,
    paddingTop: spacing.md,
    textAlignVertical: "top",
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  switchCopy: { flex: 1 },
  switchTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: "700" },
  switchSubtitle: { marginTop: 2, color: colors.textMuted, fontSize: 9 },
  message: { color: colors.textSecondary, fontSize: 10 },
  createButton: {
    minHeight: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    backgroundColor: colors.primaryOrange,
  },
  createText: { color: colors.textPrimary, fontSize: 11, fontWeight: "800" },
  collection: { gap: spacing.sm, marginTop: spacing.xl },
  playlist: {
    minHeight: 84,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  cover: {
    width: 54,
    height: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    backgroundColor: "rgba(201,160,184,0.12)",
  },
  coverText: { color: colors.primaryOrange, fontSize: 22, fontWeight: "800" },
  playlistCopy: { flex: 1 },
  playlistName: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  playlistMeta: {
    marginTop: 3,
    color: colors.primaryOrange,
    fontSize: 9,
    fontWeight: "700",
  },
  playlistDescription: { marginTop: 3, color: colors.textMuted, fontSize: 9 },
  arrow: { color: colors.textMuted, fontSize: 24 },
  pressed: { opacity: 0.72 },
});
