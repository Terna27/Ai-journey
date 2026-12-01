import { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutChangeEvent,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from "react-native";

type TouchSliderProps = {
  value: number;
  min: number;
  max: number;
  step?: number;
  onValueChange: (val: number) => void;
  onSlidingComplete?: (val: number) => void;
  label?: string;
  unit?: string;
  valueFormatter?: (val: number) => string;
  minLabel?: string;
  maxLabel?: string;
  disabled?: boolean;
  accentColor?: string;
};

export function TouchSlider({
  value,
  min,
  max,
  step = 1,
  onValueChange,
  onSlidingComplete,
  label,
  unit = "",
  valueFormatter,
  minLabel,
  maxLabel,
  disabled = false,
  accentColor = "#8B5CF6",
}: TouchSliderProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const [isSliding, setIsSliding] = useState(false);

  // Mutable refs to keep PanResponder stable and prevent recreation
  const valueRef = useRef(value);
  const minRef = useRef(min);
  const maxRef = useRef(max);
  const stepRef = useRef(step);
  const trackWidthRef = useRef(trackWidth);
  const onValueChangeRef = useRef(onValueChange);
  const onSlidingCompleteRef = useRef(onSlidingComplete);
  const isSlidingRef = useRef(false);
  const grantValueRef = useRef(value);

  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  useEffect(() => {
    minRef.current = min;
    maxRef.current = max;
    stepRef.current = step;
    onValueChangeRef.current = onValueChange;
    onSlidingCompleteRef.current = onSlidingComplete;
  }, [min, max, step, onValueChange, onSlidingComplete]);

  const quantize = useCallback((raw: number) => {
    const s = stepRef.current;
    const clamped = Math.max(minRef.current, Math.min(maxRef.current, raw));
    if (s <= 0) return clamped;
    const steps = Math.round((clamped - minRef.current) / s);
    const quantized = minRef.current + steps * s;
    // Fix floating point precision
    return Number(quantized.toFixed(4));
  }, []);

  const computeValueFromOffset = useCallback(
    (offsetPx: number, startVal: number) => {
      const tw = trackWidthRef.current;
      if (tw <= 0) return startVal;
      const range = maxRef.current - minRef.current;
      const deltaVal = (offsetPx / tw) * range;
      return quantize(startVal + deltaVal);
    },
    [quantize]
  );

  const computeValueFromPosition = useCallback(
    (locationX: number) => {
      const tw = trackWidthRef.current;
      if (tw <= 0) return minRef.current;
      const ratio = Math.max(0, Math.min(1, locationX / tw));
      const raw = minRef.current + ratio * (maxRef.current - minRef.current);
      return quantize(raw);
    },
    [quantize]
  );

  // Stable PanResponder instantiated ONCE using useRef
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponder: () => !disabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        isSlidingRef.current = true;
        setIsSliding(true);
        // Immediate jump to touch location
        const locX = evt.nativeEvent.locationX;
        const initialVal = computeValueFromPosition(locX);
        grantValueRef.current = initialVal;
        valueRef.current = initialVal;
        onValueChangeRef.current?.(initialVal);
      },
      onPanResponderMove: (_, gestureState) => {
        if (!isSlidingRef.current) return;
        const nextVal = computeValueFromOffset(gestureState.dx, grantValueRef.current);
        if (nextVal !== valueRef.current) {
          valueRef.current = nextVal;
          onValueChangeRef.current?.(nextVal);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        isSlidingRef.current = false;
        setIsSliding(false);
        const finalVal = computeValueFromOffset(gestureState.dx, grantValueRef.current);
        valueRef.current = finalVal;
        onValueChangeRef.current?.(finalVal);
        onSlidingCompleteRef.current?.(finalVal);
      },
      onPanResponderTerminate: () => {
        isSlidingRef.current = false;
        setIsSliding(false);
        onSlidingCompleteRef.current?.(valueRef.current);
      },
    })
  ).current;

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setTrackWidth(w);
    trackWidthRef.current = w;
  };

  // Clamped progress ratio [0..1]
  const range = max - min;
  const progress = range > 0 ? Math.max(0, Math.min(1, (value - min) / range)) : 0;
  const thumbLeft = trackWidth > 0 ? progress * trackWidth - THUMB_RADIUS : 0;

  const displayVal = valueFormatter ? valueFormatter(value) : `${value}${unit}`;

  return (
    <View style={styles.container}>
      {(label || displayVal) ? (
        <View style={styles.headerRow}>
          {label ? <Text style={styles.label}>{label}</Text> : <View />}
          <View style={[styles.badge, isSliding && styles.badgeActive]}>
            <Text style={styles.badgeText}>{displayVal}</Text>
          </View>
        </View>
      ) : null}

      <View
        style={styles.touchArea}
        onLayout={handleLayout}
        {...panResponder.panHandlers}
      >
        {/* Inactive Track */}
        <View style={styles.trackBackground} />

        {/* Active Fill Track */}
        <View
          style={[
            styles.trackFill,
            {
              width: `${progress * 100}%`,
              backgroundColor: accentColor,
            },
          ]}
        />

        {/* Thumb */}
        {trackWidth > 0 ? (
          <View
            style={[
              styles.thumb,
              {
                left: thumbLeft,
                borderColor: accentColor,
                backgroundColor: isSliding ? accentColor : "#FFFFFF",
              },
              isSliding && styles.thumbActive,
            ]}
          />
        ) : null}
      </View>

      {(minLabel || maxLabel) ? (
        <View style={styles.footerRow}>
          <Text style={styles.boundaryText}>{minLabel ?? `${min}${unit}`}</Text>
          <Text style={styles.boundaryText}>{maxLabel ?? `${max}${unit}`}</Text>
        </View>
      ) : null}
    </View>
  );
}

const THUMB_RADIUS = 10;

const styles = StyleSheet.create({
  container: {
    marginVertical: 6,
    width: "100%",
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: "#E2E8F0",
  },
  badge: {
    backgroundColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  badgeActive: {
    backgroundColor: "rgba(139,92,246,0.25)",
    borderColor: "#8B5CF6",
  },
  badgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  touchArea: {
    height: 36,
    justifyContent: "center",
    position: "relative",
  },
  trackBackground: {
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.15)",
    width: "100%",
  },
  trackFill: {
    position: "absolute",
    height: 6,
    borderRadius: 3,
    left: 0,
  },
  thumb: {
    position: "absolute",
    width: THUMB_RADIUS * 2,
    height: THUMB_RADIUS * 2,
    borderRadius: THUMB_RADIUS,
    borderWidth: 2,
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 3,
  },
  thumbActive: {
    transform: [{ scale: 1.2 }],
  },
  footerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 2,
  },
  boundaryText: {
    fontSize: 11,
    color: "rgba(255,255,255,0.45)",
  },
});
