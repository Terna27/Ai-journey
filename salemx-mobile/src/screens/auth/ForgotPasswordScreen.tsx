import {
  useState,
} from 'react'
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack'

import {
  forgotPassword,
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
    'ForgotPassword'
  >

export function ForgotPasswordScreen({
  navigation,
}: Props) {
  const [email, setEmail] =
    useState('')

  const [submitting, setSubmitting] =
    useState(false)

  const [sent, setSent] =
    useState(false)

  const [error, setError] =
    useState<string | null>(null)

  async function handleSubmit() {
    const normalizedEmail =
      email.trim().toLowerCase()

    if (!normalizedEmail) {
      setError(
        'Enter your email address.',
      )
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      await forgotPassword({
        email: normalizedEmail,
      })

      // The backend intentionally returns a
      // generic response so account existence
      // is not disclosed.
      setSent(true)
    } catch (caught) {
      if (caught instanceof APIError) {
        if (
          caught.code ===
          'NETWORK_ERROR'
        ) {
          setError(
            'Unable to reach Salem-X. Check your connection and try again.',
          )
        } else {
          setError(caught.message)
        }
      } else {
        setError(
          'Unable to request a password reset. Please try again.',
        )
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (sent) {
    return (
      <View style={styles.screen}>
        <View style={styles.content}>
          <PlatformBrand />

          <View style={styles.statusIcon}>
            <Text
              style={styles.statusIconText}
            >
              ✓
            </Text>
          </View>

          <Text style={styles.title}>
            Check your email
          </Text>

          <Text
            style={styles.description}
          >
            If an account exists for
            that email address, Salem-X
            has sent password reset
            instructions.
          </Text>

          <Text style={styles.hint}>
            Open the email and follow
            the reset link. For
            security, we do not reveal
            whether an email address is
            registered.
          </Text>

          <Pressable
            accessibilityRole="button"
            onPress={() =>
              navigation.navigate(
                'Login',
              )
            }
            style={
              styles.primaryButton
            }
          >
            <Text
              style={styles.primaryText}
            >
              Back to sign in
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setSent(false)
              setError(null)
            }}
            style={
              styles.secondaryButton
            }
          >
            <Text
              style={
                styles.secondaryText
              }
            >
              Try another email
            </Text>
          </Pressable>
        </View>
      </View>
    )
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={
        Platform.OS === 'ios'
          ? 'padding'
          : undefined
      }
    >
      <View style={styles.content}>
        <PlatformBrand />

        <View style={styles.heading}>
          <Text style={styles.title}>
            Reset your password
          </Text>

          <Text
            style={styles.description}
          >
            Enter the email address
            associated with your
            Salem-X account. We'll send
            you instructions to reset
            your password.
          </Text>
        </View>

        <View style={styles.form}>
          <View>
            <Text style={styles.label}>
              Email
            </Text>

            <TextInput
              value={email}
              onChangeText={value => {
                setEmail(value)

                if (error) {
                  setError(null)
                }
              }}
              placeholder="you@example.com"
              placeholderTextColor={
                colors.textMuted
              }
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              editable={!submitting}
              returnKeyType="send"
              onSubmitEditing={() => {
                void handleSubmit()
              }}
              style={styles.input}
            />
          </View>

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
            disabled={submitting}
            onPress={() => {
              void handleSubmit()
            }}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed &&
                !submitting &&
                styles.pressed,
              submitting &&
                styles.disabled,
            ]}
          >
            {submitting ? (
              <ActivityIndicator
                color={
                  colors.textPrimary
                }
              />
            ) : (
              <Text
                style={
                  styles.primaryText
                }
              >
                Send reset email
              </Text>
            )}
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={submitting}
            onPress={() =>
              navigation.goBack()
            }
            style={
              styles.secondaryButton
            }
          >
            <Text
              style={
                styles.secondaryText
              }
            >
              Back to sign in
            </Text>
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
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

  heading: {
    marginTop: spacing.xxxl,
    marginBottom:
      spacing.xxl,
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
    lineHeight: 23,
  },

  hint: {
    marginTop: spacing.lg,
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 20,
  },

  form: {
    gap: spacing.xl,
  },

  label: {
    marginBottom: spacing.sm,
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '700',
  },

  input: {
    minHeight: 54,
    paddingHorizontal:
      spacing.lg,
    borderWidth: 1,
    borderColor:
      colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor:
      colors.surface,
    color: colors.textPrimary,
    fontSize: 16,
  },

  statusIcon: {
    width: 64,
    height: 64,
    marginTop: spacing.xxxl,
    marginBottom: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor:
      'rgba(50,213,131,0.10)',
    borderWidth: 1,
    borderColor:
      'rgba(50,213,131,0.25)',
  },

  statusIconText: {
    color: colors.success,
    fontSize: 28,
    fontWeight: '900',
  },

  errorBox: {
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
    marginTop: spacing.sm,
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
    fontSize: 15,
    fontWeight: '800',
  },

  secondaryButton: {
    minHeight: 48,
    marginTop: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },

  secondaryText: {
    color: colors.textSecondary,
    fontSize: 14,
    fontWeight: '700',
  },

  pressed: {
    opacity: 0.85,
  },

  disabled: {
    opacity: 0.65,
  },
})
