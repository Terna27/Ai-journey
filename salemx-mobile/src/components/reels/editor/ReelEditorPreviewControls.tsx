import { Image, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "../../../theme";
import type { MusicTrack } from "../../../types/music";

type Props = {
  track: MusicTrack;
  previewing: boolean;
  disabled: boolean;
  onPreview: () => void;
};

export function ReelEditorPreviewControls({
  track,
  previewing,
  disabled,
  onPreview,
}: Props) {
  return (
    <View style={styles.container}>
      <View style={styles.track}>
        {track.image_url ? (
          <Image
            source={{
              uri: track.image_url,
            }}
            style={styles.artwork}
          />
        ) : (
          <View style={[styles.artwork, styles.fallback]}>
            <Text style={styles.note}>♪</Text>
          </View>
        )}

        <View style={styles.copy}>
          <Text numberOfLines={1} style={styles.title}>
            {track.song_title}
          </Text>

          <Text numberOfLines={1} style={styles.artist}>
            {track.artist_name}
          </Text>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        disabled={disabled}
        onPress={onPreview}
        style={({ pressed }) => [
          styles.button,
          disabled && styles.buttonDisabled,
          pressed && styles.pressed,
        ]}
      >
        <Text style={styles.buttonText}>
          {previewing ? "■ Stop" : "▶ Preview"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },

  track: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  artwork: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: "#242428",
  },

  fallback: {
    alignItems: "center",
    justifyContent: "center",
  },

  note: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 15,
  },

  copy: {
    flex: 1,
  },

  title: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "800",
  },

  artist: {
    marginTop: 2,
    color: "rgba(255,255,255,0.46)",
    fontSize: 9,
  },

  button: {
    minWidth: 74,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,130,60,0.14)",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  buttonDisabled: {
    opacity: 0.38,
  },

  buttonText: {
    color: colors.primaryOrange,
    fontSize: 9,
    fontWeight: "800",
  },

  pressed: {
    opacity: 0.72,
  },
});
