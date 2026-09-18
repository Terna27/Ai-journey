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
  resetPassword,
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
    'ResetPassword'
  >

export function ResetPasswordScreen({
  navigation,
  route,
}: Props) {
  const { token } = route.params

  const [password, setPassword] =
    useState('')

  const [
    confirmPassword,
    setConfirmPassword,
  ] = useState('')

  const [
    passwordVisible,
    setPasswordVisible,
  ] = useState(false)

  const [submitting, setSubmitting] =
    useState(false)

  const [complete, setComplete] =
    useState(false)

  const [error, setError] =
    useState<string | null>(null)

  async function handleReset() {
    if (!token.trim()) {
      setError(
        'This password reset link is invalid.',
      )
      return
    }

    if (!password) {
      setError(
        'Enter your new password.',
      )
      return
    }

    if (password.length < 8) {
      setError(
        'Password must contain at least 8 characters.',
      )
      return
    }

    if (
      password !== confirmPassword
    ) {
      setError(
        'Passwords do not match.',
      )
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      await resetPassword({
        token,
        password,
      })

      setPassword('')
      setConfirmPassword('')
      setComplete(true)
    } catch (caught) {
      if (caught instanceof APIError) {
        if (
          caught.code ===
          'NETWORK_ERROR'
        ) {
          setError(
            'Unable to reach Salem-X. Check your connection and try again.',
          )
        } else if (
          caught.status === 400
        ) {
          setError(
            'This password reset link is invalid or has expired. Request a new one.',
          )
        } else {
          setError(caught.message)
        }
      } else {
        setError(
          'Unable to reset your password. Please try again.',
        )
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (complete) {
    return (
      <View style={styles.screen}>
        <View style={styles.content}>
          <PlatformBrand />

          <View
            style={styles.successIcon}
          >
            <Text
              style={
                styles.successIconText
              }
            >
              ✓
            </Text>
          </View>

          <Text style={styles.title}>
            Password updated
          </Text>

          <Text
            style={styles.description}
          >
            Your Salem-X password has
            been changed successfully.
            You can now sign in with
            your new password.
          </Text>

          <Pressable
            accessibilityRole="button"
            onPress={() =>
              navigation.reset({
                index: 0,
                routes: [
                  {
                    name: 'Login',
                  },
                ],
              })
            }
            style={
              styles.primaryButton
            }
          >
            <Text
              style={styles.primaryText}
            >
              Sign in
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
            Create new password
          </Text>

          <Text
            style={styles.description}
          >
            Choose a new password for
            your Salem-X account.
          </Text>
        </View>

        <View style={styles.form}>
          <View>
            <Text style={styles.label}>
              New password
            </Text>

            <View
              style={styles.passwordField}
            >
              <TextInput
                value={password}
                onChangeText={value => {
                  setPassword(value)

                  if (error) {
                    setError(null)
                  }
                }}
                placeholder="New password"
                placeholderTextColor={
                  colors.textMuted
                }
                secureTextEntry={
                  !passwordVisible
                }
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                editable={!submitting}
                style={
                  styles.passwordInput
                }
              />

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  passwordVisible
                    ? 'Hide password'
                    : 'Show password'
                }
                disabled={submitting}
                onPress={() =>
                  setPasswordVisible(
                    current => !current,
                  )
                }
                hitSlop={8}
                style={styles.showButton}
              >
                <Text
                  style={styles.showText}
                >
                  {passwordVisible
                    ? 'Hide'
                    : 'Show'}
                </Text>
              </Pressable>
            </View>
          </View>

          <View>
            <Text style={styles.label}>
              Confirm new password
            </Text>

            <TextInput
              value={confirmPassword}
              onChangeText={value => {
                setConfirmPassword(
                  value,
                )

                if (error) {
                  setError(null)
                }
              }}
              placeholder="Repeat new password"
              placeholderTextColor={
                colors.textMuted
              }
              secureTextEntry={
                !passwordVisible
              }
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              editable={!submitting}
              returnKeyType="done"
              onSubmitEditing={() => {
                void handleReset()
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
              void handleReset()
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
                Update password
              </Text>
            )}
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

  passwordField: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor:
      colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor:
      colors.surface,
  },

  passwordInput: {
    flex: 1,
    minHeight: 52,
    paddingHorizontal:
      spacing.lg,
    color: colors.textPrimary,
    fontSize: 16,
  },

  showButton: {
    alignSelf: 'stretch',
    justifyContent: 'center',
    paddingHorizontal:
      spacing.lg,
  },

  showText: {
    color:
      colors.primaryOrange,
    fontSize: 13,
    fontWeight: '800',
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

  successIcon: {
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

  successIconText: {
    color: colors.success,
    fontSize: 28,
    fontWeight: '900',
  },

  pressed: {
    opacity: 0.85,
  },

  disabled: {
    opacity: 0.65,
  },
})
