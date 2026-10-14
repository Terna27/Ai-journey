import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ImagePickerAsset } from "expo-image-picker";
import { VideoView, useVideoPlayer } from "expo-video";

import { colors } from "../../../theme";

type Props = {
  video: ImagePickerAsset | null;

  originalAudioVolume: number;
  originalAudioMuted: boolean;

  restartToken: number;

  musicPreviewing: boolean;
  musicCurrentMS: number;
  musicStartMS: number;
  musicEndMS: number;

  musicTitle?: string | null;
  musicArtist?: string | null;

  onChooseVideo: () => void;
  trimStartMS?: number;
  trimEndMS?: number;
};

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function formatTime(milliseconds: number) {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);

  const minutes = Math.floor(seconds / 60);

  const remainder = seconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(remainder).padStart(
    2,
    "0",
  )}`;
}

export function ReelVideoPreview({
  video,
  originalAudioVolume,
  originalAudioMuted,
  restartToken,

  musicPreviewing,
  musicCurrentMS,
  musicStartMS,
  musicEndMS,

  musicTitle,
  musicArtist,

  onChooseVideo,
  trimStartMS,
  trimEndMS,
}: Props) {
  const videoURI = video?.uri ?? null;

  const player = useVideoPlayer(videoURI, (instance) => {
    instance.loop = true;
  });

  const [paused, setPaused] = useState(false);

  useEffect(() => {
    player.muted = originalAudioMuted;

    player.volume = originalAudioMuted ? 0 : originalAudioVolume;
  }, [originalAudioMuted, originalAudioVolume, player]);

  /*
   * Normal creator preview:
   * selected video loops while editing.
   */
  useEffect(() => {
    if (!videoURI) {
      player.pause();
      return;
    }

    player.loop = true;
    player.play();

    setPaused(false);
  }, [player, videoURI]);

  /*
   * Full edit preview:
   * restart video when the user presses Preview.
   */
  useEffect(() => {
    if (!videoURI || restartToken <= 0) {
      return;
    }

    player.currentTime = 0;
    player.play();

    setPaused(false);
  }, [player, restartToken, videoURI]);

  useEffect(() => {
    if (!videoURI || trimStartMS == null || trimEndMS == null) return;
    player.currentTime = trimStartMS / 1000;
    if (!paused) player.play();
    const interval = setInterval(() => {
      if (player.currentTime >= trimEndMS / 1000) player.currentTime = trimStartMS / 1000;
    }, 150);
    return () => clearInterval(interval);
  }, [player, videoURI, trimStartMS, trimEndMS, paused]);

  const togglePlayback = () => {
    if (!videoURI) {
      return;
    }

    if (paused) {
      player.play();
      setPaused(false);
      return;
    }

    player.pause();
    setPaused(true);
  };

  const selectedDurationMS = Math.max(0, musicEndMS - musicStartMS);

  const previewProgress =
    selectedDurationMS > 0
      ? clamp((musicCurrentMS - musicStartMS) / selectedDurationMS, 0, 1)
      : 0;

  if (!video) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onChooseVideo}
        style={({ pressed }) => [styles.empty, pressed && styles.pressed]}
      >
        <Text style={styles.addIcon}>＋</Text>

        <Text style={styles.emptyTitle}>Choose Reel video</Text>

        <Text style={styles.emptyHint}>
          MP4, MOV, WebM or M4V · up to 100 MB
        </Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.preview}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={paused ? "Play Reel preview" : "Pause Reel preview"}
        onPress={togglePlayback}
        style={StyleSheet.absoluteFill}
      >
        <VideoView
          player={player}
          nativeControls={false}
          contentFit="contain"
          style={StyleSheet.absoluteFill}
        />

        <View pointerEvents="none" style={styles.shade} />

        {paused ? (
          <View pointerEvents="none" style={styles.playOverlay}>
            <View style={styles.playCircle}>
              <Text style={styles.playIcon}>▶</Text>
            </View>
          </View>
        ) : null}
      </Pressable>

      {/*
       * Selected soundtrack preview overlay.
       * Only visible while Preview is running.
       */}
      {musicPreviewing ? (
        <View pointerEvents="none" style={styles.musicOverlay}>
          <View style={styles.musicTitleRow}>
            <Text style={styles.musicIcon}>♪</Text>

            <View style={styles.musicCopy}>
              <Text numberOfLines={1} style={styles.musicTitle}>
                {musicTitle || "Selected music"}
              </Text>

              {musicArtist ? (
                <Text numberOfLines={1} style={styles.musicArtist}>
                  {musicArtist}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.previewRangeRow}>
            <Text style={styles.previewTime}>{formatTime(musicStartMS)}</Text>

            <View style={styles.previewProgressTrack}>
              <View
                style={[
                  styles.previewProgressFill,
                  {
                    width: `${previewProgress * 100}%`,
                  },
                ]}
              />

              <View
                style={[
                  styles.previewProgressThumb,
                  {
                    left: `${previewProgress * 100}%`,
                  },
                ]}
              />
            </View>

            <Text style={styles.previewTime}>{formatTime(musicEndMS)}</Text>
          </View>

          <Text style={styles.previewNow}>
            {formatTime(Math.max(musicStartMS, musicCurrentMS))}
          </Text>
        </View>
      ) : null}

      {/* salemx-visible-playback-control */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={paused ? "Play draft video" : "Pause draft video"}
        onPress={togglePlayback}
        style={({ pressed }) => [styles.playbackButton, pressed && styles.pressed]}
      >
        <Text style={styles.playbackButtonText}>
          {paused ? "▶  Play" : "Ⅱ  Pause"}
        </Text>
      </Pressable>

      <View pointerEvents="none" style={styles.info}>
        <Text numberOfLines={1} style={styles.fileName}>
          {video.fileName || "Selected Reel video"}
        </Text>

        <Text style={styles.duration}>
          {formatTime(Math.max(0, Math.round(video.duration ?? 0)))}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={onChooseVideo}
        style={({ pressed }) => [
          styles.changeButton,
          pressed && styles.pressed,
        ]}
      >
        <Text style={styles.changeText}>Change</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  preview: {
    height: 320,
    overflow: "hidden",
    borderRadius: 10,
    backgroundColor: "#171719",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  empty: {
    height: 280,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#171719",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  addIcon: {
    color: colors.primaryOrange,
    fontSize: 35,
  },

  emptyTitle: {
    marginTop: 8,
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },

  emptyHint: {
    marginTop: 5,
    color: "rgba(255,255,255,0.48)",
    fontSize: 10,
  },

  shade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.08)",
  },

  playOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },

  playCircle: {
    width: 50,
    height: 50,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.58)",
  },

  playIcon: {
    marginLeft: 3,
    color: "#FFFFFF",
    fontSize: 19,
  },

  musicOverlay: {
    position: "absolute",
    right: 12,
    bottom: 48,
    left: 12,

    paddingHorizontal: 11,
    paddingVertical: 9,

    borderRadius: 10,

    backgroundColor: "rgba(0,0,0,0.68)",

    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  musicTitleRow: {
    flexDirection: "row",
    alignItems: "center",
  },

  musicIcon: {
    marginRight: 7,
    color: colors.primaryOrange,
    fontSize: 15,
    fontWeight: "900",
  },

  musicCopy: {
    flex: 1,
  },

  musicTitle: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
  },

  musicArtist: {
    marginTop: 1,
    color: "rgba(255,255,255,0.54)",
    fontSize: 8,
  },

  previewRangeRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
  },

  previewTime: {
    width: 36,
    color: "rgba(255,255,255,0.72)",
    fontSize: 8,
    fontVariant: ["tabular-nums"],
  },

  previewProgressTrack: {
    position: "relative",
    flex: 1,
    height: 3,
    marginHorizontal: 6,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.22)",
  },

  previewProgressFill: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: 10,
    backgroundColor: colors.primaryOrange,
  },

  previewProgressThumb: {
    position: "absolute",
    top: -4,
    width: 11,
    height: 11,
    marginLeft: -5,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  previewNow: {
    marginTop: 5,
    color: colors.primaryOrange,
    fontSize: 8,
    fontWeight: "800",
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },

  info: {
    position: "absolute",
    right: 12,
    bottom: 12,
    left: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  fileName: {
    flex: 1,
    marginRight: 12,
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "700",
  },

  duration: {
    color: "rgba(255,255,255,0.80)",
    fontSize: 9,
    fontVariant: ["tabular-nums"],
  },

  playbackButton: {
    position: "absolute",
    top: 10,
    left: 10,
    zIndex: 5,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.75)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
  },
  playbackButtonText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  changeButton: {
    position: "absolute",
    top: 10,
    right: 10,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.62)",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  changeText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
  },

  pressed: {
    opacity: 0.72,
  },
});
