import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenTopSpacing } from "../components/layout/Screen";
import { useNavigation, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RouteProp } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";

import { createReelUpload } from "../api/reelUpload";
import { composeVideoClips } from "../api/videoComposer";
import {
  deleteEditorDraft,
  loadEditorDraft,
  loadEditorDrafts,
  saveEditorDraft,
} from "../api/editorDrafts";
import { loadReelDrafts } from "../api/reelDrafts";
import { useVideoEditor } from "../hooks/useVideoEditor";
import { useEditorMusicPlayback } from "../hooks/useEditorMusicPlayback";
import type { RootStackParamList } from "../navigation/types";
import { colors } from "../theme";
import type {
  EditorClip,
  EditorProjectManifest,
  EditorToolType,
} from "../types/editor";

import { EditorHeader } from "../components/reels/editor/EditorHeader";
import { EditorVideoPreview } from "../components/reels/editor/EditorVideoPreview";
import { EditorPlaybackBar } from "../components/reels/editor/EditorPlaybackBar";
import { EditorTimeline } from "../components/reels/editor/EditorTimeline";
import { EditorToolbar } from "../components/reels/editor/EditorToolbar";
import { TrimToolSheet } from "../components/reels/editor/TrimToolSheet";
import { SplitToolSheet } from "../components/reels/editor/SplitToolSheet";
import { SpeedToolSheet } from "../components/reels/editor/SpeedToolSheet";
import { VolumeToolSheet } from "../components/reels/editor/VolumeToolSheet";
import { TextToolSheet } from "../components/reels/editor/TextToolSheet";
import { StickerToolSheet } from "../components/reels/editor/StickerToolSheet";
import { FilterToolSheet } from "../components/reels/editor/FilterToolSheet";
import { MusicCatalogueModal } from "../components/reels/editor/MusicCatalogueModal";
import { MusicEditSheet } from "../components/reels/editor/MusicEditSheet";
import { BeatSyncSheet } from "../components/reels/editor/BeatSyncSheet";
import { EditorExportModal } from "../components/reels/editor/EditorExportModal";

const MAX_REEL_DURATION_MS = 180_000;

