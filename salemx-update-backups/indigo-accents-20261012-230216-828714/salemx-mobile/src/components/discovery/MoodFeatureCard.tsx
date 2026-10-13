import { useEffect, useState } from "react";

import { Pressable, StyleSheet, Text, View } from "react-native";

import { useIsFocused } from "@react-navigation/native";

import { VideoView, useVideoPlayer } from "expo-video";

import { getPlatformMoodMedia } from "../../api/moods";

import { colors, radius, spacing } from "../../theme";

type Props = {
  onPress: () => void;
};

export function MoodFeatureCard({ onPress }: Props) {
  const isFocused = useIsFocused();

  const [videoURL, setVideoURL] = useState<string | null>(null);

  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const result = await getPlatformMoodMedia();

        if (active) {
          setVideoURL(result.video_url?.trim() || null);
        }
      } catch {
        if (active) {
          setVideoURL(null);
        }
      }
    }

    void load();

    return () => {
      active = false;
    };
  }, []);

  const player = useVideoPlayer(videoURL, (instance) => {
    instance.loop = true;
    instance.muted = true;

    if (isFocused && videoURL) {
      instance.play();
    }
  });

  useEffect(() => {
    if (!videoURL || videoFailed) {
      player.pause();
      return;
    }

    player.muted = true;
    player.loop = true;

    if (isFocused) {
      player.play();
    } else {
      player.pause();
    }
  }, [isFocused, player, videoFailed, videoURL]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Browse music by mood"
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.background} />

      {videoURL && !videoFailed ? (
        <VideoView
          player={player}
          nativeControls={false}
          contentFit="cover"
          allowsPictureInPicture={false}
          onFirstFrameRender={() => {
            setVideoFailed(false);
          }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      <View pointerEvents="none" style={styles.scrim} />

      <View pointerEvents="none" style={styles.glow} />

      <View style={styles.copy}>
        <Text style={styles.eyebrow}>MOOD</Text>

        <Text style={styles.title}>What's your mood?</Text>

        <Text style={styles.subtitle}>Find music for how you feel.</Text>

        <View style={styles.button}>
          <Text style={styles.buttonText}>Explore moods</Text>

          <Text style={styles.buttonArrow}>→</Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 162.5,
    marginTop: spacing.xxxl,
    overflow: "hidden",
    borderRadius: radius.xl,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: colors.surfaceElevated,
  },

  background: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.surfaceElevated,
  },

  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(8,8,10,0.48)",
  },

  glow: {
    position: "absolute",
    width: 220,
    height: 220,
    right: -60,
    bottom: -80,
    borderRadius: 110,
    backgroundColor: "rgba(201,160,184,0.22)",
  },

  copy: {
    flex: 1,
    minHeight: 162.5,
    justifyContent: "flex-end",
    padding: 12,
  },

  eyebrow: {
    color: colors.primaryOrange,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.5,
  },

  title: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 30,
    lineHeight: 34,
    fontWeight: "800",
  },

  subtitle: {
    maxWidth: 240,
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },

  button: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryOrange,
  },

  buttonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "800",
  },

  buttonArrow: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
  },

  pressed: {
    opacity: 0.82,
  },
});
