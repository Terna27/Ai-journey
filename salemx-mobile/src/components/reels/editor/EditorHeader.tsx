import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

type Props = {
  onClose: () => void;
  onExport: () => void;
  exporting?: boolean;
};

export function EditorHeader({ onClose, onExport, exporting = false }: Props) {
  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close editor"
        hitSlop={12}
        onPress={onClose}
        style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
      >
        <Ionicons name="close" size={26} color="#FFFFFF" />
      </Pressable>

      <Text style={styles.title}>Edit Video</Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Export video"
        disabled={exporting}
        onPress={onExport}
        style={({ pressed }) => [
          styles.exportButton,
          exporting && styles.exportDisabled,
          pressed && styles.pressed,
        ]}
      >
        {exporting ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <Text style={styles.exportText}>Export</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    backgroundColor: "#131218",
    borderBottomWidth: 1,
    borderBottomColor: "#22202E",
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#22202E",
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    color: "#FFFFFF",
    letterSpacing: 0.2,
  },
  exportButton: {
    backgroundColor: "#7C3AED", // Vibrant purple matching reference
    paddingHorizontal: 20,
    paddingVertical: 8,
    borderRadius: 20,
    minWidth: 80,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#7C3AED",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },
  exportDisabled: {
    opacity: 0.6,
  },
  exportText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.75,
    transform: [{ scale: 0.97 }],
  },
});
