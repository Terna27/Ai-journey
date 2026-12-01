import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { EditorClip } from "../../../types/editor";

type Props = {
  clip: EditorClip | null;
  onSplit: (clipId: string) => void;
  onClose: () => void;
  localMS: number;
};

export function SplitToolSheet({ clip, onSplit, onClose, localMS }: Props) {
  if (!clip) {
    return (
      <View style={styles.sheetContainer}>
        <Text style={styles.emptyText}>Please select a clip to split</Text>
      </View>
    );
  }

  const splitSec = (localMS / 1000).toFixed(1);
  const canSplit = localMS > clip.trimStartMS + 500 && localMS < clip.trimEndMS - 500;

  return (
    <View style={styles.sheetContainer}>
      <View style={styles.sheetHeader}>
        <Text style={styles.sheetTitle}>Split Clip</Text>
        <Pressable hitSlop={10} onPress={onClose}>
          <Ionicons name="close-circle" size={24} color="rgba(255,255,255,0.4)" />
        </Pressable>
      </View>

      <Text style={styles.explanation}>
        Position the playhead on the timeline and tap split to divide this clip into two separate segments.
      </Text>

      <View style={styles.splitPositionBox}>
        <Ionicons name="cut" size={20} color="#A78BFA" />
        <Text style={styles.splitPositionText}>Current position: {splitSec}s</Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Split clip at playhead"
        disabled={!canSplit}
        onPress={() => {
          onSplit(clip.id);
          onClose();
        }}
        style={[styles.splitButton, !canSplit && styles.disabledButton]}
      >
        <Ionicons name="git-commit" size={20} color="#FFFFFF" />
        <Text style={styles.splitButtonText}>
          {canSplit ? `Split at ${splitSec}s` : "Move playhead into clip to split"}
        </Text>
      </Pressable>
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
    marginBottom: 8,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  explanation: {
    fontSize: 12,
    color: "rgba(255,255,255,0.6)",
    lineHeight: 18,
    marginBottom: 12,
  },
  splitPositionBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#272438",
    padding: 10,
    borderRadius: 8,
    marginBottom: 14,
  },
  splitPositionText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "600",
  },
  splitButton: {
    backgroundColor: "#7C3AED",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
  },
  disabledButton: {
    backgroundColor: "#332F46",
    opacity: 0.6,
  },
  splitButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  emptyText: {
    color: "rgba(255,255,255,0.5)",
    textAlign: "center",
    paddingVertical: 20,
  },
});
