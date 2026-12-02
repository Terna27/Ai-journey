import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { register } from "../../api/auth";
import { APIError } from "../../api/errors";
import { PlatformBrand } from "../../components/layout/PlatformBrand";
import { useScreenTopSpacing } from "../../components/layout/Screen";
import { colors, radius, spacing } from "../../theme";
import type { AuthStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AuthStackParamList, "Register">;

export function RegisterScreen({ navigation, route }: Props) {
  const topPadding = useScreenTopSpacing();
  const insets = useSafeAreaInsets();
  const infoMessage = route.params?.message;
  const [name, setName] = useState("");

  const [email, setEmail] = useState("");

  const [password, setPassword] = useState("");

  const [confirmPassword, setConfirmPassword] = useState("");

  const [passwordVisible, setPasswordVisible] = useState(false);

  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);

  async function handleRegister() {
    const normalizedName = name.trim();

    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedName) {
      setError("Enter your name.");
      return;
    }

    if (!normalizedEmail) {
      setError("Enter your email address.");
      return;
    }

    if (!password) {
      setError("Create a password.");
      return;
    }

    if (password.length < 8) {
      setError("Password must contain at least 8 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await register({
        name: normalizedName,
        email: normalizedEmail,
        password,
      });

      navigation.replace("VerifyEmail", {
        email: normalizedEmail,
      });
    } catch (caught) {
      if (caught instanceof APIError) {
        if (
          caught.code === "EMAIL_ALREADY_EXISTS" ||
          caught.code === "EMAIL_ALREADY_REGISTERED"
        ) {
          setError("An account already exists with this email address.");
        } else if (caught.code === "NETWORK_ERROR") {
          setError(
            "Unable to reach Salem-X. Check your connection and try again.",
          );
        } else {
          setError(caught.message);
        }
      } else {
        setError("Unable to create your account. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: Math.max(spacing.xxxl, topPadding),
            paddingBottom: Math.max(spacing.xxxl, insets.bottom + spacing.lg),
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
      >
        <PlatformBrand />

        <View style={styles.heading}>
          <Text style={styles.title}>Create your account</Text>

          <Text style={styles.subtitle}>
            Join Salem-X and start building your music library.
          </Text>
        </View>

        {infoMessage ? (
          <View style={styles.infoBanner}>
            <Text style={styles.infoText}>{infoMessage}</Text>
          </View>
        ) : null}

        <View style={styles.form}>
          <Field
            label="Name"
            value={name}
            onChangeText={setName}
            placeholder="Your name"
            autoComplete="name"
          />

          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
          />

          <View>
            <Text style={styles.label}>Password</Text>

            <View style={styles.passwordField}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Create password"
                placeholderTextColor={colors.textMuted}
                secureTextEntry={!passwordVisible}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="new-password"
                editable={!submitting}
                style={styles.passwordInput}
              />

              <Pressable
                onPress={() => setPasswordVisible((current) => !current)}
                disabled={submitting}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={
                  passwordVisible ? "Hide password" : "Show password"
                }
                style={styles.showButton}
              >
                <Text style={styles.showText}>
                  {passwordVisible ? "Hide" : "Show"}
                </Text>
              </Pressable>
            </View>
          </View>

          <Field
            label="Confirm password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            placeholder="Repeat password"
            secureTextEntry={!passwordVisible}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="new-password"
          />

          {error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Pressable
            onPress={() => {
              void handleRegister();
            }}
            disabled={submitting}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && !submitting && styles.pressed,
              submitting && styles.disabled,
            ]}
          >
            {submitting ? (
              <ActivityIndicator color={colors.textPrimary} />
            ) : (
              <Text style={styles.primaryText}>Create account</Text>
            )}
          </Pressable>

          <Pressable
            onPress={() => navigation.goBack()}
            disabled={submitting}
            accessibilityRole="button"
            style={styles.signInButton}
          >
            <Text style={styles.signInText}>
              Already have an account?{" "}
              <Text style={styles.signInAccent}>Sign in</Text>
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type FieldProps = React.ComponentProps<typeof TextInput> & {
  label: string;
};

function Field({ label, style, ...props }: FieldProps) {
  return (
    <View>
      <Text style={styles.label}>{label}</Text>

      <TextInput
        {...props}
        placeholderTextColor={colors.textMuted}
        style={[styles.input, style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },

  content: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.xxxl,
  },

  heading: {
    marginTop: spacing.xxxl,
    marginBottom: spacing.xxl,
  },

  title: {
    color: colors.textPrimary,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "800",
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
    fontWeight: "700",
  },

  input: {
    minHeight: 54,
    paddingHorizontal: spacing.lg,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
    fontSize: 16,
  },

  passwordField: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },

  passwordInput: {
    flex: 1,
    minHeight: 52,
    paddingHorizontal: spacing.lg,
    color: colors.textPrimary,
    fontSize: 16,
  },

  showButton: {
    alignSelf: "stretch",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },

  showText: {
    color: colors.primaryOrange,
    fontSize: 13,
    fontWeight: "800",
  },

  infoBanner: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: "rgba(255, 122, 0, 0.12)",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    marginBottom: spacing.sm,
  },

  infoText: {
    color: colors.primaryOrange,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    fontWeight: "600",
  },

  errorBox: {
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: "rgba(240,68,56,0.10)",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  errorText: {
    color: colors.error,
    fontSize: 13,
    lineHeight: 19,
  },

  primaryButton: {
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: colors.primaryOrange,
  },

  primaryText: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: "800",
  },

  pressed: {
    opacity: 0.85,
  },

  disabled: {
    opacity: 0.65,
  },

  signInButton: {
    alignItems: "center",
    paddingVertical: spacing.sm,
  },

  signInText: {
    color: colors.textSecondary,
    fontSize: 14,
  },

  signInAccent: {
    color: colors.primaryOrange,
    fontWeight: "800",
  },
});
