import { useContext, type PropsWithChildren, type ReactElement } from "react";
import { HeaderShownContext } from "@react-navigation/elements";

import {
  ScrollView,
  StyleSheet,
  View,
  type RefreshControlProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, spacing } from "../../theme";
import { resolveScreenTopPadding } from "./screenSpacing";

type ScreenProps = PropsWithChildren<{
  scroll?: boolean;
  backgroundColor?: string;
  refreshControl?: ReactElement<RefreshControlProps>;
}>;

export function useScreenTopSpacing(includeSafeArea = true): number {
  const insets = useSafeAreaInsets();
  const headerShown = Boolean(useContext(HeaderShownContext));

  return resolveScreenTopPadding({
    insetTop: insets.top,
    headerShown,
    includeSafeArea,
  });
}

export function Screen({
  children,
  scroll = true,
  backgroundColor,
  refreshControl,
}: ScreenProps) {
  const topPadding = useScreenTopSpacing();
  const containerStyle = [
    styles.screen,
    backgroundColor ? { backgroundColor } : null,
  ];

  if (!scroll) {
    return (
      <View style={[containerStyle, { paddingTop: topPadding }]}>
        {children}
      </View>
    );
  }

  return (
    <ScrollView
      style={containerStyle}
      contentContainerStyle={[styles.content, { paddingTop: topPadding }]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      alwaysBounceVertical={Boolean(refreshControl)}
      overScrollMode={refreshControl ? "always" : "auto"}
      refreshControl={refreshControl}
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
