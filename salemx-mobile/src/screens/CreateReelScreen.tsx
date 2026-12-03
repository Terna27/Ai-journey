import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenTopSpacing } from "../components/layout/Screen";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RouteProp } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import { Ionicons } from "@expo/vector-icons";

import { getMusicByID } from "../api/music";
import { createReelUpload } from "../api/reelUpload";
import { composeVideoClips } from "../api/videoComposer";
import {
  deleteEditorDraft,
  loadEditorDraft,
  saveEditorDraft,
} from "../api/editorDrafts";
import { loadReelDrafts } from "../api/reelDrafts";
import { useAuth } from "../context/AuthContext";
import { usePlayback } from "../context/PlaybackContext";
import { useReelAudioPreview } from "../hooks/useReelAudioPreview";
import { useVideoEditor } from "../hooks/useVideoEditor";
import { useEditorMusicPlayback } from "../hooks/useEditorMusicPlayback";
import type { RootStackParamList } from "../navigation/types";
import { colors } from "../theme";
import type {
  EditorClip,
  EditorProjectManifest,
} from "../types/editor";
import {
  fitPreloadedAudioTrackToVideoDuration,
  getReelMusicUploadErrorMessage,
  resolvePreloadedReelAudioTrack,
  validateReelAudioTrack,
} from "../utils/reelAudioSelection";
import { buildReelUploadManifestAndClips } from "../utils/reelUploadManifest";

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

