import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, StyleSheet, Text } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { colors } from "../../theme";

export function AnimatedPlayerMessage({ children, bounce = false }: { children: string; bounce?: boolean }) {
  const value = useRef(new Animated.Value(0)).current;
  const [reducedMotion, setReducedMotion] = useState(true);
  const focused = useIsFocused();
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(result => { if (active) setReducedMotion(result); }).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReducedMotion);
    return () => { active = false; subscription.remove(); };
  }, []);
  useEffect(() => {
    value.setValue(0);
    if (reducedMotion || !focused) return;
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(value, { toValue: 1, duration: 850, useNativeDriver: true, isInteraction: false }),
      Animated.timing(value, { toValue: 0, duration: 850, useNativeDriver: true, isInteraction: false }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [focused, reducedMotion, value]);
  return <Animated.View style={{ opacity: value.interpolate({ inputRange: [0, 1], outputRange: [1, 0.6] }),
    transform: [{ translateY: bounce ? value.interpolate({ inputRange: [0, 1], outputRange: [0, -5] }) : 0 }] }}>
    <Text style={styles.text}>{children}</Text>
  </Animated.View>;
}

const styles = StyleSheet.create({ text: { color: colors.textSecondary, fontSize: 13, lineHeight: 20, textAlign: "center" } });