export function CreateReelScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "CreateReel">>();
  const requestedDraftID = route.params?.draftId;

  const [activeDraftID, setActiveDraftID] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [exportStage, setExportStage] = useState<
    "validating" | "composing" | "uploading" | "done" | "error"
  >("validating");
  const [exportProgressText, setExportProgressText] = useState("");
  const [exportError, setExportError] = useState("");

  const [forceOpenCatalogue, setForceOpenCatalogue] = useState(false);
  const [musicEditSheetVisible, setMusicEditSheetVisible] = useState(false);

  const editor = useVideoEditor();

  // Background music playback synchronized with video editor playhead
  useEditorMusicPlayback({
    audioTrack: editor.audioTrack,
    isPlaying: editor.isPlaying,
    playheadMS: editor.playheadMS,
    disabled: editor.activeTool === "music" || musicEditSheetVisible || forceOpenCatalogue,
  });

  // Timer loop for video playback playhead progression
  useEffect(() => {
    if (!editor.isPlaying) return;

    const interval = setInterval(() => {
      editor.setPlayheadMS((prev) => {
        const next = prev + 100;
        if (next >= editor.totalDurationMS) {
          editor.setIsPlaying(false);
          return 0; // Loop or stop
        }
        return next;
      });
    }, 100);

    return () => clearInterval(interval);
  }, [editor.isPlaying, editor.totalDurationMS, editor.setPlayheadMS, editor.setIsPlaying]);

  // Handle draft loading
  useEffect(() => {
    if (!requestedDraftID) return;

    let active = true;
    (async () => {
      try {
        const project = await loadEditorDraft(requestedDraftID);
        if (project && active) {
          if (project.clips.length === 0) {
            Alert.alert(
              "Draft Unavailable",
              "The video files for this draft are no longer available on your device."
            );
            return;
          }
          setActiveDraftID(project.id);
          setCaption(project.caption);
          editor.loadProject(project);
          return;
        }

        // Check legacy drafts as fallback
        const legacyDrafts = await loadReelDrafts();
        const legacy = legacyDrafts.find((d) => d.id === requestedDraftID);
        if (legacy && active) {
          setActiveDraftID(legacy.id);
          setCaption(legacy.caption);
          const clip: EditorClip = {
            id: `clip-${Date.now()}`,
            uri: legacy.video.uri,
            name: legacy.video.fileName || "Draft Clip",
            durationMS: Math.round(legacy.video.duration ?? 15000),
            trimStartMS: legacy.trimStartMS,
            trimEndMS: legacy.trimEndMS,
            speed: 1.0,
            volume: legacy.originalAudioVolume,
            isMuted: legacy.originalAudioMuted,
          };
          editor.addClips([clip]);
        }
      } catch (err) {
        console.warn("Could not load draft:", err);
      }
    })();

    return () => {
      active = false;
    };
  }, [requestedDraftID]);

  // Add media from library
  const handleAddMedia = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission Required", "Media library access is needed to select videos.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        allowsMultipleSelection: true,
        quality: 1,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const newClips: EditorClip[] = result.assets
        .map((asset, idx) => {
          const rawDuration = Number(asset.duration ?? 0);
          const duration = rawDuration > 0 && rawDuration < 300 ? Math.round(rawDuration * 1000) : Math.round(rawDuration);
          if (!Number.isFinite(duration) || duration <= 0) return null;
          return {
            id: `clip-${Date.now()}-${idx}`,
            uri: asset.uri,
            name: asset.fileName || `Clip ${editor.clips.length + idx + 1}`,
            durationMS: duration,
            trimStartMS: 0,
            trimEndMS: duration,
            speed: 1.0,
            volume: 1.0,
            isMuted: false,
          };
        })
        .filter((c): c is EditorClip => c !== null);

      if (newClips.length > 0) {
        editor.addClips(newClips);
      }
    } catch (err) {
      Alert.alert("Error", "Could not pick video clip.");
    }
  };

  // Record video via camera
  const handleRecordVideo = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission Required", "Camera access is needed to record a video.");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["videos"],
        allowsEditing: false,
        videoMaxDuration: 180,
        quality: 1,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      const rawDuration = Number(asset.duration ?? 0);
      const duration = rawDuration > 0 && rawDuration < 300 ? Math.round(rawDuration * 1000) : Math.round(rawDuration);
      if (!Number.isFinite(duration) || duration <= 0) return;

      const clip: EditorClip = {
        id: `clip-${Date.now()}`,
        uri: asset.uri,
        name: asset.fileName || `Recorded Clip ${editor.clips.length + 1}`,
        durationMS: duration,
        trimStartMS: 0,
        trimEndMS: duration,
        speed: 1.0,
        volume: 1.0,
        isMuted: false,
      };

      editor.addClips([clip]);
    } catch (err) {
      Alert.alert("Error", "Could not record video.");
    }
  };

  // Save current project as a draft
  const handleSaveDraft = async () => {
    if (editor.clips.length === 0) return;
    try {
      const id = activeDraftID ?? `editor-draft-${Date.now()}`;
      const manifest: EditorProjectManifest = {
        id,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        caption,
        visibility: "PUBLIC",
        clips: editor.clips,
        audioTrack: editor.audioTrack,
        originalAudioVolume: editor.originalAudioVolume,
        originalAudioMuted: editor.originalAudioMuted,
        textOverlays: editor.textOverlays,
        stickers: editor.stickers,
        filter: editor.filter,
      };
      await saveEditorDraft(manifest);
      setActiveDraftID(id);
      Alert.alert("Draft Saved", "Your video project has been saved to drafts.");
    } catch (err) {
      Alert.alert("Draft Error", "Failed to save draft on device.");
    }
  };

  // Safe Close confirmation
  const handleClose = () => {
    if (editor.clips.length === 0) {
      navigation.goBack();
      return;
    }

    Alert.alert(
      "Unsaved Changes",
      "Do you want to save this video project to drafts before leaving?",
      [
        {
          text: "Save Draft",
          onPress: async () => {
            await handleSaveDraft();
            navigation.goBack();
          },
        },
        {
          text: "Discard",
          style: "destructive",
          onPress: () => navigation.goBack(),
        },
        { text: "Cancel", style: "cancel" },
      ]
    );
  };

  // Export and Upload workflow
  const handleExport = async () => {
    if (editor.clips.length === 0) {
      Alert.alert("No Clips", "Please add at least one video clip to export.");
      return;
    }

    if (editor.totalDurationMS <= 0) {
      Alert.alert("Invalid Duration", "The video project duration is too short.");
      return;
    }

    if (editor.totalDurationMS > MAX_REEL_DURATION_MS) {
      Alert.alert(
        "Duration Limit",
        "Reels cannot exceed 3 minutes (180s). Please trim your clips."
      );
      return;
    }

    setExportModalVisible(true);
    setExportStage("validating");
    setExportProgressText("Validating video project and settings...");
    setExportError("");

    try {
      // Step 1: Compose video clips
      setExportStage("composing");
      setExportProgressText("Composing clips and rendering sequence...");
      const composed = await composeVideoClips(editor.clips);

      // Step 2: Prepare Edit Manifest for server-side audio rendering & filter complex
      const manifestPayload = {
        clips: editor.clips.map((c) => ({
          name: c.name,
          start_ms: c.trimStartMS,
          end_ms: c.trimEndMS,
          speed: c.speed,
          volume: c.volume,
          is_muted: c.isMuted,
        })),
        filter: editor.filter !== "normal" ? editor.filter : undefined,
        filter_intensity: editor.filter !== "normal" ? editor.filterIntensity : undefined,
        text_overlays: editor.textOverlays.length > 0 ? editor.textOverlays : undefined,
        stickers: editor.stickers.length > 0 ? editor.stickers : undefined,
        audio_track: editor.audioTrack
          ? {
              music_id: editor.audioTrack.musicID,
              start_ms: editor.audioTrack.startMS,
              end_ms: editor.audioTrack.endMS,
              offset_ms: editor.audioTrack.offsetMS || 0,
              volume: editor.audioTrack.volume,
            }
          : undefined,
      };

      // Step 3: Pass additional clips if not locally pre-composed
      const clipFiles =
        !composed.isComposed && editor.clips.length > 1
          ? editor.clips.slice(1).map((c, i) => ({
              uri: c.uri,
              name: c.name || `salemx-clip-${i + 2}.mp4`,
              type: "video/mp4",
            }))
          : undefined;

      // Step 4: Upload to SalemX backend
      setExportStage("uploading");
      setExportProgressText("Uploading Reel to SalemX storage...");

      await createReelUpload({
        video: {
          uri: composed.uri,
          name: composed.name,
          type: "video/mp4",
        },
        clipFiles,
        caption,
        musicID: editor.audioTrack?.musicID ?? null,
        durationMS: Math.round(editor.totalDurationMS),
        musicStartMS: editor.audioTrack ? editor.audioTrack.startMS : null,
        musicEndMS: editor.audioTrack ? editor.audioTrack.endMS : null,
        musicVolume: editor.audioTrack ? editor.audioTrack.volume : 1.0,
        originalAudioVolume: editor.originalAudioVolume,
        originalAudioMuted: editor.originalAudioMuted,
        visibility: "PUBLIC",
        editManifest: JSON.stringify(manifestPayload),
      });

      // Step 5: Cleanup active draft
      if (activeDraftID) {
        try {
          await deleteEditorDraft(activeDraftID);
        } catch {
          // ignore draft cleanup failure
        }
      }

      setExportStage("done");
      setTimeout(() => {
        setExportModalVisible(false);
        navigation.replace("MyReels");
      }, 1200);
    } catch (err) {
      setExportStage("error");
      setExportError(err instanceof Error ? err.message : "Failed to export Reel.");
    }
  };

  const hasClips = editor.clips.length > 0;

  const handleSelectClip = (clipId: string) => {
    editor.selectClip(clipId);
    let accumulated = 0;
    for (const c of editor.clips) {
      const effDur = (c.trimEndMS - c.trimStartMS) / (c.speed || 1);
      if (c.id === clipId) {
        if (editor.playheadMS < accumulated || editor.playheadMS >= accumulated + effDur) {
          editor.setPlayheadMS(accumulated);
        }
        break;
      }
      accumulated += effDur;
    }
  };

  const selectedClipTimeline = useMemo(() => {
    let accumulated = 0;
    for (const c of editor.clips) {
      const effDur = (c.trimEndMS - c.trimStartMS) / (c.speed || 1);
      if (c.id === editor.selectedClipId) {
        const offset = (editor.playheadMS - accumulated) * (c.speed || 1);
        const localMS = c.trimStartMS + offset;
        const isInside = editor.playheadMS >= accumulated && editor.playheadMS <= accumulated + effDur;
        return {
          clip: c,
          localMS: Math.max(c.trimStartMS, Math.min(c.trimEndMS, localMS)),
          isInside,
          startGlobalMS: accumulated,
          endGlobalMS: accumulated + effDur,
        };
      }
      accumulated += effDur;
    }
    return null;
  }, [editor.clips, editor.selectedClipId, editor.playheadMS]);

  const activeClip = editor.activeTimelineInfo.clip;
  const effectiveVolume = editor.originalAudioMuted || activeClip?.isMuted ? 0 : editor.originalAudioVolume * (activeClip?.volume ?? 1);
  const effectiveMuted = editor.originalAudioMuted || Boolean(activeClip?.isMuted);

  const insets = useSafeAreaInsets();
  const topPadding = useScreenTopSpacing();

  return (
    <View
      style={[
        styles.safeContainer,
        { paddingTop: topPadding, paddingBottom: insets.bottom },
      ]}
    >
      <View style={styles.mainContainer}>
        {/* Header */}
        <EditorHeader
          onClose={handleClose}
          onExport={handleExport}
          exporting={exportModalVisible && exportStage !== "error" && exportStage !== "done"}
        />

        {hasClips ? (
          <View style={styles.editorBody}>
            {/* Central Video Preview */}
            <View style={styles.previewSection}>
              <EditorVideoPreview
                clip={editor.activeTimelineInfo.clip}
                localMS={editor.activeTimelineInfo.localMS}
                isPlaying={editor.isPlaying}
                onTogglePlay={() => editor.setIsPlaying(!editor.isPlaying)}
                textOverlays={editor.activeTextOverlays}
                stickers={editor.activeStickers}
                filter={editor.filter}
                volume={effectiveVolume}
                isMuted={effectiveMuted}
                onUpdateTextOverlay={editor.updateTextOverlay}
                onRemoveTextOverlay={editor.removeTextOverlay}
                onUpdateSticker={editor.updateSticker}
                onRemoveSticker={editor.removeSticker}
              />
            </View>

            {/* Playback controls (Play, Timestamp, Undo, Redo) */}
            <EditorPlaybackBar
              isPlaying={editor.isPlaying}
              onTogglePlay={() => editor.setIsPlaying(!editor.isPlaying)}
              currentMS={editor.playheadMS}
              totalMS={editor.totalDurationMS}
              canUndo={editor.canUndo}
              canRedo={editor.canRedo}
              onUndo={editor.undo}
              onRedo={editor.redo}
            />

            {/* Timeline */}
            <EditorTimeline
              clips={editor.clips}
              selectedClipId={editor.selectedClipId}
              onSelectClip={handleSelectClip}
              onAddMedia={() => void handleAddMedia()}
              onRemoveClip={editor.removeClip}
              onReorderClips={editor.reorderClips}
              onPressTrimHandle={() => editor.setActiveTool("trim")}
              audioTrack={editor.audioTrack}
              beatMarkers={editor.beatAnalysis?.beats}
              onPressAudioTrack={() => {
                editor.setIsPlaying(false);
                if (editor.audioTrack) {
                  setMusicEditSheetVisible(true);
                } else {
                  setForceOpenCatalogue(true);
                  editor.setActiveTool("music");
                }
              }}
              onUpdateMusicTimeline={editor.updateMusicTimeline}
              playheadMS={editor.playheadMS}
              totalDurationMS={editor.totalDurationMS}
              onSeek={(ms) => editor.setPlayheadMS(ms)}
              onTrimClip={editor.trimClip}
            />

            {/* Bottom Editing Toolbar */}
            <EditorToolbar
              activeTool={editor.activeTool}
              onSelectTool={(tool) => {
                if (tool !== "none") {
                  editor.setIsPlaying(false);
                }
                editor.setActiveTool(tool);
              }}
            />

            {/* Active Tool Bottom Sheets */}
            {editor.activeTool === "trim" && (
              <TrimToolSheet
                clip={editor.selectedClip}
                onApplyTrim={editor.trimClip}
                onClose={() => editor.setActiveTool("none")}
                currentPlayheadMS={selectedClipTimeline ? selectedClipTimeline.localMS : editor.activeTimelineInfo.localMS}
              />
            )}

            {editor.activeTool === "split" && (
              <SplitToolSheet
                clip={editor.selectedClip}
                onSplit={(clipId) => editor.splitClip(clipId, editor.playheadMS)}
                onClose={() => editor.setActiveTool("none")}
                localMS={selectedClipTimeline ? selectedClipTimeline.localMS : editor.activeTimelineInfo.localMS}
              />
            )}

            {editor.activeTool === "speed" && (
              <SpeedToolSheet
                clip={editor.selectedClip}
                onSetSpeed={editor.setClipSpeed}
                onClose={() => editor.setActiveTool("none")}
              />
            )}

            {editor.activeTool === "volume" && (
              <VolumeToolSheet
                originalAudioVolume={editor.originalAudioVolume}
                originalAudioMuted={editor.originalAudioMuted}
                onSetOriginalAudioVolume={editor.updateOriginalAudioVolume}
                onSetOriginalAudioMuted={editor.updateOriginalAudioMuted}
                musicVolume={editor.audioTrack?.volume ?? 1}
                onSetMusicVolume={editor.updateMusicVolume}
                hasMusic={editor.audioTrack !== null}
                onClose={() => editor.setActiveTool("none")}
              />
            )}

            {editor.activeTool === "text" && (
              <TextToolSheet
                onAddText={editor.addTextOverlay}
                onClose={() => editor.setActiveTool("none")}
                currentPlayheadMS={editor.playheadMS}
                totalDurationMS={editor.totalDurationMS}
              />
            )}

            {editor.activeTool === "stickers" && (
              <StickerToolSheet
                onAddSticker={editor.addSticker}
                onClose={() => editor.setActiveTool("none")}
                currentPlayheadMS={editor.playheadMS}
                totalDurationMS={editor.totalDurationMS}
              />
            )}

            {editor.activeTool === "filters" && (
              <FilterToolSheet
                currentFilter={editor.filter}
                filterIntensity={editor.filterIntensity}
                onSelectFilter={editor.updateFilter}
                onSetFilterIntensity={editor.updateFilterIntensity}
                onClose={() => editor.setActiveTool("none")}
              />
            )}

            {editor.activeTool === "beatsync" && (
              <BeatSyncSheet
                visible={editor.activeTool === "beatsync"}
                audioTrack={editor.audioTrack}
                clips={editor.clips}
                beatAnalysis={editor.beatAnalysis}
                appliedBeatSync={editor.appliedBeatSync}
                onSetBeatAnalysis={editor.setBeatAnalysis}
                onApplyBeatSync={editor.applyBeatSync}
                onClearBeatSync={editor.clearBeatSync}
                onClose={() => editor.setActiveTool("none")}
                onOpenMusicModal={() => {
                  setForceOpenCatalogue(true);
                  editor.setActiveTool("music");
                }}
              />
            )}

            {/* Music Catalogue Modal */}
            <MusicCatalogueModal
              visible={forceOpenCatalogue || (editor.activeTool === "music" && !editor.audioTrack)}
              onClose={() => {
                setForceOpenCatalogue(false);
                editor.setActiveTool("none");
              }}
              currentTrack={editor.audioTrack}
              onSelectTrack={(t) => {
                editor.setMusicTrack(t);
                setForceOpenCatalogue(false);
                editor.setActiveTool("none");
              }}
              videoDurationMS={editor.totalDurationMS}
            />

            {/* Dedicated Full Song Waveform Audio Edit Sheet */}
            <MusicEditSheet
              visible={musicEditSheetVisible || (editor.activeTool === "music" && editor.audioTrack !== null && !forceOpenCatalogue)}
              audioTrack={editor.audioTrack}
              totalProjectDurationMS={editor.totalDurationMS}
              onUpdateAudioTrack={(updates) => {
                editor.updateMusicTimeline(updates.startMS, updates.endMS, updates.offsetMS);
                if (updates.volume !== undefined) {
                  editor.updateMusicVolume(updates.volume);
                }
              }}
              onReplaceSong={() => {
                setMusicEditSheetVisible(false);
                setForceOpenCatalogue(true);
              }}
              onRemoveSong={() => {
                editor.setMusicTrack(null);
                setMusicEditSheetVisible(false);
                editor.setActiveTool("none");
              }}
              onClose={() => {
                setMusicEditSheetVisible(false);
                editor.setActiveTool("none");
              }}
              onOpenBeatSync={() => {
                setMusicEditSheetVisible(false);
                editor.setActiveTool("beatsync");
              }}
            />
          </View>
        ) : (
          /* Empty / Initial Media Picker View */
          <View style={styles.emptyContainer}>
            <View style={styles.iconCircle}>
              <Ionicons name="film-outline" size={54} color="#7C3AED" />
            </View>
            <Text style={styles.emptyTitle}>Create a New Reel</Text>
            <Text style={styles.emptySubtitle}>
              Select clips from your device or record a new video to start editing.
            </Text>

            <View style={styles.actionButtonsRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Record video"
                onPress={() => void handleRecordVideo()}
                style={styles.primaryActionButton}
              >
                <Ionicons name="videocam" size={20} color="#FFFFFF" />
                <Text style={styles.primaryActionText}>Record Video</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Choose from gallery"
                onPress={() => void handleAddMedia()}
                style={styles.secondaryActionButton}
              >
                <Ionicons name="images" size={20} color="#FFFFFF" />
                <Text style={styles.secondaryActionText}>Upload Media</Text>
              </Pressable>
            </View>

            {/* Drafts Button */}
            <Pressable
              onPress={() => navigation.navigate("ReelDrafts")}
              style={styles.draftsLink}
            >
              <Ionicons name="document-text-outline" size={16} color="#A78BFA" />
              <Text style={styles.draftsLinkText}>Open saved drafts</Text>
            </Pressable>
          </View>
        )}

        {/* Export Progress / Status Modal */}
        <EditorExportModal
          visible={exportModalVisible}
          stage={exportStage}
          progressText={exportProgressText}
          errorMessage={exportError}
          onRetry={handleExport}
          onCancel={() => setExportModalVisible(false)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeContainer: {
    flex: 1,
    backgroundColor: "#131218",
  },
  mainContainer: {
    flex: 1,
    backgroundColor: "#131218",
  },
  editorBody: {
    flex: 1,
    justifyContent: "space-between",
  },
  previewSection: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
  },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: "rgba(124, 58, 237, 0.15)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
    borderWidth: 1.5,
    borderColor: "rgba(124, 58, 237, 0.3)",
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "700",
    color: "#FFFFFF",
    marginBottom: 8,
  },
  emptySubtitle: {
    fontSize: 14,
    color: "rgba(255,255,255,0.6)",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 28,
  },
  actionButtonsRow: {
    flexDirection: "row",
    gap: 14,
    width: "100%",
  },
  primaryActionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#7C3AED",
    paddingVertical: 14,
    borderRadius: 12,
    shadowColor: "#7C3AED",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
    elevation: 4,
  },
  primaryActionText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  secondaryActionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#242133",
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#3A3650",
  },
  secondaryActionText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "600",
  },
  draftsLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 24,
    paddingVertical: 8,
  },
  draftsLinkText: {
    color: "#A78BFA",
    fontSize: 14,
    fontWeight: "600",
  },
});
