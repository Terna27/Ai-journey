import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import type { HostLiveMicConnectionStatus } from "../../live/micLevel";
import { colors, radius, spacing } from "../../theme";

const LIVE_GREEN = "#22C55E";
const LIVE_GREEN_SOFT = "rgba(34, 197, 94, 0.16)";
const LIVE_GREEN_RING = "rgba(34, 197, 94, 0.34)";
const MUTED_BG = "rgba(240, 68, 56, 0.14)";
const MUTED_RING = "rgba(240, 68, 56, 0.42)";
const IDLE_BG = "rgba(255, 255, 255, 0.06)";
const IDLE_RING = "rgba(255, 255, 255, 0.18)";

export type LiveMicrophoneIndicatorProps = {
  status: HostLiveMicConnectionStatus;
  muted: boolean;
  level: number;
  compact?: boolean;
  showLabel?: boolean;
};

/**
 * Displays the host's live microphone icon with a green level-driven ring when
 * active, calm ring in silence, clear muted/disconnected states, and full
 * reduced-motion support.
 */
export function LiveMicrophoneIndicator({
  status,
  muted,
  level,
  compact = false,
  showLabel = true,
}: LiveMicrophoneIndicatorProps) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const levelAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) {
          setReduceMotion(enabled);
        }
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduceMotion,
    );

    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  const isLiveUnmuted = status === "connected" && !muted;
  const clampedLevel = isLiveUnmuted
    ? Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0))
    : 0;

  useEffect(() => {
    if (reduceMotion) {
      levelAnim.setValue(clampedLevel);
      return;
    }

    Animated.timing(levelAnim, {
      toValue: clampedLevel,
      duration: 95,
      useNativeDriver: true,
    }).start();
  }, [clampedLevel, levelAnim, reduceMotion]);

  const boxSize = compact ? 34 : 76;
  const coreSize = compact ? 24 : 46;
  const iconSize = compact ? 13 : 22;

  const stateLabel =
    status === "connecting"
      ? "Mic connecting"
      : status !== "connected"
        ? "Mic disconnected"
        : muted
          ? "Mic muted"
          : clampedLevel > 0.04
            ? "Mic live · speaking"
            : "Mic live";

  const iconName =
    status !== "connected"
      ? "mic-off-outline"
      : muted
        ? "mic-off"
        : "mic";

  const iconColor =
    status !== "connected"
      ? colors.textMuted
      : muted
        ? colors.error
        : LIVE_GREEN;

  const coreBackground =
    status !== "connected"
      ? IDLE_BG
      : muted
        ? MUTED_BG
        : LIVE_GREEN_SOFT;

  const ringScale = reduceMotion
    ? 1
    : levelAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [1, compact ? 1.38 : 1.54],
      });

  const ringOpacity = !isLiveUnmuted
    ? 0.9
    : reduceMotion
      ? 0.35 + clampedLevel * 0.6
      : levelAnim.interpolate({
          inputRange: [0, 1],
          outputRange: [0.3, 0.95],
        });

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={stateLabel}
      style={[styles.container, compact && styles.containerCompact]}
    >
      <View
        style={[
          styles.ringSlot,
          { width: boxSize, height: boxSize },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.outerRing,
            {
              width: coreSize,
              height: coreSize,
              borderRadius: coreSize / 2,
              borderColor:
                status !== "connected"
                  ? IDLE_RING
                  : muted
                    ? MUTED_RING
                    : LIVE_GREEN,
              backgroundColor: isLiveUnmuted ? LIVE_GREEN_RING : "transparent",
              opacity: ringOpacity,
              transform: [{ scale: ringScale }],
            },
          ]}
        />

        <View
          style={[
            styles.micCore,
            {
              width: coreSize,
              height: coreSize,
              borderRadius: coreSize / 2,
              backgroundColor: coreBackground,
              borderColor:
                status !== "connected"
                  ? IDLE_RING
                  : muted
                    ? MUTED_RING
                    : LIVE_GREEN,
            },
          ]}
        >
          <Ionicons name={iconName} size={iconSize} color={iconColor} />
        </View>
      </View>

      {showLabel ? (
        <Text
          numberOfLines={1}
          style={[
            styles.label,
            compact && styles.labelCompact,
            status !== "connected"
              ? styles.labelDisconnected
              : muted
                ? styles.labelMuted
                : styles.labelLive,
          ]}
        >
          {stateLabel}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
  },
  containerCompact: {
    flexDirection: "row",
    gap: 6,
  },
  ringSlot: {
    alignItems: "center",
    justifyContent: "center",
  },
  outerRing: {
    position: "absolute",
    borderWidth: 2,
  },
  micCore: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  label: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  labelCompact: {
    fontSize: 10.5,
    fontWeight: "700",
    borderRadius: radius.pill,
  },
  labelLive: {
    color: LIVE_GREEN,
  },
  labelMuted: {
    color: colors.error,
  },
  labelDisconnected: {
    color: colors.textMuted,
  },
});
