import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { EditorFilterType } from "../../../types/editor";
import { TouchSlider } from "../../common/TouchSlider";

type Props = {
  currentFilter: EditorFilterType;
  filterIntensity?: number;
  onSelectFilter: (filter: EditorFilterType) => void;
  onSetFilterIntensity?: (intensity: number) => void;
  onClose: () => void;
};

const FILTER_PRESETS: Array<{
  id: EditorFilterType;
  label: string;
  previewColor: string;
}> = [
  { id: "normal", label: "Normal", previewColor: "#6B7280" },
  { id: "vivid", label: "Vivid", previewColor: "#F97316" },
  { id: "warm", label: "Warm", previewColor: "#F59E0B" },
  { id: "cool", label: "Cool", previewColor: "#3B82F6" },
  { id: "vintage", label: "Vintage", previewColor: "#A16207" },
  { id: "mono", label: "B&W", previewColor: "#374151" },
  { id: "dramatic", label: "Dramatic", previewColor: "#7C3AED" },
];

export function FilterToolSheet({
  currentFilter,
  filterIntensity = 1.0,
  onSelectFilter,
  onSetFilterIntensity,
  onClose,
}: Props) {
  const intensityPct = Math.round(filterIntensity * 100);

  return (
    <View style={styles.sheetContainer}>
      <View style={styles.sheetHeader}>
        <Text style={styles.sheetTitle}>Video Filters</Text>
        <Pressable hitSlop={10} onPress={onClose}>
          <Ionicons name="checkmark-circle" size={26} color="#7C3AED" />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.presetsList}>
        {FILTER_PRESETS.map((preset) => {
          const isSelected = currentFilter === preset.id;
          return (
            <Pressable
              key={preset.id}
              accessibilityRole="button"
              accessibilityLabel={`Filter ${preset.label}`}
              onPress={() => onSelectFilter(preset.id)}
              style={[
                styles.presetCard,
                isSelected && styles.presetCardSelected,
              ]}
            >
              <View style={[styles.previewThumb, { backgroundColor: preset.previewColor }]}>
                {isSelected ? (
                  <Ionicons name="checkmark" size={16} color="#FFFFFF" />
                ) : null}
              </View>
              <Text
                style={[
                  styles.presetLabel,
                  isSelected && styles.presetLabelSelected,
                ]}
              >
                {preset.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Filter Intensity Slider when a filter is applied */}
      {currentFilter !== "normal" ? (
        <View style={styles.intensityBox}>
          <TouchSlider
            label="Filter Intensity"
            value={intensityPct}
            min={10}
            max={100}
            step={1}
            unit="%"
            minLabel="10% (Subtle)"
            maxLabel="100% (Full)"
            accentColor="#F59E0B"
            onValueChange={(val) => onSetFilterIntensity?.(val / 100)}
          />
        </View>
      ) : null}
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
  presetsList: {
    flexDirection: "row",
    gap: 12,
    paddingBottom: 4,
  },
  presetCard: {
    alignItems: "center",
    gap: 6,
    padding: 6,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  presetCardSelected: {
    borderColor: "#7C3AED",
    backgroundColor: "#252238",
  },
  previewThumb: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  presetLabel: {
    fontSize: 12,
    color: "rgba(255,255,255,0.7)",
  },
  presetLabelSelected: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
  intensityBox: {
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.08)",
  },
});
