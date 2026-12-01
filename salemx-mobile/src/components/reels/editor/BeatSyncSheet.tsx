import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type {
  BeatAnalysisResult,
  BeatSyncIntensity,
  EditorAudioTrack,
  EditorClip,
} from "../../../types/editor";
import { analyzeAudioBeats } from "../../../api/beatDetection";

type Props = {
  visible: boolean;
  audioTrack: EditorAudioTrack | null;
  clips: EditorClip[];
  beatAnalysis: BeatAnalysisResult | null;
  appliedBeatSync: {
    intensity: BeatSyncIntensity;
    appliedAt: number;
    bpm: number;
  } | null;
  onSetBeatAnalysis: (analysis: BeatAnalysisResult | null) => void;
  onApplyBeatSync: (intensity: BeatSyncIntensity) => boolean;
  onClearBeatSync: () => void;
  onClose: () => void;
  onOpenMusicModal?: () => void;
};

const INTENSITIES: Array<{
  id: BeatSyncIntensity;
  label: string;
  minSpacing: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  {
    id: "subtle",
    label: "Subtle",
    minSpacing: "≥ 2.0s",
    description: "Cuts only on major musical downbeats for a calm, cinematic flow.",
    icon: "water-outline",
  },
  {
    id: "balanced",
    label: "Balanced",
    minSpacing: "≥ 1.0s",
    description: "Standard musical cuts aligned with primary rhythmic bars.",
    icon: "musical-notes-outline",
  },
  {
    id: "dynamic",
    label: "Dynamic",
    minSpacing: "≥ 0.5s",
    description: "High-energy cuts on strong rhythmic pulses for punchy drops and hooks.",
    icon: "flash-outline",
  },
];

