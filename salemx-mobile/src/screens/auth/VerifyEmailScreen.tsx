import {
  useState,
} from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack'

import {
  resendVerification,
} from '../../api/auth'
import { APIError } from '../../api/errors'
import { PlatformBrand } from '../../components/layout/PlatformBrand'
import type {
  AuthStackParamList,
} from '../../navigation/types'
import {
  colors,
  radius,
  spacing,
} from '../../theme'

type Props =
  NativeStackScreenProps<
    AuthStackParamList,
    'VerifyEmail'
  >

export function VerifyEmailScreen({
  navigation,
  route,
}: Props) {
  const { email } = route.params

  const [resending, setResending] =
    useState(false)

  const [message, setMessage] =
    useState<string | null>(null)

  const [error, setError] =
    useState<string | null>(null)

  async function handleResend() {
    if (resending) {
      return
    }

    setResending(true)
    setMessage(null)
    setError(null)

    try {
      await resendVerification({
        email,
      })

      setMessage(
        'If this account still needs verification, a new verification email has been sent.',
      )
    } catch (caught) {
      if (
        caught instanceof APIError
      ) {
        if (
          caught.code ===
          'NETWORK_ERROR'
        ) {
          setError(
            'Unable to reach Salem-X. Check your connection and try again.',
          )
        } else if (
          caught.code ===
          'VERIFICATION_EMAIL_FAILED'
        ) {
          setError(
            'The verification email could not be sent right now. Please try again.',
          )
        } else {
          setError(caught.message)
        }
      } else {
        setError(
          'Unable to resend the verification email.',
        )
      }
    } finally {
      setResending(false)
    }
  }

  return (
    <View style={styles.screen}>
      <View style={styles.content}>
        <PlatformBrand />

        <View style={styles.icon}>
          <Text style={styles.iconText}>
            @
          </Text>
        </View>

        <Text style={styles.title}>
          Verify your email
        </Text>

        <Text style={styles.description}>
          We sent a verification link
          to
        </Text>

        <Text style={styles.email}>
          {email}
        </Text>

        <Text style={styles.instructions}>
          Open the email and follow the
          verification link. After your
          email has been verified, return
          here and sign in.
        </Text>

        {message ? (
          <View
            style={styles.successBox}
          >
            <Text
              style={styles.successText}
            >
              {message}
            </Text>
          </View>
        ) : null}

        {error ? (
          <View
            style={styles.errorBox}
          >
            <Text
              style={styles.errorText}
            >
              {error}
            </Text>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          disabled={resending}
          onPress={() => {
            void handleResend()
          }}
          style={({ pressed }) => [
            styles.primaryButton,
            pressed &&
              !resending &&
              styles.pressed,
            resending &&
              styles.disabled,
          ]}
        >
          {resending ? (
            <ActivityIndicator
              color={
                colors.textPrimary
              }
            />
          ) : (
            <Text
              style={styles.primaryText}
            >
              Resend verification email
            </Text>
          )}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={resending}
          onPress={() =>
            navigation.navigate(
              'Login',
            )
          }
          style={styles.secondaryButton}
        >
          <Text
            style={styles.secondaryText}
          >
            I have verified my email
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={resending}
          onPress={() =>
            navigation.navigate(
              'Login',
            )
          }
          style={styles.backButton}
        >
          <Text style={styles.backText}>
            Back to sign in
          </Text>
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor:
      colors.background,
  },

  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal:
      spacing.xxl,
    paddingVertical:
      spacing.xxxl,
  },

  icon: {
    width: 64,
    height: 64,
    marginTop: spacing.xxxl,
    marginBottom: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor:
      'rgba(255,94,58,0.12)',
    borderWidth: 1,
    borderColor:
      'rgba(255,94,58,0.25)',
  },

  iconText: {
    color:
      colors.primaryOrange,
    fontSize: 28,
    fontWeight: '900',
  },

  title: {
    color: colors.textPrimary,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
  },

  description: {
    marginTop: spacing.md,
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },

  email: {
    marginTop: spacing.xs,
    color:
      colors.primaryOrange,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '800',
  },

  instructions: {
    marginTop: spacing.lg,
    color: colors.textSecondary,
    fontSize: 14,
    lineHeight: 22,
  },

  successBox: {
    marginTop: spacing.xl,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor:
      'rgba(50,213,131,0.10)',
    borderWidth: 1,
    borderColor:
      'rgba(50,213,131,0.25)',
  },

  successText: {
    color: colors.success,
    fontSize: 13,
    lineHeight: 19,
  },

  errorBox: {
    marginTop: spacing.xl,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor:
      'rgba(240,68,56,0.10)',
    borderWidth: 1,
    borderColor:
      'rgba(240,68,56,0.25)',
  },

  errorText: {
    color: colors.error,
    fontSize: 13,
    lineHeight: 19,
  },

  primaryButton: {
    minHeight: 54,
    marginTop: spacing.xxl,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal:
      spacing.lg,
    borderRadius: radius.md,
    backgroundColor:
      colors.primaryOrange,
  },

  primaryText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },

  secondaryButton: {
    minHeight: 52,
    marginTop: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor:
      colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor:
      colors.surface,
  },

  secondaryText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },

  backButton: {
    alignItems: 'center',
    marginTop: spacing.xl,
    padding: spacing.sm,
  },

  backText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },

  pressed: {
    opacity: 0.85,
  },

  disabled: {
    opacity: 0.65,
  },
})
