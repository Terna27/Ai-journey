import { StyleSheet, Text, View } from "react-native";

import { colors } from "../../theme";

export type TabIconName = "home" | "search" | "live" | "library" | "menu";

type Props = {
  name: TabIconName;
  focused: boolean;
};

const symbols: Record<TabIconName, string> = {
  home: "⌂",
  search: "⌕",
  live: "●",
  library: "▥",
  menu: "•••",
};

export function TabIcon({ name, focused }: Props) {
  return (
    <View style={[styles.container, focused && styles.focusedContainer]}>
      <Text style={[styles.icon, focused && styles.focusedIcon]}>
        {symbols[name]}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 38,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 14,
  },

  focusedContainer: {
    backgroundColor: colors.accentCyanMuted,
  },

  icon: {
    color: colors.textMuted,
    fontSize: 20,
    fontWeight: "600",
    lineHeight: 22,
  },

  focusedIcon: {
    color: colors.accentTurquoise,
    fontWeight: "800",
  },
});
