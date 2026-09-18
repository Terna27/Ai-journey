import {
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import {
  colors,
  radius,
  spacing,
} from '../../theme'

type StaleDataNoticeProps = {
  message?: string
  onRetry: () => void
}

export function StaleDataNotice({
  message =
    'Refresh failed. Showing the last loaded content.',
  onRetry,
}: StaleDataNoticeProps) {
  return (
    <View
      accessibilityRole="alert"
      style={styles.container}
    >
      <Text style={styles.message}>
        {message}
      </Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Retry refresh"
        onPress={onRetry}
        hitSlop={8}
      >
        {({ pressed }) => (
          <Text
            style={[
              styles.retry,
              pressed && styles.pressed,
            ]}
          >
            Retry
          </Text>
        )}
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor:
      colors.surfaceSoft,
  },

  message: {
    flex: 1,
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 14,
  },

  retry: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: '800',
  },

  pressed: {
    opacity: 0.72,
  },
})
