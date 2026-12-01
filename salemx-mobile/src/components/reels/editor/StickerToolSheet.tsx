import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { EditorSticker } from "../../../types/editor";
import { TouchSlider } from "../../common/TouchSlider";

type Props = {
  onAddSticker: (sticker: EditorSticker) => void;
  onClose: () => void;
  currentPlayheadMS: number;
  totalDurationMS: number;
};

const STICKER_ITEMS = [
  "🔥", "❤️", "🎵", "👏", "💯", "🚀", "✨", "😂",
  "👑", "🎧", "⚡", "🌟", "🎉", "🎤", "🙌", "💥",
  "⭐", "🎶", "🏆", "💃", "🕺", "🤩", "🥳", "💫",
];

export function StickerToolSheet({
  onAddSticker,
  onClose,
  currentPlayheadMS,
  totalDurationMS,
}: Props) {
  const [selectedScale, setSelectedScale] = useState(1.0);

  const handleSelectEmoji = (emoji: string) => {
    const start = Math.max(0, currentPlayheadMS);
    const end = Math.min(totalDurationMS, start + 3500);

    const sticker: EditorSticker = {
      id: `sticker-${Date.now()}`,
      emoji,
      positionX: 0.45,
      positionY: 0.45,
      scale: selectedScale,
      startMS: start,
      endMS: Math.max(start + 1000, end),
    };

    onAddSticker(sticker);
    onClose();
  };

  return (
    <View style={styles.sheetContainer}>
      <View style={styles.sheetHeader}>
        <View style={styles.titleRow}>
          <Text style={styles.sheetTitle}>Choose a Sticker</Text>
          <Text style={styles.sheetSubtitle}>Tap an emoji, adjust size with slider or pinch on video</Text>
        </View>
        <Pressable hitSlop={10} onPress={onClose}>
          <Ionicons name="close-circle" size={24} color="rgba(255,255,255,0.4)" />
        </Pressable>
      </View>

      <View style={styles.gridContainer}>
        {STICKER_ITEMS.map((item) => (
          <Pressable
            key={item}
            accessibilityRole="button"
            accessibilityLabel={`Add sticker ${item}`}
            onPress={() => handleSelectEmoji(item)}
            style={({ pressed }) => [styles.stickerCell, pressed && styles.pressed]}
          >
            <Text style={styles.stickerEmojiText}>{item}</Text>
          </Pressable>
        ))}
      </View>

      {/* Scale Slider */}
      <View style={styles.sliderBox}>
        <TouchSlider
          label="Initial Sticker Size"
          value={selectedScale}
          min={0.5}
          max={2.5}
          step={0.1}
          unit="x"
          valueFormatter={(v) => `${v.toFixed(1)}x`}
          minLabel="0.5x (Small)"
          maxLabel="2.5x (Large)"
          accentColor="#F59E0B"
          onValueChange={setSelectedScale}
        />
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
    marginBottom: 10,
  },
  titleRow: {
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
  gridContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  stickerCell: {
    width: "12%",
    aspectRatio: 1,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 4,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  pressed: {
    opacity: 0.6,
    transform: [{ scale: 0.95 }],
  },
  stickerEmojiText: {
    fontSize: 22,
  },
  sliderBox: {
    marginTop: 4,
  },
});