export function BeatSyncSheet({
  visible,
  audioTrack,
  clips,
  beatAnalysis,
  appliedBeatSync,
  onSetBeatAnalysis,
  onApplyBeatSync,
  onClearBeatSync,
  onClose,
  onOpenMusicModal,
}: Props) {
  const [selectedIntensity, setSelectedIntensity] = useState<BeatSyncIntensity>(
    appliedBeatSync?.intensity ?? "balanced"
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Trigger beat analysis when opened if audio track is present and not yet analyzed
  const handleAnalyze = useCallback(async () => {
    if (!audioTrack) return;
    setIsAnalyzing(true);
    setErrorMessage(null);

    try {
      const result = await analyzeAudioBeats(audioTrack);
      onSetBeatAnalysis(result);
      if (result.status === "failed") {
        setErrorMessage(result.errorMessage || "Failed to analyze audio beats.");
      } else if (result.status === "low_energy") {
        setErrorMessage(
          "Audio track is too quiet or silent. Please choose a rhythmic section."
        );
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Failed to connect to beat analysis service.");
    } finally {
      setIsAnalyzing(false);
    }
  }, [audioTrack, onSetBeatAnalysis]);

  useEffect(() => {
    if (visible && audioTrack && !beatAnalysis && !isAnalyzing) {
      handleAnalyze();
    }
  }, [visible, audioTrack, beatAnalysis, isAnalyzing, handleAnalyze]);

  if (!visible) return null;

  const hasAudio = !!audioTrack;
  const isAnalyzed = beatAnalysis && beatAnalysis.status === "success";
  const beatCount = beatAnalysis?.beats.length ?? 0;
  const bpm = beatAnalysis?.bpm ?? 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheetContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <View style={styles.iconBadge}>
                <Ionicons name="pulse" size={20} color="#FBBF24" />
              </View>
              <View>
                <Text style={styles.title}>Beat Synchronization</Text>
                <Text style={styles.subtitle}>
                  Align video cuts perfectly with musical rhythm
                </Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close Beat Sync sheet"
              onPress={onClose}
              style={styles.closeButton}
            >
              <Ionicons name="close" size={22} color="#FFFFFF" />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.content}>
            {/* Audio Track Status Banner */}
            {!hasAudio ? (
              <View style={styles.noAudioCard}>
                <Ionicons name="musical-note-outline" size={32} color="#A78BFA" />
                <Text style={styles.noAudioTitle}>No Music Selected</Text>
                <Text style={styles.noAudioDescription}>
                  Add a music track to your Reel to synchronize video cuts with the beat.
                </Text>
                {onOpenMusicModal && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Select Music Track"
                    onPress={() => {
                      onClose();
                      onOpenMusicModal();
                    }}
                    style={styles.selectMusicButton}
                  >
                    <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.selectMusicText}>Select Music Track</Text>
                  </Pressable>
                )}
              </View>
            ) : (
              <>
                <View style={styles.trackCard}>
                  <View style={styles.trackInfo}>
                    <Ionicons name="musical-notes" size={18} color="#A78BFA" />
                    <View style={styles.trackMeta}>
                      <Text numberOfLines={1} style={styles.trackTitle}>
                        {audioTrack.title}
                      </Text>
                      <Text style={styles.trackSub}>
                        Segment: {((audioTrack.endMS - audioTrack.startMS) / 1000).toFixed(1)}s
                      </Text>
                    </View>
                  </View>

                  {isAnalyzing ? (
                    <View style={styles.analyzingBadge}>
                      <ActivityIndicator size="small" color="#FBBF24" />
                      <Text style={styles.analyzingText}>Detecting beats...</Text>
                    </View>
                  ) : isAnalyzed ? (
                    <View style={styles.analyzedBadge}>
                      <Ionicons name="checkmark-circle" size={16} color="#34D399" />
                      <Text style={styles.analyzedText}>
                        {bpm} BPM • {beatCount} beats
                      </Text>
                    </View>
                  ) : (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Re-analyze track"
                      onPress={handleAnalyze}
                      style={styles.reanalyzeButton}
                    >
                      <Ionicons name="refresh" size={15} color="#FFFFFF" />
                      <Text style={styles.reanalyzeText}>Analyze</Text>
                    </Pressable>
                  )}
                </View>

                {/* Error Banner if any */}
                {errorMessage && (
                  <View style={styles.errorBanner}>
                    <Ionicons name="alert-circle-outline" size={18} color="#EF4444" />
                    <Text style={styles.errorText}>{errorMessage}</Text>
                  </View>
                )}

                {/* Intensity Options */}
                {isAnalyzed && (
                  <View style={styles.section}>
                    <Text style={styles.sectionTitle}>Sync Intensity</Text>
                    <View style={styles.intensityList}>
                      {INTENSITIES.map((item) => {
                        const isSelected = selectedIntensity === item.id;
                        return (
                          <Pressable
                            key={item.id}
                            accessibilityRole="button"
                            accessibilityLabel={`Select ${item.label} intensity`}
                            onPress={() => setSelectedIntensity(item.id)}
                            style={[
                              styles.intensityCard,
                              isSelected && styles.intensityCardSelected,
                            ]}
                          >
                            <View style={styles.intensityHeader}>
                              <View style={styles.intensityTitleRow}>
                                <Ionicons
                                  name={item.icon}
                                  size={18}
                                  color={isSelected ? "#FBBF24" : "#A78BFA"}
                                />
                                <Text
                                  style={[
                                    styles.intensityLabel,
                                    isSelected && styles.intensityLabelSelected,
                                  ]}
                                >
                                  {item.label}
                                </Text>
                              </View>
                              <View
                                style={[
                                  styles.minSpacingPill,
                                  isSelected && styles.minSpacingPillSelected,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.minSpacingText,
                                    isSelected && styles.minSpacingTextSelected,
                                  ]}
                                >
                                  {item.minSpacing}
                                </Text>
                              </View>
                            </View>
                            <Text style={styles.intensityDesc}>
                              {item.description}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    {/* Clip preview info */}
                    <View style={styles.infoBox}>
                      <Ionicons
                        name="information-circle-outline"
                        size={16}
                        color="#9CA3AF"
                      />
                      <Text style={styles.infoText}>
                        {clips.length === 1
                          ? "Single clip mode: Your video will be sliced into rhythmic segments without dropping any frames."
                          : `Multi-clip mode: ${clips.length} clips will adjust cut points to snap precisely to detected beats (minimum 500ms duration).`}
                      </Text>
                    </View>
                  </View>
                )}
              </>
            )}
          </ScrollView>

          {/* Bottom Action Footer */}
          {hasAudio && isAnalyzed && (
            <View style={styles.footer}>
              {appliedBeatSync && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Revert Beat Sync"
                  onPress={() => {
                    onClearBeatSync();
                    onClose();
                  }}
                  style={styles.revertButton}
                >
                  <Ionicons name="arrow-undo-outline" size={18} color="#EF4444" />
                  <Text style={styles.revertText}>Revert Sync</Text>
                </Pressable>
              )}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Apply Beat Sync"
                onPress={() => {
                  const ok = onApplyBeatSync(selectedIntensity);
                  if (ok) {
                    onClose();
                  }
                }}
                style={[
                  styles.applyButton,
                  appliedBeatSync?.intensity === selectedIntensity &&
                    styles.applyButtonCurrent,
                ]}
              >
                <Ionicons
                  name={
                    appliedBeatSync?.intensity === selectedIntensity
                      ? "checkmark"
                      : "sparkles"
                  }
                  size={18}
                  color="#111017"
                />
                <Text style={styles.applyButtonText}>
                  {appliedBeatSync?.intensity === selectedIntensity
                    ? "Applied to Timeline"
                    : `Apply ${selectedIntensity.charAt(0).toUpperCase() + selectedIntensity.slice(1)} Sync`}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "flex-end",
  },
  sheetContainer: {
    backgroundColor: "#181722",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "85%",
    paddingBottom: 24,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#272535",
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  iconBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(251, 191, 36, 0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  subtitle: {
    fontSize: 12,
    color: "#9CA3AF",
    marginTop: 1,
  },
  closeButton: {
    padding: 6,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  noAudioCard: {
    alignItems: "center",
    padding: 24,
    backgroundColor: "#1F1D2C",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#2E2B3E",
    gap: 10,
  },
  noAudioTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  noAudioDescription: {
    fontSize: 13,
    color: "#9CA3AF",
    textAlign: "center",
    lineHeight: 18,
  },
  selectMusicButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#7C3AED",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 6,
  },
  selectMusicText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  trackCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#222030",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#312E44",
  },
  trackInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  trackMeta: {
    flex: 1,
  },
  trackTitle: {
    fontSize: 14,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  trackSub: {
    fontSize: 11,
    color: "#9CA3AF",
    marginTop: 2,
  },
  analyzingBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(251, 191, 36, 0.12)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  analyzingText: {
    fontSize: 11,
    fontWeight: "500",
    color: "#FBBF24",
  },
  analyzedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(52, 211, 153, 0.15)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  analyzedText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#34D399",
  },
  reanalyzeButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#3B384F",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  reanalyzeText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#FFFFFF",
  },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.3)",
  },
  errorText: {
    fontSize: 12,
    color: "#FCA5A5",
    flex: 1,
  },
  section: {
    gap: 10,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "600",
    color: "#E5E7EB",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  intensityList: {
    gap: 10,
  },
  intensityCard: {
    backgroundColor: "#201E2D",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#2E2B3E",
    gap: 6,
  },
  intensityCardSelected: {
    borderColor: "#FBBF24",
    backgroundColor: "#2B2635",
  },
  intensityHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  intensityTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  intensityLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  intensityLabelSelected: {
    color: "#FBBF24",
  },
  minSpacingPill: {
    backgroundColor: "#2E2B3E",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  minSpacingPillSelected: {
    backgroundColor: "rgba(251, 191, 36, 0.2)",
  },
  minSpacingText: {
    fontSize: 10,
    fontWeight: "600",
    color: "#9CA3AF",
  },
  minSpacingTextSelected: {
    color: "#FBBF24",
  },
  intensityDesc: {
    fontSize: 12,
    color: "#9CA3AF",
    lineHeight: 16,
  },
  infoBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    backgroundColor: "rgba(255, 255, 255, 0.04)",
    padding: 10,
    borderRadius: 8,
    marginTop: 4,
  },
  infoText: {
    fontSize: 11,
    color: "#9CA3AF",
    flex: 1,
    lineHeight: 15,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#272535",
  },
  revertButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: "rgba(239, 68, 68, 0.15)",
    borderWidth: 1,
    borderColor: "rgba(239, 68, 68, 0.3)",
  },
  revertText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#EF4444",
  },
  applyButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#FBBF24",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  applyButtonCurrent: {
    backgroundColor: "#34D399",
  },
  applyButtonText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#111017",
  },
});
