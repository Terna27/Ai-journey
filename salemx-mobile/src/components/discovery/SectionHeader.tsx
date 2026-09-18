import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import {
  colors,
  spacing,
} from '../../theme'

type SectionHeaderProps = {
  title: string
  subtitle?: string
  actionLabel?: string
  onActionPress?: () => void
}

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onActionPress,
}: SectionHeaderProps) {
  return (
    <View style={styles.header}>
      <View style={styles.copy}>
        <Text style={styles.title}>
          {title}
        </Text>

        {subtitle ? (
          <Text style={styles.subtitle}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      {actionLabel && onActionPress ? (
        <Pressable
          accessibilityRole="button"
          onPress={onActionPress}
          hitSlop={8}
          style={({ pressed }) => [
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.action}>
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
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
    fontWeight: '800',
    letterSpacing: -0.3,
  },

  subtitle: {
    marginTop: 3,
    color: colors.textMuted,
    fontSize: 10,
  },

  action: {
    color: colors.primaryOrange,
    fontSize: 11,
    fontWeight: '700',
  },

  pressed: {
    opacity: 0.65,
  },
})
