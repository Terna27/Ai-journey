import {
  useState,
} from 'react'
import type {
  NativeStackScreenProps,
} from '@react-navigation/native-stack'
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

import { APIError } from '../../api/errors'
import { PlatformBrand } from '../../components/layout/PlatformBrand'
import {
  EmailVerificationRequiredError,
  useAuth,
} from '../../context/AuthContext'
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
    'Login'
  >

export function LoginScreen({
  navigation,
}: Props) {
  const { signIn } = useAuth()

  const [email, setEmail] =
    useState('')

  const [password, setPassword] =
    useState('')

  const [
    passwordVisible,
    setPasswordVisible,
  ] = useState(false)

  const [submitting, setSubmitting] =
    useState(false)

  const [error, setError] =
    useState<string | null>(null)

  async function handleLogin() {
    const normalizedEmail =
      email.trim().toLowerCase()

    if (!normalizedEmail) {
      setError(
        'Enter your email address.',
      )
      return
    }

    if (!password) {
      setError(
        'Enter your password.',
      )
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      await signIn({
        email: normalizedEmail,
        password,
      })
    } catch (caught) {
      if (
        caught instanceof
          EmailVerificationRequiredError
      ) {
        navigation.navigate(
          'VerifyEmail',
          {
            email: caught.email,
          },
        )
        return
      }

      if (caught instanceof APIError) {
        if (
          caught.code ===
          'INVALID_CREDENTIALS'
        ) {
          setError(
            'The email or password is incorrect.',
          )
        } else if (
          caught.code ===
          'ACCOUNT_SUSPENDED'
        ) {
          setError(
            'This account is currently suspended.',
          )
        } else if (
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
          'Unable to sign in. Please try again.',
        )
      }
    } finally {
      setSubmitting(false)
    }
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
        <View style={styles.brand}>
          <PlatformBrand />
        </View>

        <View style={styles.heading}>
          <Text style={styles.title}>
            Welcome back
          </Text>

          <Text style={styles.subtitle}>
            Sign in to continue listening.
          </Text>
        </View>

        <View style={styles.form}>
          <View>
            <Text style={styles.label}>
              Email
            </Text>

            <TextInput
              value={email}
              onChangeText={setEmail}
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
              returnKeyType="next"
              style={styles.input}
            />
          </View>

          <View>
            <Text style={styles.label}>
              Password
            </Text>

            <View
              style={styles.passwordField}
            >
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Password"
                placeholderTextColor={
                  colors.textMuted
                }
                secureTextEntry={
                  !passwordVisible
                }
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="current-password"
                textContentType="password"
                editable={!submitting}
                returnKeyType="done"
                onSubmitEditing={() => {
                  void handleLogin()
                }}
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
                    value => !value,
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
              void handleLogin()
            }}
            style={({ pressed }) => [
              styles.loginButton,
              pressed &&
                !submitting &&
                styles.loginButtonPressed,
              submitting &&
                styles.loginButtonDisabled,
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
                  styles.loginButtonText
                }
              >
                Sign in
              </Text>
            )}
          </Pressable>

          <View
            style={styles.futureActions}
          >
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={() =>
                navigation.navigate(
                  'ForgotPassword',
                )
              }
              hitSlop={8}
            >
              <Text
                style={
                  styles.futureText
                }
              >
                Forgot password?
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={() =>
                navigation.navigate(
                  'Register',
                )
              }
              hitSlop={8}
            >
              <Text
                style={
                  styles.futureLink
                }
              >
                Create account
              </Text>
            </Pressable>
          </View>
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

  brand: {
    marginBottom:
      spacing.xxxl,
  },

  heading: {
    marginBottom:
      spacing.xxl,
  },

  title: {
    color: colors.textPrimary,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '800',
  },

  subtitle: {
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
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

  loginButton: {
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor:
      colors.primaryOrange,
  },

  loginButtonPressed: {
    opacity: 0.85,
  },

  loginButtonDisabled: {
    opacity: 0.65,
  },

  loginButtonText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: '800',
  },

  futureActions: {
    flexDirection: 'row',
    justifyContent:
      'space-between',
    alignItems: 'center',
  },

  futureText: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
  },

  futureLink: {
    color: colors.primaryOrange,
    fontSize: 13,
    fontWeight: '700',
  },
})
