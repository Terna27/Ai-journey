import { useCallback, useState } from "react";
import {
  ActivityIndicator, Alert, FlatList, Pressable, StyleSheet,
  Text, useWindowDimensions, View,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { VideoView, useVideoPlayer } from "expo-video";
import {
  deleteReelDraft, loadReelDrafts, type ReelDraft,
} from "../api/reelDrafts";
import type { RootStackParamList } from "../navigation/types";
import { useScreenTopSpacing } from "../components/layout/Screen";

function DraftTile({
  draft, width, onOpen, onDelete,
}: {
  draft: ReelDraft;
  width: number;
  onOpen: () => void;
  onDelete: () => void;
}) {
  // Preview is muted and paused; playback starts only in the editor.
  const player = useVideoPlayer(draft.video.uri, (instance) => {
    instance.muted = true;
    instance.pause();
  });
  const duration = Math.max(0, draft.trimEndMS - draft.trimStartMS);
  return (
    <View style={[styles.tile, { width }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Edit draft ${draft.caption || "Untitled Reel"}`}
        onPress={onOpen}
      >
        <View style={styles.preview}>
          <VideoView
            player={player}
            style={StyleSheet.absoluteFill}
            nativeControls={false}
            contentFit="contain"
          />
          <View style={styles.durationBadge}>
            <Text style={styles.durationText}>{Math.ceil(duration / 1000)}s</Text>
          </View>
          <View style={styles.editBadge}>
            <Text style={styles.editText}>Tap to edit</Text>
          </View>
        </View>
        <Text numberOfLines={1} style={styles.caption}>
          {draft.caption.trim() || "Untitled Reel"}
        </Text>
        <Text style={styles.date}>
          {new Date(draft.updatedAt).toLocaleDateString()}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Delete draft ${draft.caption || "Untitled Reel"}`}
        onPress={onDelete}
        style={styles.deleteButton}
      >
        <Text style={styles.deleteText}>Delete</Text>
      </Pressable>
    </View>
  );
}

export function ReelDraftsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const topPadding = useScreenTopSpacing();
  const [drafts, setDrafts] = useState<ReelDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { width } = useWindowDimensions();
  const tileWidth = Math.max(100, (width - 44) / 2);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setDrafts(await loadReelDrafts());
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load drafts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void refresh();
  }, [refresh]));

  const confirmDelete = (draft: ReelDraft) => {
    Alert.alert("Delete draft?", "This removes the saved video and its edits from this device.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: () => {
          void deleteReelDraft(draft.id)
            .then(refresh)
            .catch((cause) => setError(cause instanceof Error ? cause.message : "Could not delete draft."));
        },
      },
    ]);
  };

  return (
    <View style={[styles.screen, { paddingTop: topPadding }]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={() => navigation.goBack()}>
          <Text style={styles.back}>‹ Back</Text>
        </Pressable>
        <Text style={styles.title}>Reel drafts ({drafts.length})</Text>
        <View style={{ width: 48 }} />
      </View>
      <Text style={styles.hint}>Choose a draft to continue editing. Drafts are private until posted.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {loading ? (
        <ActivityIndicator style={{ marginTop: 30 }} color="#FF4D79" />
      ) : (
        <FlatList
          data={drafts}
          keyExtractor={(draft) => draft.id}
          numColumns={2}
          contentContainerStyle={styles.grid}
          columnWrapperStyle={{ gap: 12 }}
          ListEmptyComponent={<Text style={styles.empty}>No saved drafts yet. Create a Reel and tap Save to drafts.</Text>}
          renderItem={({ item }) => (
            <DraftTile
              draft={item}
              width={tileWidth}
              onOpen={() => navigation.navigate("CreateReel", { draftId: item.id })}
              onDelete={() => confirmDelete(item)}
            />
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#15151B" },
  header: { paddingHorizontal: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  back: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "800" },
  hint: { color: "#AAA9B6", fontSize: 12, marginHorizontal: 16, marginTop: 16, marginBottom: 12 },
  grid: { paddingHorizontal: 16, paddingBottom: 32 },
  tile: { backgroundColor: "#262630", borderRadius: 12, overflow: "hidden", marginBottom: 14, paddingBottom: 8 },
  preview: { height: 210, backgroundColor: "#101016", overflow: "hidden" },
  durationBadge: { position: "absolute", right: 8, top: 8, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 5, backgroundColor: "#0009" },
  durationText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  editBadge: { position: "absolute", bottom: 8, left: 8, backgroundColor: "#000A", paddingHorizontal: 7, paddingVertical: 4, borderRadius: 5 },
  editText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  caption: { color: "#FFFFFF", fontWeight: "700", marginHorizontal: 9, marginTop: 8 },
  date: { color: "#B5B4C0", fontSize: 11, marginHorizontal: 9, marginTop: 3 },
  deleteButton: { marginHorizontal: 9, marginTop: 9, backgroundColor: "#4A2B39", borderRadius: 7, paddingVertical: 7, alignItems: "center" },
  deleteText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  error: { color: "#FF8899", marginHorizontal: 16, marginBottom: 12 },
  empty: { color: "#AAA9B6", textAlign: "center", marginTop: 45, paddingHorizontal: 22 },
});
