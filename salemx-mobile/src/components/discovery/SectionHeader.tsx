import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { colors, spacing } from "../../theme";

type SectionHeaderProps = {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onActionPress?: () => void;
  actionTone?: "turquoise" | "indigo";
  style?: StyleProp<ViewStyle>;
};

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onActionPress,
  actionTone = "turquoise",
  style,
}: SectionHeaderProps) {
  return (
    <View style={[styles.header, style]}>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>

        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>

      {actionLabel && onActionPress ? (
        <Pressable
          accessibilityRole="button"
          onPress={onActionPress}
          hitSlop={8}
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <Text
            style={[
              styles.action,
              actionTone === "indigo" && styles.actionIndigo,
            ]}
          >
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: spacing.md,
    marginTop: spacing.xxxl,
    marginBottom: spacing.md,
  },

  copy: {
    flex: 1,
  },

  title: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: -0.3,
  },

  subtitle: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 10,
  },

  action: {
    color: colors.accentTurquoise,
    fontSize: 12,
    fontWeight: "800",
  },

  actionIndigo: {
    color: colors.primaryOrange,
  },

  pressed: {
    opacity: 0.65,
  },
});
