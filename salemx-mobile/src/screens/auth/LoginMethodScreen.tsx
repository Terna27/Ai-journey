import { useState } from "react";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useScreenTopSpacing } from "../../components/layout/Screen";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { APIError } from "../../api/errors";
import {
  getGoogleIDToken,
  getGoogleSignInErrorMessage,
  isGoogleSignInCancelled,
} from "../../auth/googleSignIn";
import { useAuth } from "../../context/AuthContext";
import { colors, radius, spacing } from "../../theme";
import type { AuthStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AuthStackParamList, "LoginMethod">;

export function LoginMethodScreen({ navigation }: Props) {
  const topPadding = useScreenTopSpacing();
  const insets = useSafeAreaInsets();
  const { signInWithGoogle } = useAuth();

  const [googleLoading, setGoogleLoading] = useState(false);

  const [error, setError] = useState("");

  async function handleGoogle() {
    if (googleLoading) {
      return;
    }

    setGoogleLoading(true);
    setError("");

    try {
      const idToken = await getGoogleIDToken();

      await signInWithGoogle(idToken, false);
    } catch (caught) {
      if (isGoogleSignInCancelled(caught)) {
        return;
      }

      if (
        caught instanceof APIError &&
        (caught.code === "ACCOUNT_NOT_FOUND" ||
          caught.code === "GOOGLE_ACCOUNT_NOT_FOUND" ||
          caught.code === "GOOGLE_ACCOUNT_LINK_REQUIRED" ||
          caught.status === 404)
      ) {
        navigation.navigate("Register", {
          message:
            "No Salem-X account found for this Google email. Please create an account to continue.",
        });
        return;
      }

      setError(getGoogleSignInErrorMessage(caught));
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <View style={[styles.screen, { paddingTop: topPadding, paddingBottom: insets.bottom + spacing.md }]}>
      <View style={styles.content}>
        <Text style={styles.eyebrow}>SALEM-X</Text>

        <Text style={styles.title}>Log in with</Text>

        <Text style={styles.subtitle}>Choose how you want to continue.</Text>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
          disabled={googleLoading}
          onPress={() => {
            void handleGoogle();
          }}
          style={({ pressed }) => [
            styles.googleButton,
            pressed && !googleLoading && styles.pressed,
            googleLoading && styles.disabled,
          ]}
        >
          {googleLoading ? (
            <ActivityIndicator color={colors.textPrimary} />
          ) : (
            <>
              <View style={styles.googleMark}>
                <Text style={styles.googleMarkText}>G</Text>
              </View>

              <Text style={styles.googleText}>Continue with Google</Text>
            </>
          )}
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Continue with email"
          onPress={() => {
            navigation.navigate("Login");
          }}
          style={({ pressed }) => [
            styles.emailButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.emailText}>Continue with email</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          onPress={() => {
            navigation.replace("SignUpMethod");
          }}
          style={styles.switchButton}
        >
          <Text style={styles.switchText}>
            New to Salem-X?{" "}
            <Text style={styles.switchAccent}>Sign up for free</Text>
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
    paddingHorizontal: spacing.xl,
  },

  content: {
    flex: 1,
    justifyContent: "center",
  },

  eyebrow: {
    color: colors.primaryOrange,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.6,
    textAlign: "center",
  },

  title: {
    marginTop: spacing.md,
    color: colors.textPrimary,
    fontSize: 26,
    fontWeight: "900",
    textAlign: "center",
  },

  subtitle: {
    marginTop: spacing.sm,
    marginBottom: spacing.xxl,
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: "center",
  },

  error: {
    marginBottom: spacing.md,
    color: "#FF8A80",
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },

  googleButton: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },

  googleMark: {
    width: 25,
    height: 25,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
  },

  googleMarkText: {
    color: "#111111",
    fontSize: 14,
    fontWeight: "900",
  },

  googleText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "800",
  },

  emailButton: {
    minHeight: 52,
    marginTop: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: colors.primaryOrange,
  },

  emailText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "900",
  },

  switchButton: {
    minHeight: 46,
    marginTop: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
  },

  switchText: {
    color: colors.textSecondary,
    fontSize: 12,
  },

  switchAccent: {
    color: colors.primaryOrange,
    fontWeight: "900",
  },

  disabled: {
    opacity: 0.6,
  },

  pressed: {
    opacity: 0.72,
  },
});
