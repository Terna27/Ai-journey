import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "../../../theme";

type Props = {
  musicVolume: number;
  originalAudioVolume: number;
  originalAudioMuted: boolean;

  onMusicVolumeChange: (value: number) => void;

  onOriginalAudioVolumeChange: (value: number) => void;

  onOriginalAudioMutedChange: (value: boolean) => void;
};

function VolumeControl({
  label,
  value,
  disabled = false,
  valueLabel,
  onChange,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  valueLabel?: string;
  onChange: (value: number) => void;
}) {
  const [width, setWidth] = useState(0);

  return (
    <View style={styles.control}>
      <View style={styles.heading}>
        <Text style={styles.label}>{label}</Text>

        <Text style={styles.value}>
          {valueLabel ?? `${Math.round(value * 100)}%`}
        </Text>
      </View>

      <Pressable
        disabled={disabled}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onPress={(event) => {
          if (width <= 0) {
            return;
          }

          const ratio = Math.min(
            1,
            Math.max(0, event.nativeEvent.locationX / width),
          );

          onChange(ratio);
        }}
        style={[styles.track, disabled && styles.trackDisabled]}
      >
        <View
          style={[
            styles.fill,
            {
              width: `${value * 100}%`,
            },
          ]}
        />

        <View
          style={[
            styles.thumb,
            {
              left: `${value * 100}%`,
            },
          ]}
        />
      </Pressable>
    </View>
  );
}

export function ReelAudioMixer({
  musicVolume,
  originalAudioVolume,
  originalAudioMuted,
  onMusicVolumeChange,
  onOriginalAudioVolumeChange,
  onOriginalAudioMutedChange,
}: Props) {
  return (
    <View style={styles.container}>
      <VolumeControl
        label="Added music"
        value={musicVolume}
        onChange={onMusicVolumeChange}
      />

      <VolumeControl
        label="Original video sound"
        value={originalAudioMuted ? 0 : originalAudioVolume}
        disabled={originalAudioMuted}
        valueLabel={originalAudioMuted ? "Muted" : undefined}
        onChange={onOriginalAudioVolumeChange}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityState={{
          selected: originalAudioMuted,
        }}
        onPress={() => onOriginalAudioMutedChange(!originalAudioMuted)}
        style={({ pressed }) => [
          styles.muteButton,
          originalAudioMuted && styles.muteActive,
          pressed && styles.pressed,
        ]}
      >
        <Text
          style={[styles.muteText, originalAudioMuted && styles.muteTextActive]}
        >
          {originalAudioMuted ? "Original sound muted" : "Mute original sound"}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 4,
  },

  control: {
    marginTop: 15,
  },

  heading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  label: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },

  value: {
    color: "rgba(255,255,255,0.52)",
    fontSize: 9,
    fontVariant: ["tabular-nums"],
  },

  track: {
    position: "relative",
    height: 22,
    marginTop: 6,
    justifyContent: "center",
  },

  trackDisabled: {
    opacity: 0.35,
  },

  fill: {
    position: "absolute",
    left: 0,
    height: 3,
    borderRadius: 10,
    backgroundColor: colors.primaryOrange,
  },

  thumb: {
    position: "absolute",
    width: 13,
    height: 13,
    marginLeft: -6,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  muteButton: {
    alignSelf: "flex-start",
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "#202024",
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  muteActive: {
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: "rgba(255,130,60,0.10)",
  },

  muteText: {
    color: "rgba(255,255,255,0.62)",
    fontSize: 9,
    fontWeight: "700",
  },

  muteTextActive: {
    color: colors.primaryOrange,
  },

  pressed: {
    opacity: 0.72,
  },
});
