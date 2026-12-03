import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getMusic } from "../../../api/music";
import { useAuth } from "../../../context/AuthContext";
import { useReelAudioPreview } from "../../../hooks/useReelAudioPreview";
import type { MusicTrack } from "../../../types/music";
import type { EditorAudioTrack } from "../../../types/editor";
import {
  buildEditorAudioTrackFromMusicTrack,
  validateReelAudioTrack,
} from "../../../utils/reelAudioSelection";

type Props = {
  visible: boolean;
  onClose: () => void;
  currentTrack: EditorAudioTrack | null;
  onSelectTrack: (track: EditorAudioTrack | null) => void;
  videoDurationMS: number;
};

export function MusicCatalogueModal({
  visible,
  onClose,
  currentTrack,
  onSelectTrack,
  videoDurationMS,
}: Props) {
  const { artist } = useAuth();
  const [query, setQuery] = useState("");
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [selectionError, setSelectionError] = useState("");

  const audioPreview = useReelAudioPreview();

  const handleClose = () => {
    audioPreview.stop();
    setSelectionError("");
    onClose();
  };

  useEffect(() => {
    if (!visible) {
      audioPreview.stop();
      setSelectionError("");
    }
  }, [visible, audioPreview.stop]);

  useEffect(() => {
    return () => {
      audioPreview.stop();
    };
  }, [audioPreview.stop]);

  useEffect(() => {
    if (!visible) {
      return;
    }

    let active = true;
    setLoading(true);
    setError("");

    getMusic({ search: query.trim() || undefined, limit: 30 })
      .then((res) => {
        if (active) setTracks(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load music");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [visible, query]);

  const handleSelect = (track: MusicTrack) => {
    audioPreview.stop();
    const eligibility = validateReelAudioTrack(track, {
      viewerArtistID: artist?.id ?? null,
    });
    if (!eligibility.eligible) {
      setSelectionError(eligibility.reason);
      return;
    }

    setSelectionError("");
    const newTrack = buildEditorAudioTrackFromMusicTrack(eligibility.track, {
      videoDurationMS,
      volume: currentTrack?.volume,
    });
    onSelectTrack(newTrack);
    onClose();
  };

  const handleRemove = () => {
    audioPreview.stop();
    onSelectTrack(null);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleClose}>
      <View style={styles.modalContainer}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable hitSlop={10} onPress={handleClose} style={styles.closeBtn}>
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.headerTitle}>Add Background Sound</Text>
          {currentTrack ? (
            <Pressable onPress={handleRemove} style={styles.removeBtn}>
              <Text style={styles.removeBtnText}>Remove</Text>
            </Pressable>
          ) : (
            <View style={{ width: 40 }} />
          )}
        </View>

        {/* Preview / Eligibility Error Banner */}
        {(selectionError || audioPreview.error) ? (
          <View style={styles.previewErrorBanner}>
            <Ionicons name="alert-circle-outline" size={16} color="#F87171" />
            <Text style={styles.previewErrorText}>{selectionError || audioPreview.error}</Text>
          </View>
        ) : null}

        {/* Search Input */}
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color="rgba(255,255,255,0.4)" />
          <TextInput
            placeholder="Search tracks or artists..."
            placeholderTextColor="rgba(255,255,255,0.4)"
            value={query}
            onChangeText={setQuery}
            style={styles.searchInput}
            autoCapitalize="none"
          />
          {query ? (
            <Pressable onPress={() => setQuery("")}>
              <Ionicons name="close-circle" size={16} color="rgba(255,255,255,0.4)" />
            </Pressable>
          ) : null}
        </View>

        {/* Tracks List */}
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#7C3AED" />
          </View>
        ) : error ? (
          <View style={styles.centerBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : (
          <FlatList
            data={tracks}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => {
              const isSelected = currentTrack?.musicID === item.id;
              const isPreviewing =
                audioPreview.previewing &&
                audioPreview.trackURL === item.audio_url;

              return (
                <View style={[styles.trackRow, isSelected && styles.trackRowSelected]}>
                  {/* Play preview button */}
                  <Pressable
                    onPress={() => {
                      if (isPreviewing) {
                        audioPreview.stop();
                      } else {
                        void audioPreview.preview(item.audio_url, 0, 15000);
                      }
                    }}
                    style={styles.playIconBtn}
                  >
                    <Ionicons
                      name={isPreviewing ? "pause" : "play"}
                      size={18}
                      color="#FFFFFF"
                    />
                  </Pressable>

                  {/* Track Info */}
                  <Pressable style={styles.trackDetails} onPress={() => handleSelect(item)}>
                    <Text numberOfLines={1} style={styles.trackTitle}>
                      {item.song_title}
                    </Text>
                    <Text numberOfLines={1} style={styles.trackArtist}>
                      {item.artist_name}
                    </Text>
                  </Pressable>

                  {/* Select button */}
                  <Pressable
                    onPress={() => handleSelect(item)}
                    style={[styles.selectBtn, isSelected && styles.selectBtnActive]}
                  >
                    <Ionicons
                      name={isSelected ? "checkmark" : "add"}
                      size={18}
                      color={isSelected ? "#FFFFFF" : "#A78BFA"}
                    />
                  </Pressable>
                </View>
              );
            }}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
    backgroundColor: "#131218",
  },
  header: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#22202E",
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  removeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  removeBtnText: {
    color: "#EF4444",
    fontSize: 13,
    fontWeight: "600",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#201E2E",
    marginHorizontal: 16,
    marginVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    height: 42,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    color: "#FFFFFF",
    fontSize: 14,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 30,
  },
  trackRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.06)",
    gap: 12,
  },
  trackRowSelected: {
    backgroundColor: "rgba(124, 58, 237, 0.15)",
    borderRadius: 8,
    paddingHorizontal: 6,
  },
  playIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#2B283D",
    alignItems: "center",
    justifyContent: "center",
  },
  trackDetails: {
    flex: 1,
  },
  trackTitle: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  trackArtist: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 12,
    marginTop: 2,
  },
  selectBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(124, 58, 237, 0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  selectBtnActive: {
    backgroundColor: "#7C3AED",
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  errorText: {
    color: "#EF4444",
    fontSize: 13,
  },
  previewErrorBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    gap: 8,
  },
  previewErrorText: {
    color: "#F87171",
    fontSize: 12,
    flex: 1,
  },
});
