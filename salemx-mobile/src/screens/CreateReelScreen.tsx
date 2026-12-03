import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RouteProp } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import {
  deleteReelDraft, loadReelDrafts, reelDraftVideoExists, saveReelDraft,
  type ReelDraft,
} from "../api/reelDrafts";

import { APIError } from "../api/errors";
import { getMusic, getMusicByID } from "../api/music";
import { createReelUpload } from "../api/reelUpload";
import { trimReelVideo } from "../api/reelTrim";

import { ReelAudioMixer } from "../components/reels/editor/ReelAudioMixer";
import { ReelEditorPreviewControls } from "../components/reels/editor/ReelEditorPreviewControls";
import { ReelMusicTimeline } from "../components/reels/editor/ReelMusicTimeline";
import { ReelVideoPreview } from "../components/reels/editor/ReelVideoPreview";
import ReelVideoTrimTimeline from "../components/reels/editor/ReelVideoTrimTimeline";

import { useAuth } from "../context/AuthContext";
import { usePlayback } from "../context/PlaybackContext";
import { useReelAudioPreview } from "../hooks/useReelAudioPreview";
import { useReelEditor } from "../hooks/useReelEditor";

import type { RootStackParamList } from "../navigation/types";
import { colors } from "../theme";
import type { MusicTrack } from "../types/music";
import type { ReelVisibility } from "../types/reel";
import { REEL_TOP_SPACING } from "../styles/reelLayout";
import {
  getReelMusicUploadErrorMessage,
  resolvePreloadedReelAudioTrack,
  validateReelAudioTrack,
} from "../utils/reelAudioSelection";

