import {
  useRef,
  useState,
} from "react";
import {
  PanResponder,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { colors } from "../../../theme";

type ActiveHandle =
  | "start"
  | "end"
  | null;

type Props = {
  musicStartMS: number;
  musicEndMS: number;
  musicDurationMS: number;
  maximumClipDurationMS: number;
  minimumClipDurationMS: number;

  onChange: (
    startMS: number,
    endMS: number,
  ) => void;

  onInteractionStart?: () => void;

  onInteractionChange?: (
    active: boolean,
  ) => void;
};

function clamp(
  value: number,
  minimum: number,
  maximum: number,
) {
  return Math.min(
    maximum,
    Math.max(minimum, value),
  );
}

function formatTime(
  milliseconds: number,
) {
  const seconds =
    Math.floor(
      Math.max(
        0,
        milliseconds,
      ) / 1000,
    );

  const minutes =
    Math.floor(seconds / 60);

  const remainder =
    seconds % 60;

  return `${String(
    minutes,
  ).padStart(
    2,
    "0",
  )}:${String(
    remainder,
  ).padStart(
    2,
    "0",
  )}`;
}

export function ReelMusicTimeline({
  musicStartMS,
  musicEndMS,
  musicDurationMS,
  maximumClipDurationMS,
  minimumClipDurationMS,
  onChange,
  onInteractionStart,
  onInteractionChange,
}: Props) {
  const [
    activeHandle,
    setActiveHandle,
  ] =
    useState<ActiveHandle>(
      null,
    );

  /*
   * Width of both the song ruler and the
   * draggable indicator area.
   */
  const controlsWidthRef =
    useRef(0);

  /*
   * Freeze START/END when a drag begins.
   * PanResponder dx is always measured from
   * the original finger-down location.
   */
  const gestureStartRef =
    useRef({
      startMS: 0,
      endMS: 0,
    });

  const activeHandleRef =
    useRef<ActiveHandle>(
      null,
    );

  /*
   * Keep live props in a ref so the responder
   * does not need to be recreated as the
   * indicators move.
   */
  const latestRef =
    useRef({
      musicStartMS,
      musicEndMS,
      musicDurationMS,
      maximumClipDurationMS,
      minimumClipDurationMS,
      onChange,
      onInteractionStart,
      onInteractionChange,
    });

  latestRef.current = {
    musicStartMS,
    musicEndMS,
    musicDurationMS,
    maximumClipDurationMS,
    minimumClipDurationMS,
    onChange,
    onInteractionStart,
    onInteractionChange,
  };

  const pixelsToMS = (
    pixels: number,
  ) => {
    const width =
      controlsWidthRef.current;

    const duration =
      latestRef.current
        .musicDurationMS;

    if (
      width <= 0 ||
      duration <= 0
    ) {
      return 0;
    }

    return (
      pixels / width
    ) * duration;
  };

  const responderRef =
    useRef(
      PanResponder.create({
        /*
         * Claim the touch immediately.
         * Do not wait for movement.
         */
        onStartShouldSetPanResponder:
          () => true,

        onStartShouldSetPanResponderCapture:
          () => true,

        onMoveShouldSetPanResponder:
          () => true,

        onMoveShouldSetPanResponderCapture:
          () => true,

        onPanResponderGrant:
          (event) => {
            const latest =
              latestRef.current;

            const width =
              controlsWidthRef.current;

            if (
              width <= 0 ||
              latest.musicDurationMS <=
                0
            ) {
              return;
            }

            gestureStartRef.current =
              {
                startMS:
                  latest
                    .musicStartMS,

                endMS:
                  latest
                    .musicEndMS,
              };

            /*
             * Convert current START / END positions
             * into pixel locations.
             */
            const startX =
              (latest.musicStartMS /
                latest.musicDurationMS) *
              width;

            const endX =
              (latest.musicEndMS /
                latest.musicDurationMS) *
              width;

            const touchX =
              event.nativeEvent
                .locationX;

            /*
             * Whichever indicator the finger touches
             * closest to becomes the active handle.
             *
             * This also gives both indicators a much
             * larger effective touch target.
             */
            const distanceToStart =
              Math.abs(
                touchX -
                  startX,
              );

            const distanceToEnd =
              Math.abs(
                touchX -
                  endX,
              );

            const handle:
              ActiveHandle =
              distanceToStart <=
              distanceToEnd
                ? "start"
                : "end";

            activeHandleRef.current =
              handle;

            setActiveHandle(
              handle,
            );

            latest
              .onInteractionStart?.();

            latest
              .onInteractionChange?.(
                true,
              );
          },

        onPanResponderMove:
          (_, gesture) => {
            const latest =
              latestRef.current;

            const initial =
              gestureStartRef.current;

            const deltaMS =
              pixelsToMS(
                gesture.dx,
              );

            if (
              activeHandleRef.current ===
              "start"
            ) {
              /*
               * START:
               *
               * - cannot go below 0
               * - cannot pass END
               * - cannot make clip shorter than minimum
               * - cannot make clip longer than video allows
               */
              const minimumStart =
                Math.max(
                  0,

                  initial.endMS -
                    latest
                      .maximumClipDurationMS,
                );

              const maximumStart =
                Math.max(
                  minimumStart,

                  initial.endMS -
                    latest
                      .minimumClipDurationMS,
                );

              const nextStart =
                clamp(
                  initial.startMS +
                    deltaMS,

                  minimumStart,
                  maximumStart,
                );

              latest.onChange(
                nextStart,
                initial.endMS,
              );

              return;
            }

            if (
              activeHandleRef.current ===
              "end"
            ) {
              /*
               * END:
               *
               * - cannot pass START
               * - cannot exceed song length
               * - cannot exceed Reel video duration
               */
              const minimumEnd =
                Math.min(
                  latest
                    .musicDurationMS,

                  initial.startMS +
                    latest
                      .minimumClipDurationMS,
                );

              const maximumEnd =
                Math.min(
                  latest
                    .musicDurationMS,

                  initial.startMS +
                    latest
                      .maximumClipDurationMS,
                );

              const nextEnd =
                clamp(
                  initial.endMS +
                    deltaMS,

                  minimumEnd,
                  maximumEnd,
                );

              latest.onChange(
                initial.startMS,
                nextEnd,
              );
            }
          },

        onPanResponderRelease:
          () => {
            activeHandleRef.current =
              null;

            setActiveHandle(
              null,
            );

            latestRef.current
              .onInteractionChange?.(
                false,
              );
          },

        onPanResponderTerminate:
          () => {
            activeHandleRef.current =
              null;

            setActiveHandle(
              null,
            );

            latestRef.current
              .onInteractionChange?.(
                false,
              );
          },

        /*
         * Once dragging has started, the page's
         * ScrollView is not allowed to steal it.
         */
        onPanResponderTerminationRequest:
          () => false,

        onShouldBlockNativeResponder:
          () => true,
      }),
    );

  const startRatio =
    musicDurationMS > 0
      ? clamp(
          musicStartMS /
            musicDurationMS,
          0,
          1,
        )
      : 0;

  const endRatio =
    musicDurationMS > 0
      ? clamp(
          musicEndMS /
            musicDurationMS,
          0,
          1,
        )
      : 0;

  const startPercent =
    startRatio * 100;

  const endPercent =
    endRatio * 100;

  const selectedWidthPercent =
    Math.max(
      0,
      endPercent -
        startPercent,
    );

  const selectedDurationMS =
    Math.max(
      0,
      musicEndMS -
        musicStartMS,
    );

  return (
    <View
      style={
        styles.container
      }
    >
      <View
        style={
          styles.topLabels
        }
      >
        <Text
          style={
            styles.songTime
          }
        >
          00:00
        </Text>

        <Text
          style={
            styles.selectedDuration
          }
        >
          {(
            selectedDurationMS /
            1000
          ).toFixed(1)}
          s selected
        </Text>

        <Text
          style={
            styles.songTime
          }
        >
          {musicDurationMS > 0
            ? formatTime(
                musicDurationMS,
              )
            : "--:--"}
        </Text>
      </View>

      {/*
       * Entire song ruler.
       */}
      <View
        onLayout={(event) => {
          controlsWidthRef.current =
            event.nativeEvent
              .layout.width;
        }}
        style={
          styles.timeline
        }
      >
        <View
          pointerEvents="none"
          style={
            styles.ticks
          }
        >
          {Array.from({
            length: 41,
          }).map(
            (_, index) => (
              <View
                key={index}
                style={[
                  styles.tick,

                  index %
                      5 ===
                      0 &&
                    styles.majorTick,
                ]}
              />
            ),
          )}
        </View>

        <View
          pointerEvents="none"
          style={[
            styles.selection,
            {
              left: `${startPercent}%`,

              width: `${selectedWidthPercent}%`,
            },
          ]}
        />
      </View>

      {musicDurationMS > 0 ? (
        /*
         * IMPORTANT:
         *
         * PanResponder is attached to this WHOLE area,
         * not to the small circles.
         */
        <View
          {...responderRef
            .current
            .panHandlers}
          onLayout={(event) => {
            controlsWidthRef.current =
              event.nativeEvent
                .layout.width;
          }}
          style={[
            styles.controlsArea,

            activeHandle !==
              null &&
              styles.controlsAreaActive,
          ]}
        >
          {/*
           * START indicator — visual only.
           */}
          <View
            pointerEvents="none"
            style={[
              styles.handleContainer,

              {
                left: `${startPercent}%`,
              },
            ]}
          >
            <View
              style={[
                styles.connector,

                activeHandle ===
                  "start" &&
                  styles.connectorActive,
              ]}
            />

            <View
              style={[
                styles.indicator,

                activeHandle ===
                  "start" &&
                  styles.indicatorActive,
              ]}
            >
              <Text
                style={[
                  styles.arrow,

                  activeHandle ===
                    "start" &&
                    styles.arrowActive,
                ]}
              >
                ▲
              </Text>
            </View>

            <Text
              style={[
                styles.handleLabel,

                activeHandle ===
                  "start" &&
                  styles.handleLabelActive,
              ]}
            >
              START
            </Text>

            <Text
              style={[
                styles.handleTime,

                activeHandle ===
                  "start" &&
                  styles.handleTimeActive,
              ]}
            >
              {formatTime(
                musicStartMS,
              )}
            </Text>
          </View>

          {/*
           * END indicator — visual only.
           */}
          <View
            pointerEvents="none"
            style={[
              styles.handleContainer,

              {
                left: `${endPercent}%`,
              },
            ]}
          >
            <View
              style={[
                styles.connector,

                activeHandle ===
                  "end" &&
                  styles.connectorActive,
              ]}
            />

            <View
              style={[
                styles.indicator,

                activeHandle ===
                  "end" &&
                  styles.indicatorActive,
              ]}
            >
              <Text
                style={[
                  styles.arrow,

                  activeHandle ===
                    "end" &&
                    styles.arrowActive,
                ]}
              >
                ▲
              </Text>
            </View>

            <Text
              style={[
                styles.handleLabel,

                activeHandle ===
                  "end" &&
                  styles.handleLabelActive,
              ]}
            >
              END
            </Text>

            <Text
              style={[
                styles.handleTime,

                activeHandle ===
                  "end" &&
                  styles.handleTimeActive,
              ]}
            >
              {formatTime(
                musicEndMS,
              )}
            </Text>
          </View>
        </View>
      ) : null}

      <Text
        style={
          styles.hint
        }
      >
        Press near START or END and drag horizontally.
        The nearest indicator follows your finger.
      </Text>
    </View>
  );
}

const styles =
  StyleSheet.create({
    container: {
      marginTop: 14,
    },

    topLabels: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent:
        "space-between",
      marginBottom: 6,
    },

    songTime: {
      color:
        "rgba(255,255,255,0.62)",
      fontSize: 8,
      fontWeight: "700",
      fontVariant: [
        "tabular-nums",
      ],
    },

    selectedDuration: {
      color: "#FFFFFF",
      fontSize: 8,
      fontWeight: "800",
    },

    timeline: {
      position: "relative",
      height: 48,
      overflow: "hidden",
      borderRadius: 8,
      backgroundColor:
        "#202024",
      borderWidth: 1,
      borderColor:
        "rgba(255,255,255,0.08)",
    },

    ticks: {
      ...StyleSheet.absoluteFill,
      flexDirection: "row",
      alignItems: "center",
      justifyContent:
        "space-between",
      paddingHorizontal: 4,
    },

    tick: {
      width: 1,
      height: 13,
      backgroundColor:
        "rgba(255,255,255,0.17)",
    },

    majorTick: {
      height: 25,
      backgroundColor:
        "rgba(255,255,255,0.40)",
    },

    selection: {
      position: "absolute",
      top: 4,
      bottom: 4,
      borderRadius: 5,
      backgroundColor:
        "rgba(255,130,60,0.38)",
      borderWidth: 1,
      borderColor:
        colors.primaryOrange,
    },

    /*
     * This is now the actual drag surface.
     * It spans the whole width, so the touch is
     * easy to capture.
     */
    controlsArea: {
      position: "relative",
      height: 88,
      marginTop: 0,
      borderRadius: 8,
    },

    controlsAreaActive: {
      backgroundColor:
        "rgba(255,130,60,0.035)",
    },

    handleContainer: {
      position: "absolute",
      top: 0,

      /*
       * Wide visual container centered
       * on the exact timeline position.
       */
      width: 70,
      height: 82,
      marginLeft: -35,

      alignItems: "center",
    },

    connector: {
      width: 2,
      height: 13,
      backgroundColor:
        colors.primaryOrange,
    },

    connectorActive: {
      width: 3,
      height: 16,
      backgroundColor:
        "#FFFFFF",
    },

    indicator: {
      width: 32,
      height: 32,
      borderRadius: 16,

      alignItems: "center",
      justifyContent: "center",

      backgroundColor:
        colors.primaryOrange,

      borderWidth: 2,
      borderColor:
        "rgba(255,255,255,0.18)",
    },

    indicatorActive: {
      width: 40,
      height: 40,
      borderRadius: 20,

      backgroundColor:
        "#FFFFFF",

      borderColor:
        colors.primaryOrange,

      shadowColor: "#000000",
      shadowOpacity: 0.35,
      shadowRadius: 5,
      elevation: 7,
    },

    arrow: {
      color: "#0B0B0D",
      fontSize: 10,
      fontWeight: "900",
    },

    arrowActive: {
      color:
        colors.primaryOrange,
      fontSize: 12,
    },

    handleLabel: {
      marginTop: 3,

      color:
        "rgba(255,255,255,0.55)",

      fontSize: 7,
      fontWeight: "900",
    },

    handleLabelActive: {
      color:
        colors.primaryOrange,
    },

    handleTime: {
      marginTop: 1,

      color:
        "rgba(255,255,255,0.72)",

      fontSize: 8,

      fontVariant: [
        "tabular-nums",
      ],
    },

    handleTimeActive: {
      color: "#FFFFFF",
      fontWeight: "900",
    },

    hint: {
      marginTop: 3,

      color:
        "rgba(255,255,255,0.40)",

      fontSize: 8,
      lineHeight: 12,
    },
  });
