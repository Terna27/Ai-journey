import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import {
  colors,
  radius,
  spacing,
} from '../../theme'

type LoadingStateProps = {
  title?: string
  message?: string
  compact?: boolean
}

export function LoadingState({
  title = 'Loading',
  message,
  compact = false,
}: LoadingStateProps) {
  return (
    <View
      accessibilityRole="progressbar"
      style={[
        styles.container,
        compact && styles.compact,
      ]}
    >
      <ActivityIndicator
        size="small"
        color={colors.primaryOrange}
      />

      <View style={styles.copy}>
        <Text style={styles.title}>
          {title}
        </Text>

        {message ? (
          <Text style={styles.message}>
            {message}
          </Text>
        ) : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor:
      colors.surface,
  },

  compact: {
    flexDirection: 'row',
    paddingVertical: spacing.lg,
  },

  copy: {
    alignItems: 'center',
    marginTop: spacing.md,
  },

  title: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },

  message: {
    maxWidth: 280,
    marginTop: spacing.xs,
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 15,
    textAlign: 'center',
  },
})
