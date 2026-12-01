import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { EditorTextOverlay } from "../../../types/editor";
import { TouchSlider } from "../../common/TouchSlider";

type Props = {
  onAddText: (overlay: EditorTextOverlay) => void;
  onClose: () => void;
  currentPlayheadMS: number;
  totalDurationMS: number;
};

const COLOR_PALETTE = [
  "#FFFFFF",
  "#FBBF24",
  "#EF4444",
  "#10B981",
  "#3B82F6",
  "#A78BFA",
  "#EC4899",
  "#000000",
];

export function TextToolSheet({
  onAddText,
  onClose,
  currentPlayheadMS,
  totalDurationMS,
}: Props) {
  const [inputText, setInputText] = useState("");
  const [selectedColor, setSelectedColor] = useState("#FFFFFF");
  const [selectedFontSize, setSelectedFontSize] = useState(24);
  const [hasBackground, setHasBackground] = useState(false);

  const handleApply = () => {
    if (!inputText.trim()) {
      onClose();
      return;
    }

    const start = Math.max(0, currentPlayheadMS);
    const end = Math.min(totalDurationMS, start + 3000);

    const overlay: EditorTextOverlay = {
      id: `text-${Date.now()}`,
      text: inputText.trim(),
      fontFamily: "System",
      fontSize: selectedFontSize,
      color: selectedColor,
      backgroundColor: hasBackground ? "rgba(0,0,0,0.65)" : undefined,
      positionX: 0.25,
      positionY: 0.40,
      startMS: start,
      endMS: Math.max(start + 1000, end),
    };

    onAddText(overlay);
    onClose();
  };

  return (
    <View style={styles.sheetContainer}>
      <View style={styles.sheetHeader}>
        <View style={styles.titleGroup}>
          <Text style={styles.sheetTitle}>Add Text</Text>
          <Text style={styles.sheetSubtitle}>Type text, then drag directly on the video</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Done adding text"
          onPress={handleApply}
          style={styles.applyBtn}
        >
          <Text style={styles.applyText}>Done</Text>
        </Pressable>
      </View>

      <TextInput
        placeholder="Type something..."
        placeholderTextColor="rgba(255,255,255,0.4)"
        value={inputText}
        onChangeText={setInputText}
        style={[
          styles.textInput,
          {
            color: selectedColor,
            fontSize: selectedFontSize,
            backgroundColor: hasBackground ? "rgba(0,0,0,0.65)" : "transparent",
          },
        ]}
      />

      {/* Color Palette */}
      <View style={styles.colorRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {COLOR_PALETTE.map((color) => {
            const isSelected = selectedColor === color;
            return (
              <Pressable
                key={color}
                onPress={() => setSelectedColor(color)}
                style={[
                  styles.colorCircle,
                  { backgroundColor: color },
                  isSelected && styles.colorCircleSelected,
                ]}
              >
                {isSelected ? (
                  <Ionicons
                    name="checkmark"
                    size={14}
                    color={color === "#FFFFFF" || color === "#FBBF24" ? "#000000" : "#FFFFFF"}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Font Size Touch Slider & Badge Toggle */}
      <View style={styles.sizeSection}>
        <TouchSlider
          label="Font Size"
          value={selectedFontSize}
          min={14}
          max={48}
          step={1}
          unit="pt"
          minLabel="14pt (Small)"
          maxLabel="48pt (Large)"
          accentColor="#EC4899"
          onValueChange={setSelectedFontSize}
        />
        <View style={styles.badgeRow}>
          <Pressable
            onPress={() => setHasBackground((v) => !v)}
            style={[styles.bgToggleBtn, hasBackground && styles.bgToggleBtnActive]}
          >
            <Ionicons name="contrast-outline" size={16} color={hasBackground ? "#FFFFFF" : "rgba(255,255,255,0.7)"} />
            <Text style={[styles.bgToggleText, hasBackground && styles.bgToggleTextActive]}>
              Background Badge
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheetContainer: {
    backgroundColor: "#16151E",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    borderTopWidth: 1,
    borderColor: "#2B283A",
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  titleGroup: {
    flex: 1,
  },
  sheetTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  sheetSubtitle: {
    color: "rgba(255,255,255,0.45)",
    fontSize: 11,
    marginTop: 2,
  },
  applyBtn: {
    backgroundColor: "#7C3AED",
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 8,
  },
  applyText: {
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 14,
  },
  textInput: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  colorRow: {
    marginBottom: 10,
  },
  colorCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    marginRight: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "transparent",
  },
  colorCircleSelected: {
    borderColor: "#FFFFFF",
  },
  sizeSection: {
    marginTop: 4,
  },
  badgeRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: 6,
  },
  bgToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#2B283A",
  },
  bgToggleBtnActive: {
    backgroundColor: "#7C3AED",
  },
  bgToggleText: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 12,
  },
  bgToggleTextActive: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
});
