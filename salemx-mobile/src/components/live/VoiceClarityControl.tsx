import { StyleSheet, Switch, Text, View } from "react-native";

import {
  resolveVoiceClarityBadge,
  type VoiceClarityState,
} from "../../live/voiceClarityCore";
import { colors, radius, spacing } from "../../theme";

type Props = {
  state: VoiceClarityState;
  connected: boolean;
  disabled?: boolean;
  onToggle: (enabled: boolean) => void;
};

export function VoiceClarityControl({
  state,
  connected,
  disabled = false,
  onToggle,
}: Props) {
  const badge = resolveVoiceClarityBadge(state, connected);

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.copy}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>Voice Clarity</Text>
            <View
              style={[
                styles.badge,
                badge.tone === "active" && styles.badgeActive,
                badge.tone === "pending" && styles.badgePending,
                badge.tone === "warning" && styles.badgeWarning,
              ]}
            >
              <Text
                style={[
                  styles.badgeText,
                  badge.tone === "active" && styles.badgeTextActive,
                  badge.tone === "pending" && styles.badgeTextPending,
                  badge.tone === "warning" && styles.badgeTextWarning,
                ]}
              >
                {badge.label}
              </Text>
            </View>
          </View>
          <Text style={styles.subtitle}>{badge.helper}</Text>
        </View>

        <Switch
          accessibilityLabel="Voice Clarity"
          accessibilityRole="switch"
          disabled={!state.supported || disabled}
          onValueChange={onToggle}
          thumbColor={
            state.requested ? colors.textPrimary : colors.textSecondary
          }
          trackColor={{
            false: "rgba(255,255,255,0.16)",
            true: colors.success,
          }}
          value={state.supported && state.requested}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    width: "100%",
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.24,
    shadowRadius: 6,
    elevation: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  title: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "800",
  },
  subtitle: {
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 16,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  badgeActive: {
    backgroundColor: "rgba(34,197,94,0.18)",
  },
  badgePending: {
    backgroundColor: "rgba(129,140,248,0.18)",
  },
  badgeWarning: {
    backgroundColor: "rgba(245,158,11,0.18)",
  },
  badgeText: {
    color: colors.textSecondary,
    fontSize: 10,
    fontWeight: "800",
  },
  badgeTextActive: {
    color: colors.success,
  },
  badgeTextPending: {
    color: colors.primaryOrange,
  },
  badgeTextWarning: {
    color: colors.amber,
  },
});
