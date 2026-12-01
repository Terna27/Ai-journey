import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { EditorClip } from "../../../types/editor";

type Props = {
  clip: EditorClip | null;
  onApplyTrim: (clipId: string, startMS: number, endMS: number) => void;
  onClose: () => void;
  currentPlayheadMS: number;
};

export function TrimToolSheet({ clip, onApplyTrim, onClose, currentPlayheadMS }: Props) {
  if (!clip) {
    return (
      <View style={styles.sheetContainer}>
        <Text style={styles.emptyText}>Please select a clip to trim</Text>
      </View>
    );
  }

  const durationSec = (clip.durationMS / 1000).toFixed(1);
  const startSec = (clip.trimStartMS / 1000).toFixed(1);
  const endSec = (clip.trimEndMS / 1000).toFixed(1);
  const trimmedDurationSec = ((clip.trimEndMS - clip.trimStartMS) / 1000).toFixed(1);

  const stepStart = (deltaMS: number) => {
    const nextStart = Math.max(0, Math.min(clip.trimEndMS - 500, clip.trimStartMS + deltaMS));
    onApplyTrim(clip.id, nextStart, clip.trimEndMS);
  };

  const stepEnd = (deltaMS: number) => {
    const nextEnd = Math.min(clip.durationMS, Math.max(clip.trimStartMS + 500, clip.trimEndMS + deltaMS));
    onApplyTrim(clip.id, clip.trimStartMS, nextEnd);
  };

  const setStartToPlayhead = () => {
    if (currentPlayheadMS < clip.trimEndMS - 500) {
      onApplyTrim(clip.id, currentPlayheadMS, clip.trimEndMS);
    }
  };

  const setEndToPlayhead = () => {
    if (currentPlayheadMS > clip.trimStartMS + 500) {
      onApplyTrim(clip.id, clip.trimStartMS, currentPlayheadMS);
    }
  };

  const resetTrim = () => {
    onApplyTrim(clip.id, 0, clip.durationMS);
  };

  return (
    <View style={styles.sheetContainer}>
      <View style={styles.sheetHeader}>
        <Text style={styles.sheetTitle}>Trim Clip</Text>
        <Text style={styles.durationSummary}>Duration: {trimmedDurationSec}s</Text>
        <Pressable hitSlop={10} onPress={onClose}>
          <Ionicons name="checkmark-circle" size={26} color="#7C3AED" />
        </Pressable>
      </View>

      {/* Adjust Start */}
      <View style={styles.controlRow}>
        <Text style={styles.controlLabel}>Start: {startSec}s</Text>
        <View style={styles.stepperGroup}>
          <Pressable onPress={() => stepStart(-500)} style={styles.stepBtn}>
            <Text style={styles.stepText}>-0.5s</Text>
          </Pressable>
          <Pressable onPress={() => stepStart(500)} style={styles.stepBtn}>
            <Text style={styles.stepText}>+0.5s</Text>
          </Pressable>
          <Pressable onPress={setStartToPlayhead} style={styles.actionBtn}>
            <Text style={styles.actionBtnText}>Set to Playhead</Text>
          </Pressable>
        </View>
      </View>

      {/* Adjust End */}
      <View style={styles.controlRow}>
        <Text style={styles.controlLabel}>End: {endSec}s</Text>
        <View style={styles.stepperGroup}>
          <Pressable onPress={() => stepEnd(-500)} style={styles.stepBtn}>
            <Text style={styles.stepText}>-0.5s</Text>
          </Pressable>
          <Pressable onPress={() => stepEnd(500)} style={styles.stepBtn}>
            <Text style={styles.stepText}>+0.5s</Text>
          </Pressable>
          <Pressable onPress={setEndToPlayhead} style={styles.actionBtn}>
            <Text style={styles.actionBtnText}>Set to Playhead</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.footerRow}>
        <Pressable onPress={resetTrim} style={styles.resetBtn}>
          <Text style={styles.resetText}>Reset to full clip</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheetContainer: {
    backgroundColor: "#1A1924",
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: "#2A283A",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  durationSummary: {
    fontSize: 13,
    fontWeight: "600",
    color: "#A78BFA",
  },
  controlRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginVertical: 6,
  },
  controlLabel: {
    fontSize: 13,
    color: "rgba(255,255,255,0.85)",
    fontWeight: "600",
    minWidth: 90,
  },
  stepperGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  stepBtn: {
    backgroundColor: "#2B283D",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  stepText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "600",
  },
  actionBtn: {
    backgroundColor: "#7C3AED",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  actionBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  footerRow: {
    marginTop: 8,
    alignItems: "flex-end",
  },
  resetBtn: {
    paddingVertical: 4,
  },
  resetText: {
    color: "#9CA3AF",
    fontSize: 12,
  },
  emptyText: {
    color: "rgba(255,255,255,0.5)",
    textAlign: "center",
    paddingVertical: 20,
  },
});
