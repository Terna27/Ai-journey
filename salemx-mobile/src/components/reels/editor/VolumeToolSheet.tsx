import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { TouchSlider } from "../../common/TouchSlider";

type Props = {
  originalAudioVolume: number;
  originalAudioMuted: boolean;
  onSetOriginalAudioVolume: (volume: number) => void;
  onSetOriginalAudioMuted: (muted: boolean) => void;
  musicVolume: number;
  onSetMusicVolume: (volume: number) => void;
  hasMusic: boolean;
  onClose: () => void;
};

export function VolumeToolSheet({
  originalAudioVolume,
  originalAudioMuted,
  onSetOriginalAudioVolume,
  onSetOriginalAudioMuted,
  musicVolume,
  onSetMusicVolume,
  hasMusic,
  onClose,
}: Props) {
  const originalVolPct = Math.round(originalAudioVolume * 100);
  const musicVolPct = Math.round(musicVolume * 100);

  return (
    <View style={styles.sheetContainer}>
      <View style={styles.sheetHeader}>
        <Text style={styles.sheetTitle}>Audio & Volume</Text>
        <Pressable hitSlop={10} onPress={onClose}>
          <Ionicons name="checkmark-circle" size={26} color="#7C3AED" />
        </Pressable>
      </View>

      {/* Original Video Audio Section */}
      <View style={styles.sectionBox}>
        <View style={styles.sectionTop}>
          <View style={styles.labelGroup}>
            <Ionicons name="videocam-outline" size={18} color="#FFFFFF" />
            <Text style={styles.sectionLabel}>Original Video Audio</Text>
          </View>
          <View style={styles.muteToggle}>
            <Text style={styles.muteText}>Mute</Text>
            <Switch
              value={originalAudioMuted}
              onValueChange={onSetOriginalAudioMuted}
              trackColor={{ false: "#3A374A", true: "#7C3AED" }}
              thumbColor="#FFFFFF"
            />
          </View>
        </View>

        {!originalAudioMuted ? (
          <View style={styles.sliderContainer}>
            <TouchSlider
              value={originalVolPct}
              min={0}
              max={100}
              step={1}
              unit="%"
              minLabel="0% (Muted)"
              maxLabel="100% (Full)"
              accentColor="#3B82F6"
              onValueChange={(val) => onSetOriginalAudioVolume(val / 100)}
            />
          </View>
        ) : null}
      </View>

      {/* Background Music Section */}
      {hasMusic ? (
        <View style={styles.sectionBox}>
          <View style={styles.sectionTop}>
            <View style={styles.labelGroup}>
              <Ionicons name="musical-notes-outline" size={18} color="#A78BFA" />
              <Text style={styles.sectionLabel}>Background Music</Text>
            </View>
          </View>

          <View style={styles.sliderContainer}>
            <TouchSlider
              value={musicVolPct}
              min={0}
              max={100}
              step={1}
              unit="%"
              minLabel="0% (Muted)"
              maxLabel="100% (Full)"
              accentColor="#8B5CF6"
              onValueChange={(val) => onSetMusicVolume(val / 100)}
            />
          </View>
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
  sectionBox: {
    backgroundColor: "#242133",
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
  },
  sectionTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  labelGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  sectionLabel: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "600",
  },
  muteToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  muteText: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 12,
  },
  sliderContainer: {
    marginTop: 8,
  },
});
