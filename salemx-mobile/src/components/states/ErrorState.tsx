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

type ErrorStateProps = {
  title?: string
  message: string
  retryLabel?: string
  onRetry?: () => void
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  retryLabel = 'Try again',
  onRetry,
}: ErrorStateProps) {
  return (
    <View
      accessibilityRole="alert"
      style={styles.container}
    >
      <Text style={styles.mark}>
        !
      </Text>

      <Text style={styles.title}>
        {title}
      </Text>

      <Text style={styles.message}>
        {message}
      </Text>

      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            retryLabel
          }
          onPress={onRetry}
          style={({ pressed }) => [
            styles.button,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.buttonText}>
            {retryLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.xl,
    borderWidth: 1,
    borderColor:
      'rgba(240,68,56,0.28)',
    borderRadius: radius.lg,
    backgroundColor:
      colors.surface,
  },

  mark: {
    width: 32,
    height: 32,
    color: colors.error,
    fontSize: 20,
    fontWeight: '900',
    lineHeight: 30,
    textAlign: 'center',
  },

  title: {
    marginTop: spacing.sm,
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },

  message: {
    maxWidth: 290,
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 10,
    lineHeight: 16,
    textAlign: 'center',
  },

  button: {
    minHeight: 40,
    marginTop: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.sm,
    backgroundColor:
      colors.primaryOrange,
  },

  buttonText: {
    color: colors.textPrimary,
    fontSize: 10,
    fontWeight: '800',
  },

  pressed: {
    opacity: 0.72,
  },
})