function formatAudioWindow(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function CreateReelScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "CreateReel">>();
  const requestedDraftID = route.params?.draftId;
  const initialTrack = route.params?.initialTrack;
  const initialTrackId = route.params?.initialTrackId ?? initialTrack?.id;

  const { artist } = useAuth();
  const playback = usePlayback();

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
  const [preloadedTrackLoading, setPreloadedTrackLoading] = useState(false);
  const [preloadedTrackError, setPreloadedTrackError] = useState("");

  const editor = useVideoEditor();
  const emptyAudioPreview = useReelAudioPreview();
  const musicTrimCustomizedRef = useRef(false);
  const handledPreloadKeyRef = useRef<string | null>(null);
  const previousTotalDurationMSRef = useRef(0);

  // Ensure global music playback never plays over the Reel editor or audio previews.
  useFocusEffect(
    useCallback(() => {
      if (playback.isPlaying) {
        playback.pause();
      }
      return () => {
        emptyAudioPreview.stop();
      };
    }, [playback.isPlaying, playback.pause, emptyAudioPreview.stop]),
  );

  useEffect(() => {
    if (
      (editor.isPlaying ||
        musicEditSheetVisible ||
        forceOpenCatalogue ||
        emptyAudioPreview.previewing) &&
      playback.isPlaying
    ) {
      playback.pause();
    }
  }, [
    editor.isPlaying,
    musicEditSheetVisible,
    forceOpenCatalogue,
    emptyAudioPreview.previewing,
    playback.isPlaying,
    playback.pause,
  ]);

  useEffect(() => {
    if (editor.isPlaying || musicEditSheetVisible || forceOpenCatalogue) {
      emptyAudioPreview.stop();
    }
  }, [
    editor.isPlaying,
    musicEditSheetVisible,
    forceOpenCatalogue,
    emptyAudioPreview.stop,
  ]);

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

  // Handle preselected catalog track from Music Home or Now Playing without touching saved drafts
  useEffect(() => {
    if (requestedDraftID || (initialTrackId == null && !initialTrack)) {
      return;
    }

    const preloadKey = `${initialTrackId ?? "none"}:${initialTrack?.id ?? "none"}:${initialTrack?.audio_url ?? ""}`;
    if (handledPreloadKeyRef.current === preloadKey) {
      return;
    }
    handledPreloadKeyRef.current = preloadKey;

    if (initialTrack) {
      const quickEligibility = validateReelAudioTrack(initialTrack, {
        viewerArtistID: artist?.id ?? null,
      });
      if (!quickEligibility.eligible) {
        setPreloadedTrackLoading(false);
        setPreloadedTrackError(quickEligibility.reason);
        return;
      }
    }

    let active = true;
    setPreloadedTrackLoading(true);
    setPreloadedTrackError("");

    void resolvePreloadedReelAudioTrack({
      initialTrack,
      initialTrackId,
      fetchTrackByID: getMusicByID,
      viewerArtistID: artist?.id ?? null,
      videoDurationMS: editor.totalDurationMS,
    }).then((result) => {
      if (!active) return;
      setPreloadedTrackLoading(false);

      if (!result.ok) {
        setPreloadedTrackError(result.reason);
        return;
      }

      const applyPreloadedTrack = (useHistory: boolean) => {
        musicTrimCustomizedRef.current = false;
        setPreloadedTrackError("");
        if (useHistory) {
          editor.setMusicTrack(result.audioTrack);
        } else {
          editor.preloadMusicTrack(result.audioTrack);
        }
      };

      if (editor.clips.length > 0 && editor.audioTrack) {
        if (editor.audioTrack.musicID === result.audioTrack.musicID) {
          return;
        }
        Alert.alert(
          "Replace soundtrack?",
          `You have an unfinished Reel edit in progress. Replace its soundtrack with "${result.track.song_title}" by ${result.track.artist_name}?`,
          [
            { text: "Keep current", style: "cancel" },
            {
              text: "Replace sound",
              onPress: () => applyPreloadedTrack(true),
            },
          ],
        );
        return;
      }

      applyPreloadedTrack(editor.clips.length > 0);
    });

    return () => {
      active = false;
    };
  }, [
    requestedDraftID,
    initialTrack,
    initialTrackId,
    artist?.id,
    editor.clips.length,
    editor.audioTrack,
    editor.totalDurationMS,
    editor.preloadMusicTrack,
    editor.setMusicTrack,
  ]);

  // Fit an uncustomized preloaded track's timeline segment when the first video clips arrive
  useEffect(() => {
    const prevDuration = previousTotalDurationMSRef.current;
    previousTotalDurationMSRef.current = editor.totalDurationMS;

    if (
      prevDuration <= 0 &&
      editor.totalDurationMS > 0 &&
      editor.audioTrack &&
      !musicTrimCustomizedRef.current
    ) {
      const fitted = fitPreloadedAudioTrackToVideoDuration(
        editor.audioTrack,
        editor.totalDurationMS,
      );
      if (fitted.endMS !== editor.audioTrack.endMS) {
        editor.syncAudioTrackDuration(fitted.endMS);
      }
    }
  }, [editor.totalDurationMS, editor.audioTrack, editor.syncAudioTrackDuration]);

  // Add media from library
  const handleAddMedia = async () => {
    emptyAudioPreview.stop();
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
    emptyAudioPreview.stop();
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

      // Step 2: Prepare Edit Manifest and clip files (avoiding double-trim when natively composed)
      const { manifestPayload, clipFiles } = buildReelUploadManifestAndClips({
        clips: editor.clips,
        composed,
        totalDurationMS: editor.totalDurationMS,
        filter: editor.filter,
        filterIntensity: editor.filterIntensity,
        textOverlays: editor.textOverlays,
        stickers: editor.stickers,
        audioTrack: editor.audioTrack,
        originalAudioMuted: editor.originalAudioMuted,
      });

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
      const reelAudioMessage = getReelMusicUploadErrorMessage(err);
      setExportError(
        reelAudioMessage ??
          (err instanceof Error ? err.message : "Failed to export Reel."),
      );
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
            {editor.audioTrack ? (
              <View style={styles.selectedSoundBar}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Selected sound ${editor.audioTrack.title} by ${editor.audioTrack.artistName}. Tap to edit or trim.`}
                  onPress={() => {
                    editor.setIsPlaying(false);
                    setMusicEditSheetVisible(true);
                  }}
                  style={styles.selectedSoundBarInfo}
                >
                  <Ionicons name="musical-notes" size={16} color="#A78BFA" />
                  <View style={styles.selectedSoundBarText}>
                    <Text numberOfLines={1} style={styles.selectedSoundBarTitle}>
                      {editor.audioTrack.title}
                    </Text>
                    <Text numberOfLines={1} style={styles.selectedSoundBarArtist}>
                      {editor.audioTrack.artistName}
                    </Text>
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Change sound"
                  onPress={() => {
                    editor.setIsPlaying(false);
                    setForceOpenCatalogue(true);
                  }}
                  style={styles.selectedSoundBarAction}
                >
                  <Text style={styles.selectedSoundBarActionText}>Change</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Beat Sync"
                  onPress={() => {
                    editor.setIsPlaying(false);
                    editor.setActiveTool("beatsync");
                  }}
                  style={styles.selectedSoundBarAction}
                >
                  <Text style={styles.selectedSoundBarBeatText}>Beat Sync</Text>
                </Pressable>
              </View>
            ) : null}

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
              onUpdateMusicTimeline={(startMS, endMS, offsetMS) => {
                musicTrimCustomizedRef.current = true;
                editor.updateMusicTimeline(startMS, endMS, offsetMS);
              }}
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
          </View>
        ) : (
          /* Empty / Initial Media Picker View */
          <View style={styles.emptyContainer}>
            <View style={styles.iconCircle}>
              <Ionicons name="film-outline" size={54} color="#7C3AED" />
            </View>
            <Text style={styles.emptyTitle}>
              {editor.audioTrack ? "Add Video for Your Reel" : "Create a New Reel"}
            </Text>
            <Text style={styles.emptySubtitle}>
              {editor.audioTrack
                ? "Your song is ready. Record or upload video clips to preview, trim, or beat-sync."
                : "Select clips from your device or record a new video to start editing."}
            </Text>

            {preloadedTrackLoading ? (
              <View style={styles.preloadedCard}>
                <ActivityIndicator size="small" color="#A78BFA" />
                <Text style={styles.preloadedLoadingText}>
                  Validating selected song for Reels...
                </Text>
              </View>
            ) : null}

            {preloadedTrackError ? (
              <View style={styles.preloadedErrorCard}>
                <View style={styles.preloadedErrorHeader}>
                  <Ionicons name="alert-circle" size={18} color="#F87171" />
                  <Text style={styles.preloadedErrorTitle}>Song unavailable for Reels</Text>
                </View>
                <Text style={styles.preloadedErrorBody}>{preloadedTrackError}</Text>
                <View style={styles.preloadedActionsRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Choose another sound"
                    onPress={() => {
                      setPreloadedTrackError("");
                      setForceOpenCatalogue(true);
                    }}
                    style={styles.preloadedChipBtn}
                  >
                    <Ionicons name="musical-notes" size={14} color="#FFFFFF" />
                    <Text style={styles.preloadedChipText}>Choose Sound</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Dismiss song notice"
                    onPress={() => setPreloadedTrackError("")}
                    style={styles.preloadedGhostBtn}
                  >
                    <Text style={styles.preloadedGhostText}>Dismiss</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {editor.audioTrack ? (
              <View style={styles.preloadedCard}>
                <View style={styles.preloadedTrackTop}>
                  {editor.audioTrack.imageURL ? (
                    <Image
                      source={{ uri: editor.audioTrack.imageURL }}
                      style={styles.preloadedArtwork}
                    />
                  ) : (
                    <View style={[styles.preloadedArtwork, styles.preloadedArtworkFallback]}>
                      <Ionicons name="musical-notes" size={20} color="#A78BFA" />
                    </View>
                  )}
                  <View style={styles.preloadedTrackCopy}>
                    <Text numberOfLines={1} style={styles.preloadedLabel}>
                      SELECTED SOUND
                    </Text>
                    <Text numberOfLines={1} style={styles.preloadedTitle}>
                      {editor.audioTrack.title}
                    </Text>
                    <Text numberOfLines={1} style={styles.preloadedArtist}>
                      {editor.audioTrack.artistName}
                    </Text>
                    <Text style={styles.preloadedWindow}>
                      Clip: {formatAudioWindow(editor.audioTrack.offsetMS || 0)} –{" "}
                      {formatAudioWindow(
                        (editor.audioTrack.offsetMS || 0) +
                          Math.max(1000, editor.audioTrack.endMS - editor.audioTrack.startMS),
                      )}
                    </Text>
                  </View>
                </View>

                {emptyAudioPreview.error ? (
                  <Text style={styles.preloadedPreviewError}>{emptyAudioPreview.error}</Text>
                ) : null}

                <View style={styles.preloadedActionsRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      emptyAudioPreview.previewing ? "Pause song preview" : "Preview selected song"
                    }
                    onPress={() => {
                      const track = editor.audioTrack;
                      if (!track) return;
                      if (emptyAudioPreview.previewing) {
                        emptyAudioPreview.stop();
                        return;
                      }
                      const offset = track.offsetMS || 0;
                      const segDur = Math.max(1000, track.endMS - track.startMS);
                      void emptyAudioPreview.preview(track.audioURL, offset, offset + segDur);
                    }}
                    style={[
                      styles.preloadedChipBtn,
                      emptyAudioPreview.previewing && styles.preloadedChipBtnActive,
                    ]}
                  >
                    <Ionicons
                      name={emptyAudioPreview.previewing ? "pause" : "play"}
                      size={14}
                      color="#FFFFFF"
                    />
                    <Text style={styles.preloadedChipText}>
                      {emptyAudioPreview.previewing ? "Pause" : "Preview"}
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Trim selected sound"
                    onPress={() => {
                      emptyAudioPreview.stop();
                      setMusicEditSheetVisible(true);
                    }}
                    style={styles.preloadedGhostBtn}
                  >
                    <Ionicons name="cut-outline" size={14} color="#C4B5FD" />
                    <Text style={styles.preloadedGhostText}>Trim</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Change sound"
                    onPress={() => {
                      emptyAudioPreview.stop();
                      setForceOpenCatalogue(true);
                    }}
                    style={styles.preloadedGhostBtn}
                  >
                    <Ionicons name="swap-horizontal" size={14} color="#C4B5FD" />
                    <Text style={styles.preloadedGhostText}>Change</Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Remove sound"
                    onPress={() => {
                      emptyAudioPreview.stop();
                      editor.preloadMusicTrack(null);
                    }}
                    style={styles.preloadedGhostBtn}
                  >
                    <Ionicons name="close" size={14} color="#F87171" />
                  </Pressable>
                </View>
              </View>
            ) : null}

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

        {/* Music Catalogue Modal (available both before and after adding video clips) */}
        <MusicCatalogueModal
          visible={forceOpenCatalogue || (editor.activeTool === "music" && !editor.audioTrack)}
          onClose={() => {
            setForceOpenCatalogue(false);
            editor.setActiveTool("none");
          }}
          currentTrack={editor.audioTrack}
          onSelectTrack={(t) => {
            musicTrimCustomizedRef.current = false;
            setPreloadedTrackError("");
            if (hasClips) {
              editor.setMusicTrack(t);
            } else {
              editor.preloadMusicTrack(t);
            }
            setForceOpenCatalogue(false);
            editor.setActiveTool("none");
          }}
          videoDurationMS={editor.totalDurationMS}
        />

        {/* Dedicated Full Song Waveform Audio Edit Sheet */}
        {editor.audioTrack ? (
          <MusicEditSheet
            visible={
              musicEditSheetVisible ||
              (editor.activeTool === "music" && editor.audioTrack !== null && !forceOpenCatalogue)
            }
            audioTrack={editor.audioTrack}
            totalProjectDurationMS={editor.totalDurationMS}
            onUpdateAudioTrack={(updates) => {
              musicTrimCustomizedRef.current = true;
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
              if (hasClips) {
                editor.setMusicTrack(null);
              } else {
                editor.preloadMusicTrack(null);
              }
              setMusicEditSheetVisible(false);
              editor.setActiveTool("none");
            }}
            onClose={() => {
              setMusicEditSheetVisible(false);
              editor.setActiveTool("none");
            }}
            onOpenBeatSync={
              hasClips
                ? () => {
                    setMusicEditSheetVisible(false);
                    editor.setActiveTool("beatsync");
                  }
                : undefined
            }
          />
        ) : null}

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
  selectedSoundBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#1D1B2A",
    borderTopWidth: 1,
    borderTopColor: "#2C2840",
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  selectedSoundBarInfo: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minWidth: 0,
  },
  selectedSoundBarText: {
    flex: 1,
    minWidth: 0,
  },
  selectedSoundBarTitle: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  selectedSoundBarArtist: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 11,
  },
  selectedSoundBarAction: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "rgba(167, 139, 250, 0.14)",
  },
  selectedSoundBarActionText: {
    color: "#C4B5FD",
    fontSize: 12,
    fontWeight: "600",
  },
  selectedSoundBarBeatText: {
    color: "#FBBF24",
    fontSize: 12,
    fontWeight: "700",
  },
  preloadedCard: {
    width: "100%",
    backgroundColor: "#1D1B2A",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(167, 139, 250, 0.28)",
    padding: 14,
    marginBottom: 20,
    gap: 12,
  },
  preloadedLoadingText: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 13,
    textAlign: "center",
  },
  preloadedErrorCard: {
    width: "100%",
    backgroundColor: "rgba(239, 68, 68, 0.12)",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(248, 113, 113, 0.35)",
    padding: 14,
    marginBottom: 20,
    gap: 8,
  },
  preloadedErrorHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  preloadedErrorTitle: {
    color: "#FCA5A5",
    fontSize: 14,
    fontWeight: "700",
  },
  preloadedErrorBody: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 13,
    lineHeight: 18,
  },
  preloadedTrackTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  preloadedArtwork: {
    width: 52,
    height: 52,
    borderRadius: 10,
  },
  preloadedArtworkFallback: {
    backgroundColor: "#2A263D",
    alignItems: "center",
    justifyContent: "center",
  },
  preloadedTrackCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  preloadedLabel: {
    color: "#A78BFA",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  preloadedTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  preloadedArtist: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 13,
  },
  preloadedWindow: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 11,
  },
  preloadedPreviewError: {
    color: "#F87171",
    fontSize: 12,
  },
  preloadedActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  preloadedChipBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#7C3AED",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
  },
  preloadedChipBtnActive: {
    backgroundColor: "#6D28D9",
  },
  preloadedChipText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  preloadedGhostBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#2A263D",
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 9,
  },
  preloadedGhostText: {
    color: "#E9D5FF",
    fontSize: 12,
    fontWeight: "600",
  },
});
