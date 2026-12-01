import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { EditorToolType } from "../../../types/editor";

type Props = {
  activeTool: EditorToolType;
  onSelectTool: (tool: EditorToolType) => void;
};

const TOOLS: Array<{
  id: EditorToolType;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { id: "trim", label: "Trim", icon: "cut-outline" },
  { id: "split", label: "Split", icon: "git-commit-outline" },
  { id: "beatsync", label: "Beat Sync", icon: "pulse-outline" },
  { id: "speed", label: "Speed", icon: "speedometer-outline" },
  { id: "volume", label: "Volume", icon: "volume-high-outline" },
  { id: "text", label: "Text", icon: "text-outline" },
  { id: "stickers", label: "Stickers", icon: "happy-outline" },
  { id: "filters", label: "Filters", icon: "color-wand-outline" },
];

export function EditorToolbar({ activeTool, onSelectTool }: Props) {
  return (
    <View style={styles.container}>
      {TOOLS.map((tool) => {
        const isActive = activeTool === tool.id;
        return (
          <Pressable
            key={tool.id}
            accessibilityRole="button"
            accessibilityLabel={`${tool.label} tool`}
            onPress={() => onSelectTool(isActive ? "none" : tool.id)}
            style={({ pressed }) => [
              styles.toolButton,
              isActive && styles.activeButton,
              pressed && styles.pressed,
            ]}
          >
            <View
              style={[
                styles.iconContainer,
                isActive && styles.activeIconContainer,
              ]}
            >
              <Ionicons
                name={tool.icon}
                size={22}
                color={isActive ? "#A78BFA" : "#FFFFFF"}
              />
            </View>
            <Text
              style={[
                styles.label,
                isActive && styles.activeLabel,
              ]}
            >
              {tool.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 64,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    backgroundColor: "#111017",
    paddingHorizontal: 8,
    borderTopWidth: 1,
    borderTopColor: "#22202E",
  },
  toolButton: {
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
    paddingVertical: 6,
  },
  iconContainer: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 17,
  },
  activeIconContainer: {
    backgroundColor: "rgba(124, 58, 237, 0.25)",
  },
  label: {
    fontSize: 10,
    fontWeight: "500",
    color: "rgba(255,255,255,0.7)",
    marginTop: 2,
  },
  activeLabel: {
    color: "#A78BFA",
    fontWeight: "700",
  },
  activeButton: {
    transform: [{ scale: 1.05 }],
  },
  pressed: {
    opacity: 0.6,
  },
});
