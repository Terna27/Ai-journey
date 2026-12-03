import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DimensionValue,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { EditorAudioTrack } from "../../../types/editor";
import { TouchSlider } from "../../common/TouchSlider";
import { useReelAudioPreview } from "../../../hooks/useReelAudioPreview";

type Props = {
  visible: boolean;
  audioTrack: EditorAudioTrack | null;
  totalProjectDurationMS: number;
  onUpdateAudioTrack: (updates: {
    startMS: number;
    endMS: number;
    offsetMS?: number;
    volume?: number;
  }) => void;
  onReplaceSong: () => void;
  onRemoveSong: () => void;
  onClose: () => void;
  onOpenBeatSync?: () => void;
};

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
}

export function MusicEditSheet({
  visible,
  audioTrack,
  totalProjectDurationMS,
  onUpdateAudioTrack,
  onReplaceSong,
  onRemoveSong,
  onClose,
  onOpenBeatSync,
}: Props) {
  const fullDurationMS = Math.max(audioTrack?.durationMS ?? 0, 180_000); // e.g. 220s / 3m 40s
  const [sourceOffsetMS, setSourceOffsetMS] = useState(audioTrack?.offsetMS || 0);
  const [projectStartMS, setProjectStartMS] = useState(audioTrack?.startMS ?? 0);
  const [projectEndMS, setProjectEndMS] = useState(audioTrack?.endMS ?? 15_000);
  const [volume, setVolume] = useState(audioTrack?.volume ?? 0.8);
  const [waveformWidth, setWaveformWidth] = useState(320);

  const audioPreview = useReelAudioPreview();

  useEffect(() => {
    if (!visible) {
      audioPreview.stop();
    }
  }, [visible, audioPreview.stop]);

  useEffect(() => {
    if (!audioTrack) return;
    setSourceOffsetMS(audioTrack.offsetMS || 0);
    setProjectStartMS(audioTrack.startMS);
    setProjectEndMS(audioTrack.endMS);
    setVolume(audioTrack.volume ?? 0.8);
  }, [
    visible,
    audioTrack?.musicID,
    audioTrack?.audioURL,
    audioTrack?.startMS,
    audioTrack?.endMS,
    audioTrack?.offsetMS,
    audioTrack?.volume,
  ]);

  // Selected duration on project timeline
  const selectedDurationMS = Math.max(1000, projectEndMS - projectStartMS);
  const sourceEndMS = Math.min(fullDurationMS, sourceOffsetMS + selectedDurationMS);

  // Full Song Waveform Height Samples (representing entire source song)
  const fullWaveformSamples = useMemo(() => {
    const bars = [];
    // 70 bars representing full song spectrum
    const seed = [
      12, 16, 22, 28, 35, 42, 38, 30, 24, 18, 14, 20, 28, 36, 44, 48, 42, 32, 26, 20,
      16, 24, 32, 40, 46, 50, 45, 38, 28, 22, 18, 25, 34, 42, 48, 52, 46, 36, 28, 22,
      15, 20, 30, 38, 44, 48, 42, 35, 26, 20, 16, 24, 32, 40, 45, 48, 42, 34, 26, 20,
      14, 18, 26, 34, 40, 44, 36, 28, 20, 14,
    ];
    for (let i = 0; i < 70; i++) {
      bars.push(seed[i % seed.length]);
    }
    return bars;
  }, []);

  // Update callbacks
  const handleVolumeChange = (newVol: number) => {
    setVolume(newVol);
    onUpdateAudioTrack({
      startMS: projectStartMS,
      endMS: projectEndMS,
      offsetMS: sourceOffsetMS,
      volume: newVol,
    });
  };

  const handleProjectStartChange = (newStart: number) => {
    const curLen = projectEndMS - projectStartMS;
    const clampedStart = Math.max(0, Math.min(totalProjectDurationMS - 1000, newStart));
    const newEnd = clampedStart + curLen;
    setProjectStartMS(clampedStart);
    setProjectEndMS(newEnd);
    onUpdateAudioTrack({
      startMS: clampedStart,
      endMS: newEnd,
      offsetMS: sourceOffsetMS,
      volume,
    });
  };

  // Stable PanResponder for Source Trim Window Dragging
  const windowDragRef = useRef({ startOffset: sourceOffsetMS });
  const waveformWidthRef = useRef(waveformWidth);
  waveformWidthRef.current = waveformWidth;

  const windowPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        windowDragRef.current = { startOffset: sourceOffsetMS };
      },
      onPanResponderMove: (_, g) => {
        const w = waveformWidthRef.current;
        if (w <= 0) return;
        const deltaMS = (g.dx / w) * fullDurationMS;
        const maxOffset = fullDurationMS - selectedDurationMS;
        const nextOffset = Math.max(0, Math.min(maxOffset, windowDragRef.current.startOffset + deltaMS));
        setSourceOffsetMS(Math.round(nextOffset));
      },
      onPanResponderRelease: () => {
        onUpdateAudioTrack({
          startMS: projectStartMS,
          endMS: projectEndMS,
          offsetMS: sourceOffsetMS,
          volume,
        });
      },
      onPanResponderTerminate: () => {
        onUpdateAudioTrack({
          startMS: projectStartMS,
          endMS: projectEndMS,
          offsetMS: sourceOffsetMS,
          volume,
        });
      },
    })
  ).current;

  // Stable PanResponder for Left Handle (Source Offset Start)
  const leftHandleRef = useRef({ startOffset: sourceOffsetMS, curDuration: selectedDurationMS });
  const leftHandlePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        leftHandleRef.current = { startOffset: sourceOffsetMS, curDuration: selectedDurationMS };
      },
      onPanResponderMove: (_, g) => {
        const w = waveformWidthRef.current;
        if (w <= 0) return;
        const deltaMS = (g.dx / w) * fullDurationMS;
        const curEnd = leftHandleRef.current.startOffset + leftHandleRef.current.curDuration;
        const maxStart = curEnd - 1000; // minimum 1s duration
        const nextStart = Math.max(0, Math.min(maxStart, leftHandleRef.current.startOffset + deltaMS));
        const newDuration = curEnd - nextStart;
        setSourceOffsetMS(Math.round(nextStart));
        setProjectEndMS(projectStartMS + Math.round(newDuration));
      },
      onPanResponderRelease: () => {
        onUpdateAudioTrack({
          startMS: projectStartMS,
          endMS: projectEndMS,
          offsetMS: sourceOffsetMS,
          volume,
        });
      },
      onPanResponderTerminate: () => {
        onUpdateAudioTrack({
          startMS: projectStartMS,
          endMS: projectEndMS,
          offsetMS: sourceOffsetMS,
          volume,
        });
      },
    })
  ).current;

  // Stable PanResponder for Right Handle (Source Duration End)
  const rightHandleRef = useRef({ startDuration: selectedDurationMS });
  const rightHandlePanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        rightHandleRef.current = { startDuration: selectedDurationMS };
      },
      onPanResponderMove: (_, g) => {
        const w = waveformWidthRef.current;
        if (w <= 0) return;
        const deltaMS = (g.dx / w) * fullDurationMS;
        const maxDuration = fullDurationMS - sourceOffsetMS;
        const nextDuration = Math.max(1000, Math.min(maxDuration, rightHandleRef.current.startDuration + deltaMS));
        setProjectEndMS(projectStartMS + Math.round(nextDuration));
      },
      onPanResponderRelease: () => {
        onUpdateAudioTrack({
          startMS: projectStartMS,
          endMS: projectEndMS,
          offsetMS: sourceOffsetMS,
          volume,
        });
      },
      onPanResponderTerminate: () => {
        onUpdateAudioTrack({
          startMS: projectStartMS,
          endMS: projectEndMS,
          offsetMS: sourceOffsetMS,
          volume,
        });
      },
    })
  ).current;

  // Toggle Audio Preview
  const handleTogglePreview = () => {
    if (!audioTrack) return;
    if (audioPreview.previewing) {
      audioPreview.stop();
    } else {
      void audioPreview.preview(audioTrack.audioURL, sourceOffsetMS, sourceEndMS);
    }
  };

  const handleClose = () => {
    audioPreview.stop();
    onClose();
  };

  if (!audioTrack) {
    return null;
  }

  // Normalization percentages along full song timeline [0..100%]
  const windowLeftPct = `${Math.max(0, Math.min(100, (sourceOffsetMS / fullDurationMS) * 100)).toFixed(2)}%` as DimensionValue;
  const windowWidthPct = `${Math.max(5, Math.min(100, (selectedDurationMS / fullDurationMS) * 100)).toFixed(2)}%` as DimensionValue;
  const windowRightPct = `${Math.max(0, Math.min(100, ((sourceOffsetMS + selectedDurationMS) / fullDurationMS) * 100)).toFixed(2)}%` as DimensionValue;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleClose}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable hitSlop={10} onPress={handleClose} style={styles.headerBtn}>
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text numberOfLines={1} style={styles.headerTitle}>
              {audioTrack.title}
            </Text>
            <Text numberOfLines={1} style={styles.headerArtist}>
              {audioTrack.artistName}
            </Text>
          </View>
          <Pressable
            hitSlop={10}
            onPress={() => {
              handleClose();
            }}
            style={styles.doneBtn}
          >
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Quick Audio Preview & Actions */}
          <View style={styles.actionsBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Listen preview"
              onPress={handleTogglePreview}
              style={[styles.previewPlayBtn, audioPreview.previewing && styles.previewPlayBtnActive]}
            >
              <Ionicons
                name={audioPreview.previewing ? "pause" : "play"}
                size={18}
                color="#FFFFFF"
              />
              <Text style={styles.previewPlayText}>
                {audioPreview.previewing ? "Pause Preview" : "Preview Music"}
              </Text>
            </Pressable>

            <View style={styles.manageBtns}>
              <Pressable
                onPress={() => {
                  audioPreview.stop();
                  onReplaceSong();
                }}
                style={styles.actionPill}
              >
                <Ionicons name="swap-horizontal" size={14} color="#A78BFA" />
                <Text style={styles.actionPillText}>Replace</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  audioPreview.stop();
                  onRemoveSong();
                }}
                style={[styles.actionPill, styles.actionPillDanger]}
              >
                <Ionicons name="trash-outline" size={14} color="#EF4444" />
                <Text style={[styles.actionPillText, styles.dangerText]}>Remove</Text>
              </Pressable>
            </View>
          </View>

          {/* Time Statistics Cards */}
          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>FULL SONG</Text>
              <Text style={styles.statValue}>{formatTime(fullDurationMS)}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>SELECTED SECTION</Text>
              <Text style={styles.statValue}>{(selectedDurationMS / 1000).toFixed(1)}s</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>SONG OFFSET</Text>
              <Text style={styles.statValue}>{formatTime(sourceOffsetMS)} - {formatTime(sourceEndMS)}</Text>
            </View>
            <View style={styles.statCard}>
              <Text style={styles.statLabel}>PROJECT TIMELINE</Text>
              <Text style={styles.statValue}>{formatTime(projectStartMS)} - {formatTime(projectEndMS)}</Text>
            </View>
          </View>

          {/* Section 1: Complete Available Song Waveform */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Ionicons name="radio-outline" size={18} color="#8B5CF6" />
              <Text style={styles.sectionTitle}>Full Song Waveform (Source Selection)</Text>
            </View>
            <Text style={styles.sectionHint}>
              Drag the illuminated window to select your favorite section (chorus / hook). Drag handles to trim.
            </Text>

            <View
              style={styles.waveformContainer}
              onLayout={(e) => setWaveformWidth(e.nativeEvent.layout.width)}
            >
              {/* Full Background Waveform */}
              <View style={styles.waveformBarsRow}>
                {fullWaveformSamples.map((h, i) => (
                  <View
                    key={i}
                    style={[
                      styles.waveformBarItem,
                      { height: Math.round(h * 0.9) },
                    ]}
                  />
                ))}
              </View>

              {/* Shaded Dimmed Overlays for unselected sections */}
              <View style={[styles.dimmedOverlay, { left: 0, width: windowLeftPct }]} />
              <View
                style={[
                  styles.dimmedOverlay,
                  {
                    left: windowRightPct,
                    right: 0,
                  },
                ]}
              />

              {/* Active Highlight Selection Window */}
              <View
                style={[
                  styles.selectionWindow,
                  {
                    left: windowLeftPct,
                    width: windowWidthPct,
                  },
                ]}
                {...windowPanResponder.panHandlers}
              >
                {/* Left Trim Handle */}
                <View
                  style={styles.handleLeft}
                  {...leftHandlePanResponder.panHandlers}
                >
                  <View style={styles.handleBar} />
                </View>

                {/* Window Center Indicator */}
                <View style={styles.windowCenterBadge}>
                  <Text style={styles.windowCenterText}>
                    {(selectedDurationMS / 1000).toFixed(1)}s
                  </Text>
                </View>

                {/* Right Trim Handle */}
                <View
                  style={styles.handleRight}
                  {...rightHandlePanResponder.panHandlers}
                >
                  <View style={styles.handleBar} />
                </View>
              </View>
            </View>

            {/* Waveform Time Axis Markings */}
            <View style={styles.timeAxisRow}>
              <Text style={styles.axisText}>00:00</Text>
              <Text style={styles.axisText}>{formatTime(fullDurationMS * 0.25)}</Text>
              <Text style={styles.axisText}>{formatTime(fullDurationMS * 0.5)}</Text>
              <Text style={styles.axisText}>{formatTime(fullDurationMS * 0.75)}</Text>
              <Text style={styles.axisText}>{formatTime(fullDurationMS)}</Text>
            </View>
          </View>

          {/* Section 2: Project Placement Timing */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Ionicons name="time-outline" size={18} color="#10B981" />
              <Text style={styles.sectionTitle}>Project Timeline Placement</Text>
            </View>
            <Text style={styles.sectionHint}>
              Adjust when the background music begins playing in the Reel.
            </Text>

            <TouchSlider
              label="Music Starts At"
              value={Math.round(projectStartMS / 1000)}
              min={0}
              max={Math.max(1, Math.round((totalProjectDurationMS - 1000) / 1000))}
              step={0.5}
              unit="s"
              valueFormatter={(v) => `${v.toFixed(1)}s into Reel`}
              minLabel="0.0s (Beginning)"
              maxLabel={`${(totalProjectDurationMS / 1000).toFixed(1)}s (End)`}
              accentColor="#10B981"
              onValueChange={(val) => handleProjectStartChange(Math.round(val * 1000))}
            />
          </View>

          {/* Shortcut to Beat Synchronization */}
          {onOpenBeatSync && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open Beat Synchronization"
              disabled={totalProjectDurationMS <= 0}
              onPress={() => {
                audioPreview.stop();
                onClose();
                onOpenBeatSync();
              }}
              style={[
                styles.beatSyncBanner,
                totalProjectDurationMS <= 0 && { opacity: 0.5 },
              ]}
            >
              <View style={styles.beatSyncBannerLeft}>
                <View style={styles.beatSyncBadge}>
                  <Ionicons name="pulse" size={18} color="#FBBF24" />
                </View>
                <View style={styles.beatSyncTextCol}>
                  <Text style={styles.beatSyncBannerTitle}>Beat Sync Video Cuts</Text>
                  <Text style={styles.beatSyncBannerSub}>
                    {totalProjectDurationMS > 0
                      ? "Automatically snap your video cuts to this song's rhythm"
                      : "Add a video clip first to align cuts to this song's beats"}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#FBBF24" />
            </Pressable>
          )}

          {/* Section 3: Music Volume Slider */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeader}>
              <Ionicons name="volume-high-outline" size={18} color="#8B5CF6" />
              <Text style={styles.sectionTitle}>Music Volume</Text>
            </View>

            <TouchSlider
              value={Math.round(volume * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              minLabel="0% (Muted)"
              maxLabel="100% (Full)"
              accentColor="#8B5CF6"
              onValueChange={(val) => handleVolumeChange(val / 100)}
            />
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#12111A",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  headerBtn: {
    padding: 4,
  },
  headerCenter: {
    flex: 1,
    marginHorizontal: 12,
    alignItems: "center",
  },
  headerTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  headerArtist: {
    color: "rgba(255,255,255,0.5)",
    fontSize: 12,
    marginTop: 2,
  },
  doneBtn: {
    backgroundColor: "#7C3AED",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  doneText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  actionsBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  previewPlayBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#8B5CF6",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
  previewPlayBtnActive: {
    backgroundColor: "#EF4444",
  },
  previewPlayText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  manageBtns: {
    flexDirection: "row",
    gap: 8,
  },
  actionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  actionPillDanger: {
    borderColor: "rgba(239,68,68,0.25)",
  },
  actionPillText: {
    fontSize: 12,
    color: "#A78BFA",
    fontWeight: "600",
  },
  dangerText: {
    color: "#EF4444",
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    minWidth: "45%",
    backgroundColor: "#1C1B27",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
  },
  statLabel: {
    fontSize: 10,
    fontWeight: "700",
    color: "rgba(255,255,255,0.45)",
    letterSpacing: 0.5,
  },
  statValue: {
    fontSize: 13,
    fontWeight: "700",
    color: "#FFFFFF",
    marginTop: 4,
  },
  sectionCard: {
    backgroundColor: "#1A1926",
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  sectionHint: {
    fontSize: 12,
    color: "rgba(255,255,255,0.5)",
    marginBottom: 14,
  },
  waveformContainer: {
    height: 90,
    backgroundColor: "#242235",
    borderRadius: 8,
    position: "relative",
    overflow: "hidden",
    justifyContent: "center",
  },
  waveformBarsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 6,
    width: "100%",
  },
  waveformBarItem: {
    width: 3,
    borderRadius: 1.5,
    backgroundColor: "#A78BFA",
  },
  dimmedOverlay: {
    position: "absolute",
    top: 0,
    bottom: 0,
    backgroundColor: "rgba(10,9,16,0.72)",
  },
  selectionWindow: {
    position: "absolute",
    top: 0,
    bottom: 0,
    borderWidth: 2,
    borderColor: "#F59E0B",
    backgroundColor: "rgba(245,158,11,0.12)",
    borderRadius: 6,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  handleLeft: {
    width: 22,
    height: "100%",
    backgroundColor: "#F59E0B",
    borderTopLeftRadius: 4,
    borderBottomLeftRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  handleRight: {
    width: 22,
    height: "100%",
    backgroundColor: "#F59E0B",
    borderTopRightRadius: 4,
    borderBottomRightRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  handleBar: {
    width: 3,
    height: 18,
    backgroundColor: "#1A1926",
    borderRadius: 1.5,
  },
  windowCenterBadge: {
    backgroundColor: "rgba(0,0,0,0.65)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  windowCenterText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
  },
  timeAxisRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
    paddingHorizontal: 2,
  },
  axisText: {
    fontSize: 10,
    color: "rgba(255,255,255,0.4)",
  },
  beatSyncBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(251, 191, 36, 0.08)",
    borderWidth: 1,
    borderColor: "rgba(251, 191, 36, 0.3)",
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
  },
  beatSyncBannerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  beatSyncBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(251, 191, 36, 0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  beatSyncTextCol: {
    flex: 1,
  },
  beatSyncBannerTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FBBF24",
  },
  beatSyncBannerSub: {
    fontSize: 12,
    color: "rgba(255, 255, 255, 0.7)",
    marginTop: 2,
  },
});
