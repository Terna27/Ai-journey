import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { getTrackLyrics, type TrackLyrics } from "../../api/lyrics";
import { APIError } from "../../api/errors";
import { AnimatedPlayerMessage } from "./AnimatedPlayerMessage";
import { colors } from "../../theme";

export function NowPlayingLyrics({ musicID, positionSeconds }: { musicID: number; positionSeconds: number }) {
  const { height: screenHeight } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const panelHeight = useRef(new Animated.Value(150)).current;
  useEffect(() => {
    // Height changes preserve the page's natural scrolling layout.
    const animation = Animated.timing(panelHeight, { toValue: expanded ? screenHeight / 2 : 150, duration: 220, useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [expanded, screenHeight, panelHeight]);
  useEffect(() => {
    let active = true;
    setLoading(true); setLyrics(null); setError(false);
    void getTrackLyrics(musicID).then(result => { if (active) setLyrics(result); }).catch(caught => {
      if (active && !(caught instanceof APIError && caught.status === 404)) setError(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [musicID, attempt]);
  const lines = lyrics?.synced_lines ?? [];
  const time = positionSeconds * 1000;
  let activeIndex = -1;
  for (let index = 0; index < lines.length; index++) {
    if (lines[index].time_ms <= time) activeIndex = index;
    else break;
  }
  if (activeIndex >= 0 && (lines[activeIndex].end_ms ?? 0) > 0 && time >= lines[activeIndex].end_ms!) activeIndex = -1;
  const plain = lyrics?.plain_lyrics?.trim();
  const content = loading ? <AnimatedPlayerMessage>Loading lyrics…</AnimatedPlayerMessage> :
    error ? <View><Text style={styles.notice}>Couldn't load lyrics. Check your connection.</Text>
      <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={styles.retry}><Text style={styles.action}>Retry</Text></Pressable></View> :
    lyrics?.lyrics_type === "INSTRUMENTAL" ? <Text style={styles.notice}>Instrumental · No sung lyrics</Text> :
    lines.length ? (expanded ? lines : lines.slice(Math.max(0, activeIndex), Math.max(0, activeIndex) + 2)).map((line, index) => {
      const actualIndex = expanded ? index : Math.max(0, activeIndex) + index;
      return <Text key={`${line.time_ms}:${actualIndex}`} style={[styles.line, actualIndex === activeIndex && styles.active]}>{line.text}</Text>;
    }) : plain ? <Text numberOfLines={expanded ? undefined : 2} style={styles.line}>{plain}</Text> :
    <AnimatedPlayerMessage>Lyrics aren't available for this song yet.</AnimatedPlayerMessage>;
  return <Animated.View style={[styles.panel, { height: panelHeight }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={expanded ? "Collapse lyrics" : "Expand lyrics"}
      accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={styles.header}>
      <Text style={styles.title}>Lyrics</Text><Text style={styles.action}>{expanded ? "Collapse ⌄" : "Expand ⌃"}</Text>
    </Pressable>
    {expanded ? <ScrollView nestedScrollEnabled contentContainerStyle={styles.body}>{content}</ScrollView> :
      <Pressable accessibilityRole="button" accessibilityLabel="Expand lyrics" onPress={() => setExpanded(true)} style={styles.preview}>{content}</Pressable>}
  </Animated.View>;
}

const styles = StyleSheet.create({
  panel: { marginTop: 20, backgroundColor: colors.surfaceElevated, borderRadius: 20, borderWidth: 1, borderColor: colors.border, overflow: "hidden" },
  header: { minHeight: 48, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: colors.textPrimary, fontSize: 18, fontWeight: "800" },
  action: { color: colors.primaryOrange, fontSize: 12, fontWeight: "800" },
  body: { paddingHorizontal: 16, paddingBottom: 18, gap: 12 },
  preview: { flex: 1, paddingHorizontal: 16, paddingBottom: 14, justifyContent: "center", overflow: "hidden" },
  line: { color: colors.textSecondary, fontSize: 17, fontWeight: "600", lineHeight: 26 },
  active: { color: colors.primaryOrange, fontWeight: "800" },
  notice: { color: colors.textSecondary, fontSize: 13, textAlign: "center" },
  retry: { minHeight: 44, alignItems: "center", justifyContent: "center" },
});
