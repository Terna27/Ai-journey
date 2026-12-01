import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

type Props = {
  isPlaying: boolean;
  onTogglePlay: () => void;
  currentMS: number;
  totalMS: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
};

function formatTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
}

export function EditorPlaybackBar({
  isPlaying,
  onTogglePlay,
  currentMS,
  totalMS,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: Props) {
  return (
    <View style={styles.container}>
      {/* Undo and Redo buttons on left */}
      <View style={styles.historyGroup}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Undo edit"
          disabled={!canUndo}
          onPress={onUndo}
          style={({ pressed }) => [
            styles.historyButton,
            !canUndo && styles.disabledButton,
            pressed && canUndo && styles.pressed,
          ]}
        >
          <Ionicons
            name="arrow-undo"
            size={18}
            color={canUndo ? "#FFFFFF" : "rgba(255,255,255,0.25)"}
          />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Redo edit"
          disabled={!canRedo}
          onPress={onRedo}
          style={({ pressed }) => [
            styles.historyButton,
            !canRedo && styles.disabledButton,
            pressed && canRedo && styles.pressed,
          ]}
        >
          <Ionicons
            name="arrow-redo"
            size={18}
            color={canRedo ? "#FFFFFF" : "rgba(255,255,255,0.25)"}
          />
        </Pressable>
      </View>

      {/* Play/Pause in center */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isPlaying ? "Pause" : "Play"}
        onPress={onTogglePlay}
        style={({ pressed }) => [styles.playButton, pressed && styles.pressed]}
      >
        <Ionicons
          name={isPlaying ? "pause" : "play"}
          size={20}
          color="#FFFFFF"
          style={!isPlaying ? { marginLeft: 2 } : undefined}
        />
      </Pressable>

      {/* Timestamp on right */}
      <View style={styles.timestampContainer}>
        <Text style={styles.currentTimestamp}>{formatTime(currentMS)}</Text>
        <Text style={styles.separator}>/</Text>
        <Text style={styles.totalTimestamp}>{formatTime(totalMS)}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    backgroundColor: "#131218",
  },
  historyGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  historyButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#1D1B26",
    alignItems: "center",
    justifyContent: "center",
  },
  disabledButton: {
    opacity: 0.4,
  },
  playButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#7C3AED",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#7C3AED",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
    elevation: 3,
  },
  timestampContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minWidth: 80,
    justifyContent: "flex-end",
  },
  currentTimestamp: {
    fontSize: 14,
    fontWeight: "700",
    color: "#FFFFFF",
    fontVariant: ["tabular-nums"],
  },
  separator: {
    fontSize: 13,
    color: "rgba(255,255,255,0.4)",
  },
  totalTimestamp: {
    fontSize: 13,
    fontWeight: "500",
    color: "rgba(255,255,255,0.5)",
    fontVariant: ["tabular-nums"],
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.95 }],
  },
});
