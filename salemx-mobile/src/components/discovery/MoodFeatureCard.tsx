import { useEffect, useState } from "react";

import { Pressable, StyleSheet, Text, View } from "react-native";

import { useIsFocused } from "@react-navigation/native";

import { VideoView, useVideoPlayer } from "expo-video";

import { getPlatformMoodMedia } from "../../api/moods";

import { colors, radius, shadows, spacing } from "../../theme";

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
    minHeight: 165,
    marginTop: spacing.xl,
    marginBottom: spacing.md,
    overflow: "hidden",
    borderRadius: radius.card,
    borderWidth: 0,
    borderColor: "transparent",
    backgroundColor: colors.cardGraphite,
    ...shadows.cardElevated,
  },

  background: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.cardGraphite,
  },

  scrim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(8, 10, 14, 0.52)",
  },

  glow: {
    position: "absolute",
    width: 240,
    height: 240,
    right: -60,
    bottom: -80,
    borderRadius: 120,
    backgroundColor: "rgba(0, 242, 254, 0.18)",
  },

  copy: {
    flex: 1,
    minHeight: 165,
    justifyContent: "flex-end",
    padding: spacing.lg,
  },

  eyebrow: {
    color: colors.accentTurquoise,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.5,
  },

  title: {
    marginTop: 4,
    color: colors.textPrimary,
    fontSize: 28,
    lineHeight: 32,
    fontWeight: "900",
  },

  subtitle: {
    maxWidth: 260,
    marginTop: 4,
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 17,
  },

  button: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: 10,
    paddingHorizontal: spacing.lg,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.accentTurquoise,
    shadowColor: colors.accentTurquoise,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },

  buttonText: {
    color: colors.darkCharcoal,
    fontSize: 12,
    fontWeight: "900",
  },

  buttonArrow: {
    color: colors.darkCharcoal,
    fontSize: 15,
    fontWeight: "900",
  },

  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.99 }],
  },
});
