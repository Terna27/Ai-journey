import { StyleSheet, Text, View } from "react-native";

import { colors, radius, spacing } from "../../theme";

type EmptyStateProps = {
  title: string;
  message?: string;
  symbol?: string;
};

export function EmptyState({ title, message, symbol = "⌕" }: EmptyStateProps) {
  return (
    <View style={styles.container}>
      <Text accessibilityElementsHidden style={styles.symbol}>
        {symbol}
      </Text>

      <Text style={styles.title}>{title}</Text>

      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.xl,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },

  symbol: {
    color: colors.primaryOrange,
    fontSize: 30,
    fontWeight: "800",
  },

  title: {
    marginTop: spacing.md,
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "800",
    textAlign: "center",
  },

  message: {
    maxWidth: 280,
    marginTop: spacing.xs,
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 15,
    textAlign: "center",
  },
});
