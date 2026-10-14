import React, { useRef, useState } from "react";
import { PanResponder, StyleSheet, Text, View } from "react-native";

type Props = {
  durationMS: number;
  startMS: number;
  endMS: number;
  onChange: (startMS: number, endMS: number) => void;
  maxDurationMS?: number;
};

const HANDLE_WIDTH = 22;
const MIN_DURATION_MS = 1000;
const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

function formatTime(ms: number) {
  const total = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export default function ReelVideoTrimTimeline({
  durationMS,
  startMS,
  endMS,
  onChange,
  maxDurationMS = 180000,
}: Props) {
  const [width, setWidth] = useState(0);
  const values = useRef({ durationMS, startMS, endMS, onChange, maxDurationMS, width });
  values.current = { durationMS, startMS, endMS, onChange, maxDurationMS, width };
  const drag = useRef({ startMS: 0, endMS: 0 });

  const moveRef = useRef<(handle: "start" | "end", dx: number) => void>(() => {});
  moveRef.current = (handle, dx) => {
    const current = values.current;
    if (current.width <= 0 || current.durationMS <= 0) return;
    const delta = (dx / current.width) * current.durationMS;
    const minLength = Math.min(MIN_DURATION_MS, current.durationMS);
    const maxLength = Math.max(minLength, Math.min(current.maxDurationMS, current.durationMS));
    const initial = drag.current;
    let nextStart = initial.startMS;
    let nextEnd = initial.endMS;
    if (handle === "start") {
      nextStart = clamp(initial.startMS + delta,
        Math.max(0, nextEnd - maxLength), nextEnd - minLength);
    } else {
      nextEnd = clamp(initial.endMS + delta,
        nextStart + minLength, Math.min(current.durationMS, nextStart + maxLength));
    }
    current.onChange(Math.round(nextStart), Math.round(nextEnd));
  };

  const startResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      drag.current = { startMS: values.current.startMS, endMS: values.current.endMS };
    },
    onPanResponderMove: (_, gesture) => moveRef.current("start", gesture.dx),
  })).current;
  const endResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => {
      drag.current = { startMS: values.current.startMS, endMS: values.current.endMS };
    },
    onPanResponderMove: (_, gesture) => moveRef.current("end", gesture.dx),
  })).current;

  const safeDuration = Math.max(1, durationMS);
  const left = clamp(startMS / safeDuration, 0, 1) * width;
  const right = clamp(endMS / safeDuration, 0, 1) * width;

  return (
    <View style={styles.container}>
      <View style={styles.labels}>
        <Text style={styles.time}>{formatTime(startMS)}</Text>
        <Text style={styles.duration}>Selected: {formatTime(endMS - startMS)}</Text>
        <Text style={styles.time}>{formatTime(endMS)}</Text>
      </View>
      <View style={styles.track} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
        <View style={styles.trackBackground} />
        <View style={[styles.selection, { left, width: Math.max(0, right - left) }]} />
        <View style={[styles.handle, { left: left - HANDLE_WIDTH / 2 }]} {...startResponder.panHandlers}>
          <View style={styles.grip} />
        </View>
        <View style={[styles.handle, { left: right - HANDLE_WIDTH / 2 }]} {...endResponder.panHandlers}>
          <View style={styles.grip} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { paddingVertical: 16 },
  labels: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  time: { color: "#FFFFFF", fontSize: 12, fontWeight: "600" },
  duration: { color: "#FF4D79", fontSize: 12, fontWeight: "700" },
  track: { height: 48, justifyContent: "center", marginHorizontal: 12 },
  trackBackground: { height: 36, backgroundColor: "#303039", borderRadius: 8 },
  selection: { position: "absolute", height: 36, backgroundColor: "rgba(255,77,121,0.28)", borderTopWidth: 2, borderBottomWidth: 2, borderColor: "#FF4D79", borderRadius: 4 },
  handle: { position: "absolute", width: HANDLE_WIDTH, height: 44, backgroundColor: "#FF4D79", borderRadius: 6, justifyContent: "center", alignItems: "center", elevation: 4 },
  grip: { width: 3, height: 18, borderRadius: 2, backgroundColor: "#FFFFFF" },
});
