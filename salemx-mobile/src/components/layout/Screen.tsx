import type { PropsWithChildren } from "react";

import { ScrollView, StyleSheet, View } from "react-native";

import { colors, spacing } from "../../theme";

type ScreenProps = PropsWithChildren<{
  scroll?: boolean;
  backgroundColor?: string;
}>;

export function Screen({
  children,
  scroll = true,
  backgroundColor,
}: ScreenProps) {
  const containerStyle = [
    styles.screen,
    backgroundColor ? { backgroundColor } : null,
  ];

  if (!scroll) {
    return <View style={containerStyle}>{children}</View>;
  }

  return (
    <ScrollView
      style={containerStyle}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },

  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,

    // Future mini-player will occupy
    // the area immediately above tabs.
    paddingBottom: 120,
  },
});
