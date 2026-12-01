import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { EditorClip } from "../../../types/editor";
import { TouchSlider } from "../../common/TouchSlider";

type Props = {
  clip: EditorClip | null;
  onSetSpeed: (clipId: string, speed: number) => void;
  onClose: () => void;
};

const SPEED_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];

export function SpeedToolSheet({ clip, onSetSpeed, onClose }: Props) {
  if (!clip) {
    return (
      <View style={styles.sheetContainer}>
        <Text style={styles.emptyText}>Please select a clip to change speed</Text>
      </View>
    );
  }

  const currentSpeed = clip.speed || 1.0;

  return (
    <View style={styles.sheetContainer}>
      <View style={styles.sheetHeader}>
        <Text style={styles.sheetTitle}>Playback Speed</Text>
        <Pressable hitSlop={10} onPress={onClose}>
          <Ionicons name="checkmark-circle" size={26} color="#7C3AED" />
        </Pressable>
      </View>

      <Text style={styles.explanation}>
        Slide to adjust playback rate continuously. Audio pitch and clip duration adapt automatically.
      </Text>

      {/* Continuous Speed Touch Slider */}
      <View style={styles.sliderBox}>
        <TouchSlider
          value={currentSpeed}
          min={0.5}
          max={2.0}
          step={0.05}
          unit="x"
          valueFormatter={(v) => `${v.toFixed(2)}x`}
          minLabel="0.50x (Slow)"
          maxLabel="2.00x (Fast)"
          accentColor="#10B981"
          onValueChange={(val) => onSetSpeed(clip.id, Number(val.toFixed(2)))}
        />
      </View>

      {/* Preset Quick Chips */}
      <View style={styles.presetsRow}>
        {SPEED_PRESETS.map((preset) => {
          const isSelected = Math.abs(currentSpeed - preset) < 0.03;
          return (
            <Pressable
              key={preset}
              accessibilityRole="button"
              accessibilityLabel={`${preset}x speed preset`}
              onPress={() => onSetSpeed(clip.id, preset)}
              style={[
                styles.presetChip,
                isSelected && styles.presetChipSelected,
              ]}
            >
              <Text
                style={[
                  styles.presetChipText,
                  isSelected && styles.presetChipTextSelected,
                ]}
              >
                {preset}x
              </Text>
            </Pressable>
          );
        })}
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
    marginBottom: 12,
  },
  emptyText: {
    color: "rgba(255,255,255,0.5)",
    textAlign: "center",
    paddingVertical: 20,
  },
  sliderBox: {
    marginBottom: 12,
  },
  presetsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#282538",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  presetChipSelected: {
    backgroundColor: "#10B981",
    borderColor: "#10B981",
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: "rgba(255,255,255,0.8)",
  },
  presetChipTextSelected: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
});
