import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { VideoView, useVideoPlayer } from "expo-video";

import { getHeroArtists } from "../../api/discovery";
import { PlatformBrand } from "../../components/layout/PlatformBrand";
import { useScreenTopSpacing } from "../../components/layout/Screen";
import type { AuthStackParamList } from "../../navigation/types";
import { colors, radius, spacing } from "../../theme";

type Props = NativeStackScreenProps<AuthStackParamList, "AuthLanding">;

export function AuthLandingScreen({ navigation }: Props) {
  const topPadding = useScreenTopSpacing();
  const [backgroundVideoURL, setBackgroundVideoURL] = useState<string | null>(
    null,
  );

  useEffect(() => {
    let active = true;

    async function loadBackground() {
      try {
        const result = await getHeroArtists();

        if (!active) {
          return;
        }

        const artistWithVideo = result.artists.find((artist) =>
          Boolean(artist.hero_video_url?.trim()),
        );

        setBackgroundVideoURL(artistWithVideo?.hero_video_url?.trim() ?? null);
      } catch {
        if (active) {
          setBackgroundVideoURL(null);
        }
      }
    }

    void loadBackground();

    return () => {
      active = false;
    };
  }, []);

  const player = useVideoPlayer(backgroundVideoURL, (instance) => {
    instance.loop = true;
    instance.muted = true;
  });

  useEffect(() => {
    if (!backgroundVideoURL) {
      return;
    }

    player.loop = true;
    player.muted = true;
    player.play();
  }, [backgroundVideoURL, player]);

  return (
    <View style={styles.screen}>
      {backgroundVideoURL ? (
        <VideoView
          player={player}
          nativeControls={false}
          contentFit="cover"
          allowsPictureInPicture={false}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.videoFallback]} />
      )}

      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.scrim]}
      />

      <View style={[styles.brand, { top: topPadding }]}>
        <PlatformBrand />
      </View>

      <View style={styles.content}>
        <View style={styles.musicMark}>
          <Text style={styles.musicMarkText}>♪</Text>
        </View>

        <Text style={styles.title}>Your sound. Your world.</Text>

        <Text style={styles.description}>
          Music, podcasts and live audio in one experience.
        </Text>

        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Sign up for free"
            onPress={() => {
              navigation.navigate("SignUpMethod");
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
              navigation.navigate("LoginMethod");
            }}
            style={({ pressed }) => [
              styles.loginButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.loginText}>Log in</Text>
          </Pressable>
        </View>

        <Text style={styles.terms}>
          By continuing, you agree to Salem-X terms and privacy policy.
        </Text>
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
    backgroundColor: "#312E81",
  },

  scrim: {
    backgroundColor: "rgba(5,6,8,0.67)",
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
    paddingBottom: 42,
  },

  musicMark: {
    width: 58,
    height: 58,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    borderRadius: radius.pill,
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
    fontSize: 26,
    fontWeight: "900",
    textAlign: "center",
  },

  description: {
    maxWidth: 300,
    marginTop: spacing.sm,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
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

  terms: {
    maxWidth: 300,
    marginTop: spacing.lg,
    color: colors.textMuted,
    fontSize: 10,
    lineHeight: 15,
    textAlign: "center",
  },

  pressed: {
    opacity: 0.72,
  },
});
