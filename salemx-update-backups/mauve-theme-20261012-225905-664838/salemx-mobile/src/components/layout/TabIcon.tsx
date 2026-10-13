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
    width: 30,
    height: 26,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
  },

  focusedContainer: {
    backgroundColor: "rgba(129,140,248,0.11)",
  },

  icon: {
    color: colors.textMuted,
    fontSize: 21,
    fontWeight: "600",
    lineHeight: 23,
  },

  focusedIcon: {
    color: colors.primaryOrange,
  },
});
