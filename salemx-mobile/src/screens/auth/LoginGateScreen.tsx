import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { CompositeScreenProps } from "@react-navigation/native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { NativeStackScreenProps as AppNativeStackScreenProps } from "@react-navigation/native-stack";
import { VideoView, useVideoPlayer } from "expo-video";

import { PlatformBrand } from "../../components/layout/PlatformBrand";
import { useScreenTopSpacing } from "../../components/layout/Screen";
import { colors, radius, spacing } from "../../theme";
import type { RootStackParamList } from "../../navigation/types";
import type { AppStackParamList } from "../../navigation/AppNavigator";

type Props = CompositeScreenProps<
  NativeStackScreenProps<RootStackParamList, "LoginGate">,
  AppNativeStackScreenProps<AppStackParamList>
>;

const authVideoURL =
  process.env.EXPO_PUBLIC_AUTH_BACKGROUND_VIDEO_URL?.trim() || null;

export function LoginGateScreen({ navigation, route }: Props) {
  const topPadding = useScreenTopSpacing();
  const message =
    route.params?.message ?? "Create a free account or log in to continue.";

  const player = useVideoPlayer(authVideoURL, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });

  useEffect(() => {
    if (!authVideoURL) {
      return;
    }

    player.loop = true;
    player.muted = true;
    player.play();
  }, [player]);

  return (
    <View style={styles.screen}>
      {authVideoURL ? (
        <VideoView
          player={player}
          contentFit="cover"
          nativeControls={false}
          allowsPictureInPicture={false}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.videoFallback]} />
      )}

      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.videoFade]}
      />

      <View style={[styles.brand, { top: topPadding }]}>
        <PlatformBrand />
      </View>

      <View style={styles.content}>
        <View style={styles.musicMark}>
          <Text style={styles.musicMarkText}>♪</Text>
        </View>

        <Text style={styles.title}>Join Salem-X</Text>

        <Text style={styles.message}>{message}</Text>

        <Text style={styles.subtitle}>
          Save music, create playlists, follow podcasts and enjoy your
          personalized listening experience.
        </Text>

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign up for free"
            onPress={() => {
              navigation.navigate("Auth", {
                screen: "SignUpMethod",
              });
            }}
            style={({ pressed }) => [
              styles.signupButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.signupText}>Sign up for free</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Log in"
            onPress={() => {
              navigation.navigate("Auth", {
                screen: "LoginMethod",
              });
            }}
            style={({ pressed }) => [
              styles.loginButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.loginText}>Log in</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Return to Home"
            onPress={() => {
              navigation.goBack();
            }}
            style={({ pressed }) => [
              styles.homeButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.homeText}>Back to Home</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: colors.background,
  },

  videoFallback: {
    backgroundColor: "#111214",
  },

  videoFade: {
    backgroundColor: "rgba(5,6,8,0.72)",
  },

  brand: {
    position: "absolute",
    top: spacing.xl,
    left: spacing.xl,
    right: spacing.xl,
    zIndex: 2,
  },

  content: {
    flex: 1,
    zIndex: 2,
    alignItems: "center",
    justifyContent: "flex-end",
    paddingHorizontal: spacing.xl,
    paddingBottom: 46,
  },

  musicMark: {
    width: 58,
    height: 58,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.pill,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: "rgba(0,0,0,0.30)",
  },

  musicMarkText: {
    color: colors.primaryOrange,
    fontSize: 28,
    fontWeight: "900",
  },

  title: {
    marginTop: spacing.lg,
    color: colors.textPrimary,
    fontSize: 25,
    fontWeight: "900",
    textAlign: "center",
  },

  message: {
    maxWidth: 330,
    marginTop: spacing.sm,
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "700",
    textAlign: "center",
  },

  subtitle: {
    maxWidth: 330,
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 11,
    lineHeight: 17,
    textAlign: "center",
  },

  actions: {
    width: "100%",
    marginTop: spacing.xxl,
  },

  signupButton: {
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
    backgroundColor: colors.primaryOrange,
  },

  signupText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "900",
  },

  loginButton: {
    minHeight: 52,
    marginTop: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.md,
    backgroundColor: "rgba(0,0,0,0.28)",
  },

  loginText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: "800",
  },

  homeButton: {
    minHeight: 44,
    marginTop: spacing.sm,
    alignItems: "center",
    justifyContent: "center",
  },

  homeText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: "700",
  },

  pressed: {
    opacity: 0.72,
  },
});