function errorMessage(error: unknown) {
  if (error instanceof APIError) {
    return error.message;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "Could not upload your Reel.";
}

const MAX_REEL_DURATION_MS = 180_000;

export function CreateReelScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "CreateReel">>();
  const requestedDraftID = route.params?.draftId;
  const requestedDraftHandled = useRef<string | null>(null);
  const initialTrack = route.params?.initialTrack;
  const initialTrackId = route.params?.initialTrackId ?? initialTrack?.id;
  const handledPreloadKeyRef = useRef<string | null>(null);

  const { status, artist } = useAuth();
  const playback = usePlayback();

  const [preloadedTrackLoading, setPreloadedTrackLoading] = useState(false);
  const [preloadedTrackError, setPreloadedTrackError] = useState("");

  const [video, setVideo] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [drafts, setDrafts] = useState<ReelDraft[]>([]);
  const [activeDraftID, setActiveDraftID] = useState<string | null>(null);
  const [draftBusy, setDraftBusy] = useState(false);
  const draftToRestore = useRef<ReelDraft | null>(null);
  const restoredMusicID = useRef<string | null>(null);

  const refreshDrafts = async () => {
    try {
      setDrafts(await loadReelDrafts());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load drafts.");
    }
  };
  useEffect(() => { void refreshDrafts(); }, []);

  const [caption, setCaption] = useState("");

  const [visibility, setVisibility] = useState<ReelVisibility>("PUBLIC");

  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [soundSearchQuery, setSoundSearchQuery] = useState("");

  const [selectedTrackID, setSelectedTrackID] = useState<number | null>(null);

  const [musicLoading, setMusicLoading] = useState(true);

  const [uploading, setUploading] = useState(false);

  const [error, setError] = useState("");

  const [musicLoadError, setMusicLoadError] = useState("");

  const [videoRestartToken, setVideoRestartToken] = useState(0);
  const [trimStartMS, setTrimStartMS] = useState(0);
  const [trimEndMS, setTrimEndMS] = useState(0);
  const [trimPreview, setTrimPreview] = useState(false);

  useEffect(() => {
    let active = true;

    const loadMusic = async () => {
      setMusicLoading(true);
      setMusicLoadError("");

      try {
        const result = await getMusic({
          limit: 50,
        });

        if (active) {
          setTracks(result);
        }
      } catch {
        if (active) {
          setMusicLoadError("Music could not be loaded.");
        }
      } finally {
        if (active) {
          setMusicLoading(false);
        }
      }
    };

    void loadMusic();

    return () => {
      active = false;
    };
  }, []);

  const filteredSoundTracks = useMemo(() => {
    const query = soundSearchQuery.trim().toLocaleLowerCase();
    if (!query) return tracks;
    return tracks.filter((track) =>
      `${track.song_title ?? ""} ${track.artist_name ?? ""}`
        .toLocaleLowerCase()
        .includes(query),
    );
  }, [tracks, soundSearchQuery]);

  const selectedTrack = useMemo(
    () => tracks.find((track) => track.id === selectedTrackID) ?? null,
    [selectedTrackID, tracks],
  );

  const videoDurationMS = useMemo(
    () => Math.max(0, Math.round(video?.duration ?? 0)),
    [video],
  );

  /*
   * One dedicated editor player:
   * - loads the selected Salem-X song,
   * - discovers its real duration,
   * - previews the selected range,
   * - never creates ordinary listening-history sessions.
   */
  const [editorMusicVolume, setEditorMusicVolume] = useState(1);

  const audioPreview = useReelAudioPreview({
    track: selectedTrack,
    musicVolume: editorMusicVolume,
    onPreviewStart: () => {
      if (playback.isPlaying) {
        playback.pause();
      }
      setVideoRestartToken((value) => value + 1);
    },
  });

  useFocusEffect(
    useCallback(() => {
      if (playback.isPlaying) {
        playback.pause();
      }
      return () => {
        audioPreview.stop();
      };
    }, [playback.isPlaying, playback.pause, audioPreview.stop]),
  );

  // Preload and validate a catalog track passed from Music Home or Now Playing without touching saved drafts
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
    }).then((result) => {
      if (!active) return;
      setPreloadedTrackLoading(false);

      if (!result.ok) {
        setPreloadedTrackError(result.reason);
        return;
      }

      const attachTrack = () => {
        setPreloadedTrackError("");
        setTracks((current) =>
          current.some((item) => item.id === result.track.id)
            ? current.map((item) =>
                item.id === result.track.id ? result.track : item,
              )
            : [result.track, ...current],
        );
        setSelectedTrackID(result.track.id);
      };

      if (video && selectedTrackID != null && selectedTrackID !== result.track.id) {
        Alert.alert(
          "Replace soundtrack?",
          `You have an unfinished Reel edit in progress. Replace its soundtrack with "${result.track.song_title}" by ${result.track.artist_name}?`,
          [
            { text: "Keep current", style: "cancel" },
            { text: "Replace sound", onPress: attachTrack },
          ],
        );
        return;
      }

      attachTrack();
    });

    return () => {
      active = false;
    };
  }, [requestedDraftID, initialTrack, initialTrackId, artist?.id, video, selectedTrackID]);

  const editor = useReelEditor({
    selectedTrackID,
    videoDurationMS,
    musicDurationMS: audioPreview.durationMS,
  });

  useEffect(() => {
    setEditorMusicVolume(editor.musicVolume);
  }, [editor.musicVolume]);

  // The editor initializes a song's range asynchronously when its duration loads.
  // Restore the saved range afterwards, once per opened draft.
  useEffect(() => {
    const draft = draftToRestore.current;
    if (!draft || draft.selectedTrackID == null) return;
    if (draft.selectedTrackID !== selectedTrackID || audioPreview.durationMS <= 0) return;
    if (restoredMusicID.current === draft.id) return;
    restoredMusicID.current = draft.id;
    editor.setMusicRange(draft.musicStartMS, draft.musicEndMS);
    draftToRestore.current = null;
  }, [selectedTrackID, audioPreview.durationMS, editor.setMusicRange]);

  const saveCurrentDraft = async () => {
    if (!video || draftBusy || uploading) return;
    setDraftBusy(true);
    setError("");
    try {
      const id = activeDraftID ?? `reel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await saveReelDraft({
        id, video, caption, visibility, trimStartMS, trimEndMS,
        selectedTrackID, musicStartMS: editor.musicStartMS,
        musicEndMS: editor.musicEndMS, musicVolume: editor.musicVolume,
        originalAudioVolume: editor.originalAudioVolume,
        originalAudioMuted: editor.originalAudioMuted,
      });
      setActiveDraftID(id);
      await refreshDrafts();
      setError("Draft saved on this device. You can edit it later.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save draft.");
    } finally {
      setDraftBusy(false);
    }
  };

  const openDraft = async (draft: ReelDraft) => {
    if (draftBusy || uploading) return;
    setDraftBusy(true);
    setError("");
    try {
      if (!(await reelDraftVideoExists(draft))) {
        throw new Error("The saved video is missing from this device.");
      }
      audioPreview.stop();
      draftToRestore.current = draft.selectedTrackID == null ? null : draft;
      restoredMusicID.current = null;
      setVideo(draft.video);
      setCaption(draft.caption);
      setVisibility(draft.visibility);
      setTrimStartMS(draft.trimStartMS);
      setTrimEndMS(draft.trimEndMS);
      setTrimPreview(false);
      setSelectedTrackID(draft.selectedTrackID);
      editor.setMusicVolume(draft.musicVolume);
      editor.setOriginalAudioVolume(draft.originalAudioVolume);
      editor.setOriginalAudioMuted(draft.originalAudioMuted);
      setActiveDraftID(draft.id);
      setVideoRestartToken((value) => value + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not open draft.");
    } finally {
      setDraftBusy(false);
    }
  };

  const removeDraft = async (draft: ReelDraft) => {
    if (draftBusy || uploading) return;
    setDraftBusy(true);
    try {
      await deleteReelDraft(draft.id);
      if (activeDraftID === draft.id) setActiveDraftID(null);
      await refreshDrafts();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not delete draft.");
    } finally {
      setDraftBusy(false);
    }
  };

  // Editing controls are shown only after the user selects a draft in the grid.
  useEffect(() => {
    if (!requestedDraftID || requestedDraftHandled.current === requestedDraftID) return;
    requestedDraftHandled.current = requestedDraftID;
    let cancelled = false;
    void loadReelDrafts().then(async (saved) => {
      if (cancelled) return;
      const draft = saved.find((item) => item.id === requestedDraftID);
      if (draft) await openDraft(draft);
      else setError("This saved Reel draft could not be found.");
    }).catch((cause) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not load draft.");
    });
    return () => { cancelled = true; };
  }, [requestedDraftID]);

  const chooseVideo = async () => {
    setError("");

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      setError("Photo and video library access is required to create a Reel.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["videos"],
      allowsEditing: false,
      quality: 1,
    });

    if (result.canceled) {
      return;
    }

    const asset = result.assets[0];

    if (!asset) {
      return;
    }

    const durationMS = Math.round(asset.duration ?? 0);

    if (!Number.isFinite(durationMS) || durationMS <= 0) {
      setError("Could not determine the video duration. Please choose another video.");
      return;
    }

    if (durationMS > MAX_REEL_DURATION_MS) {
      setError("Reels must be 3 minutes or shorter. Choose a shorter video.");
      return;
    }

    audioPreview.stop();
    setVideo(asset);
    setActiveDraftID(null);
    draftToRestore.current = null;
    setTrimStartMS(0);
    setTrimEndMS(durationMS);
    setTrimPreview(false);
  };

  // Camera capture uses Expo ImagePicker's native video camera, so no
  // new native package or backend endpoint is required for this first step.
  const recordVideo = async () => {
    if (uploading) return;
    setError("");

    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        setError("Camera permission is required to record a Reel.");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["videos"],
        allowsEditing: false,
        videoMaxDuration: 180,
        quality: 1,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!asset) return;

      const durationMS = Math.round(asset.duration ?? 0);
      if (!Number.isFinite(durationMS) || durationMS <= 0) {
        setError("Could not determine recorded video duration. Please try again.");
        return;
      }
      if (durationMS > MAX_REEL_DURATION_MS) {
        setError("Reels must be 3 minutes or shorter. Record a shorter video.");
        return;
      }

      audioPreview.stop();
      setVideo(asset);
      setActiveDraftID(null);
      draftToRestore.current = null;
      setTrimStartMS(0);
      setTrimEndMS(durationMS);
      setTrimPreview(false);
    } catch (captureError) {
      setError(errorMessage(captureError));
    }
  };

  const selectTrack = (track: MusicTrack) => {
    audioPreview.stop();

    if (track.id === selectedTrackID) {
      setPreloadedTrackError("");
      setSelectedTrackID(null);
      return;
    }

    const eligibility = validateReelAudioTrack(track, {
      viewerArtistID: artist?.id ?? null,
    });
    if (!eligibility.eligible) {
      setPreloadedTrackError(eligibility.reason);
      return;
    }

    setPreloadedTrackError("");
    setSelectedTrackID(track.id);
  };

  const removeMusic = () => {
    audioPreview.stop();
    setPreloadedTrackError("");
    setSelectedTrackID(null);
    editor.resetMusic();
  };

  const previewEdit = async () => {
    if (playback.isPlaying) {
      playback.pause();
    }
    await audioPreview.preview(editor.musicStartMS, editor.musicEndMS);
  };

  const submit = async () => {
    if (status !== "authenticated") {
      navigation.navigate("LoginGate", {
        message: "Sign in to create a Reel.",
      });
      return;
    }

    if (!video) {
      setError("Choose a video before posting.");
      return;
    }

    if (trimEndMS - trimStartMS > MAX_REEL_DURATION_MS) {
      setError("Reels must be 3 minutes or shorter.");
      return;
    }

    if (videoDurationMS <= 0) {
      setError(
        "Could not determine this video's duration. Choose the video again.",
      );
      return;
    }

    if (caption.trim().length > 2200) {
      setError("Caption must not exceed 2200 characters.");
      return;
    }

    if (selectedTrackID != null && editor.musicEndMS <= editor.musicStartMS) {
      setError("Wait for the selected song to finish loading before posting.");
      return;
    }

    if (trimEndMS <= trimStartMS || trimEndMS > videoDurationMS) {
      setError("Select a valid video trim range.");
      return;
    }

    setUploading(true);
    setError("");

    audioPreview.stop();

    try {
      // Fail closed: never upload the original file when a requested trim fails.
      const requiresTrim = trimStartMS > 0 || trimEndMS < videoDurationMS;
      const uploadURI = requiresTrim
        ? await trimReelVideo(video.uri, trimStartMS, trimEndMS)
        : video.uri;
      await createReelUpload({
        video: {
          uri: uploadURI,
          name: requiresTrim ? `salemx-trim-${Date.now()}.mp4` : (video.fileName ?? `salemx-reel-${Date.now()}.mp4`),
          type: requiresTrim ? "video/mp4" : (video.mimeType ?? "video/mp4"),
        },

        caption,
        musicID: selectedTrackID,
        durationMS: trimEndMS - trimStartMS,

        musicStartMS: selectedTrackID != null ? editor.musicStartMS : null,

        musicEndMS: selectedTrackID != null ? editor.musicEndMS : null,

        musicVolume: editor.musicVolume,

        originalAudioVolume: editor.originalAudioVolume,

        originalAudioMuted: editor.originalAudioMuted,

        visibility,
      });

      if (activeDraftID) {
        try { await deleteReelDraft(activeDraftID); } catch {
          // Upload succeeded; an old local draft may remain.
        }
      }
      navigation.replace("MyReels");
    } catch (uploadError) {
      setError(
        getReelMusicUploadErrorMessage(uploadError) ?? errorMessage(uploadError),
      );
    } finally {
      setUploading(false);
    }
  };

  const musicError = musicLoadError || audioPreview.error;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          disabled={uploading}
          onPress={() => navigation.goBack()}
          style={styles.headerSide}
        >
          <Text style={styles.cancel}>Cancel</Text>
        </Pressable>

        <Text style={styles.headerTitle}>Create Reel</Text>

        <View style={styles.headerSide} />
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <Text style={{ color: "#FFFFFF", marginBottom: 10, fontSize: 12 }}>
          Maximum Reel length: 3 minutes (180 seconds)
        </Text>

        <View style={{ flexDirection: "row", gap: 12, marginBottom: 16 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Record a Reel with the camera"
            disabled={uploading}
            onPress={() => void recordVideo()}
            style={{ flex: 1, borderRadius: 12, padding: 14, backgroundColor: "#6D5BD0", alignItems: "center", opacity: uploading ? 0.5 : 1 }}
          >
            <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Record video</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose a Reel from your gallery"
            disabled={uploading}
            onPress={() => void chooseVideo()}
            style={{ flex: 1, borderRadius: 12, padding: 14, backgroundColor: "#282735", alignItems: "center", opacity: uploading ? 0.5 : 1 }}
          >
            <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>Upload video</Text>
          </Pressable>
        </View>

        <ReelVideoPreview
          video={video}
          trimStartMS={trimPreview ? trimStartMS : undefined}
          trimEndMS={trimPreview ? trimEndMS : undefined}
          originalAudioVolume={editor.originalAudioVolume}
          originalAudioMuted={editor.originalAudioMuted}
          restartToken={videoRestartToken}
          musicPreviewing={audioPreview.previewing}
          musicCurrentMS={audioPreview.currentMS}
          musicStartMS={editor.musicStartMS}
          musicEndMS={editor.musicEndMS}
          musicTitle={selectedTrack?.song_title}
          musicArtist={selectedTrack?.artist_name}
          onChooseVideo={() => void chooseVideo()}
        />

        {video ? (
          <View style={styles.section}>
            <Text style={styles.label}>Trim video</Text>
            <Text style={styles.sectionHint}>Drag the pink handles to choose the start and end of your video.</Text>
            <ReelVideoTrimTimeline
              durationMS={videoDurationMS}
              startMS={trimStartMS}
              endMS={trimEndMS}
              maxDurationMS={180000}
              onChange={(start, end) => {
                setTrimStartMS(start);
                setTrimEndMS(end);
              }}
            />
                        <Pressable accessibilityRole="button" onPress={() => setTrimPreview(v => !v)} style={[styles.trimControl, { marginTop: 10 }]}><Text style={styles.trimText}>{trimPreview ? "Stop trim preview" : "Preview selected range"}</Text></Pressable>
          </View>
        ) : null}

        {video ? (
          <Pressable
            accessibilityRole="button"
            disabled={draftBusy || uploading}
            onPress={() => void saveCurrentDraft()}
            style={{ backgroundColor: "#6D5BD0", padding: 14, borderRadius: 12, marginBottom: 14, alignItems: "center", opacity: draftBusy ? 0.6 : 1 }}
          >
            <Text style={{ color: "#FFFFFF", fontWeight: "800" }}>
              {draftBusy ? "Saving..." : activeDraftID ? "Update saved draft" : "Save to drafts"}
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.section}>
          <View style={styles.sectionHeading}>
            <View style={styles.headingCopy}>
              <Text style={styles.label}>Add sound</Text>

              <Text style={styles.sectionHint}>
                Choose a Salem-X song and edit the exact section used.
              </Text>
            </View>

            {preloadedTrackLoading ? (
            <View style={styles.musicState}>
              <ActivityIndicator size="small" color={colors.primaryOrange} />
            </View>
          ) : null}

          {preloadedTrackError ? (
            <Text accessibilityRole="alert" style={styles.inlineError}>
              {preloadedTrackError}
            </Text>
          ) : null}

          {selectedTrack ? (
              <Pressable onPress={removeMusic}>
                <Text style={styles.removeMusic}>Remove</Text>
              </Pressable>
            ) : null}
          </View>

          <TextInput
            accessibilityLabel="Search Salemx songs or artists"
            placeholder="Search songs or artists..."
            placeholderTextColor="rgba(255,255,255,0.45)"
            value={soundSearchQuery}
            onChangeText={setSoundSearchQuery}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            style={{
              color: "#FFFFFF",
              backgroundColor: "#282735",
              borderWidth: 1,
              borderColor: "rgba(255,255,255,0.18)",
              borderRadius: 10,
              minHeight: 44,
              paddingHorizontal: 14,
              marginTop: 12,
              marginBottom: 12,
              fontSize: 14,
            }}
          />
          {!musicLoading && !musicLoadError && filteredSoundTracks.length === 0 ? (
            <Text style={styles.sectionHint}>No matching songs found.</Text>
          ) : null}

          {musicLoading ? (
            <View style={styles.musicState}>
              <ActivityIndicator size="small" color={colors.primaryOrange} />
            </View>
          ) : musicLoadError ? (
            <Text style={styles.inlineError}>{musicLoadError}</Text>
          ) : (
            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.musicList}
            >
              {filteredSoundTracks.map((track) => {
                const selected = track.id === selectedTrackID;

                return (
                  <Pressable
                    key={track.id}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected,
                    }}
                    onPress={() => selectTrack(track)}
                    style={({ pressed }) => [
                      styles.trackCard,
                      selected && styles.trackCardSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    {track.image_url ? (
                      <Image
                        source={{
                          uri: track.image_url,
                        }}
                        style={styles.trackArtwork}
                      />
                    ) : (
                      <View
                        style={[
                          styles.trackArtwork,
                          styles.trackArtworkFallback,
                        ]}
                      >
                        <Text style={styles.musicNote}>♪</Text>
                      </View>
                    )}

                    <Text numberOfLines={1} style={styles.trackTitle}>
                      {track.song_title}
                    </Text>

                    <Text numberOfLines={1} style={styles.trackArtist}>
                      {track.artist_name}
                    </Text>

                    {selected ? (
                      <View style={styles.selectedBadge}>
                        <Text style={styles.selectedBadgeText}>✓</Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {preloadedTrackLoading ? (
            <View style={styles.musicState}>
              <ActivityIndicator size="small" color={colors.primaryOrange} />
            </View>
          ) : null}

          {preloadedTrackError ? (
            <Text accessibilityRole="alert" style={styles.inlineError}>
              {preloadedTrackError}
            </Text>
          ) : null}

          {selectedTrack ? (
            <View style={styles.editor}>
              <ReelEditorPreviewControls
                track={selectedTrack}
                previewing={audioPreview.previewing}
                disabled={
                  !audioPreview.isLoaded ||
                  editor.musicEndMS <= editor.musicStartMS
                }
                onPreview={() => void previewEdit()}
              />

              <ReelMusicTimeline
                musicStartMS={editor.musicStartMS}
                musicEndMS={editor.musicEndMS}
                musicDurationMS={audioPreview.durationMS}
                maximumClipDurationMS={editor.maximumMusicClipDurationMS}
                minimumClipDurationMS={editor.minimumMusicClipDurationMS}
                onChange={editor.setMusicRange}
                onInteractionStart={audioPreview.stop}
              />

              <ReelAudioMixer
                musicVolume={editor.musicVolume}
                originalAudioVolume={editor.originalAudioVolume}
                originalAudioMuted={editor.originalAudioMuted}
                onMusicVolumeChange={editor.setMusicVolume}
                onOriginalAudioVolumeChange={editor.setOriginalAudioVolume}
                onOriginalAudioMutedChange={editor.setOriginalAudioMuted}
              />

              {musicError ? (
                <Text style={styles.inlineError}>{musicError}</Text>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Caption</Text>

          <TextInput
            multiline
            maxLength={2200}
            value={caption}
            onChangeText={setCaption}
            placeholder="Write something about this Reel..."
            placeholderTextColor="rgba(255,255,255,0.35)"
            style={styles.caption}
          />

          <Text style={styles.counter}>{caption.length}/2200</Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>Who can see this?</Text>

          <View style={styles.visibilityRow}>
            {(
              [
                ["PUBLIC", "Public"],
                ["FOLLOWERS", "Followers"],
                ["PRIVATE", "Private"],
              ] as const
            ).map(([value, label]) => {
              const selected = visibility === value;

              return (
                <Pressable
                  key={value}
                  onPress={() => setVisibility(value)}
                  style={({ pressed }) => [
                    styles.visibilityButton,
                    selected && styles.visibilityButtonSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.visibilityText,
                      selected && styles.visibilityTextSelected,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <Text style={styles.identityHint}>
          {artist
            ? `Posting as ${artist.name}`
            : "Posting from your Salem-X account"}
        </Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          accessibilityRole="button"
          disabled={uploading || !video}
          onPress={() => void submit()}
          style={({ pressed }) => [
            styles.postButton,
            (!video || uploading) && styles.postButtonDisabled,
            pressed && video && !uploading && styles.pressed,
          ]}
        >
          {uploading ? (
            <ActivityIndicator size="small" color="#312E81" />
          ) : (
            <Text style={styles.postButtonText}>Post Reel</Text>
          )}
        </Pressable>

        <Text style={styles.moderationHint}>
          Reels publish automatically after a successful upload. Community rules still apply.
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingTop: REEL_TOP_SPACING,
  },

  header: {
    height: 58,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 0,
    borderBottomColor: "#E6BE55",
  },

  headerSide: {
    width: 68,
  },

  headerTitle: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },

  cancel: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },

  content: {
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
    padding: 16,
    paddingBottom: 48,
  },

  section: {
    marginTop: 22,
  },

  sectionHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 16,
  },

  headingCopy: {
    flex: 1,
  },

  label: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },

  sectionHint: {
    marginTop: 3,
    color: "rgba(255,255,255,0.48)",
    fontSize: 10,
  },

  caption: {
    minHeight: 90,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: "#171719",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    color: "#FFFFFF",
    fontSize: 13,
    textAlignVertical: "top",
  },

  counter: {
    alignSelf: "flex-end",
    marginTop: 4,
    color: "rgba(255,255,255,0.35)",
    fontSize: 9,
  },

  removeMusic: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "700",
  },

  musicState: {
    height: 125,
    alignItems: "center",
    justifyContent: "center",
  },

  musicList: {
    paddingTop: 10,
    paddingBottom: 4,
    gap: 5,
  },

  trackCard: {
    position: "relative",
    width: 52.5,
  },

  trackCardSelected: {
    opacity: 1,
  },

  trackArtwork: {
    width: 52.5,
    height: 52.5,
    borderRadius: 5,
    backgroundColor: "#202024",
  },

  trackArtworkFallback: {
    alignItems: "center",
    justifyContent: "center",
  },

  musicNote: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 14,
  },

  trackTitle: {
    marginTop: 3,
    color: "#FFFFFF",
    fontSize: 8,
    fontWeight: "700",
  },

  trackArtist: {
    marginTop: 1,
    color: "rgba(255,255,255,0.48)",
    fontSize: 8,
  },

  selectedBadge: {
    position: "absolute",
    top: 3,
    right: 3,
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primaryOrange,
  },

  selectedBadgeText: {
    color: "#312E81",
    fontSize: 12,
    fontWeight: "900",
  },

  editor: {
    marginTop: 16,
    padding: 12,
    borderRadius: 10,
    backgroundColor: "#141416",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  visibilityRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 9,
  },

  visibilityButton: {
    flex: 1,
    minHeight: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#171719",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  visibilityButtonSelected: {
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: "rgba(255,130,60,0.10)",
  },

  visibilityText: {
    color: "rgba(255,255,255,0.58)",
    fontSize: 10,
    fontWeight: "700",
  },

  visibilityTextSelected: {
    color: "#FFFFFF",
  },

  identityHint: {
    marginTop: 20,
    color: "rgba(255,255,255,0.46)",
    fontSize: 10,
    textAlign: "center",
  },

  inlineError: {
    marginTop: 10,
    color: "#FF6B6B",
    fontSize: 10,
  },

  error: {
    marginTop: 12,
    color: "#FF6B6B",
    fontSize: 11,
    textAlign: "center",
  },

  postButton: {
    height: 46,
    marginTop: 18,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primaryOrange,
  },

  postButtonDisabled: {
    opacity: 0.42,
  },

  postButtonText: {
    color: "#312E81",
    fontSize: 12,
    fontWeight: "900",
  },

  moderationHint: {
    marginTop: 8,
    color: "rgba(255,255,255,0.36)",
    fontSize: 9,
    textAlign: "center",
  },

  trimControl: { flex: 1, minHeight: 42, padding: 9, backgroundColor: "#282735", borderRadius: 9, alignItems: "center", justifyContent: "center" },
  trimText: { color: "#FFFFFF", fontSize: 11, fontWeight: "700" },
  pressed: {
    opacity: 0.72,
  },
});
