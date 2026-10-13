import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { getTrackLyrics, type TrackLyrics } from "../../api/lyrics";
import { APIError } from "../../api/errors";
import { activeLyricIndex, wordTimingState } from "../../lib/lyricsTiming";
import { AnimatedPlayerMessage } from "./AnimatedPlayerMessage";
import type { MusicTrack } from "../../types/music";
import { LyricShareSheet } from "./LyricShareSheet";
import { colors } from "../../theme";

type Props = { musicID: number; positionSeconds: number; track?: MusicTrack; onSeek?: (seconds: number) => Promise<void> | void };

export function NowPlayingLyrics({ musicID, positionSeconds, onSeek, track }: Props) {
  const { height: screenHeight } = useWindowDimensions();
  const [shareIndex, setShareIndex] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [lyrics, setLyrics] = useState<TrackLyrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [seekError, setSeekError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [following, setFollowing] = useState(true);
  const panelHeight = useRef(new Animated.Value(150)).current;
  const scrollRef = useRef<ScrollView>(null);
  const lineOffsets = useRef<Record<number, number>>({});
  const activeIndexRef = useRef(-1);
  const followingRef = useRef(true);
  const viewportHeight = useRef(200);
  const followTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearFollowTimer = () => { if (followTimer.current !== null) { clearTimeout(followTimer.current); followTimer.current = null; } };
  const resumeFollowingSoon = () => { clearFollowTimer(); followTimer.current = setTimeout(() => { followTimer.current = null; setFollowing(true); }, 2500); };
  useEffect(() => () => clearFollowTimer(), []);

  useEffect(() => {
    const animation = Animated.timing(panelHeight, { toValue: expanded ? screenHeight / 2 : 150, duration: 220, useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [expanded, screenHeight, panelHeight]);
  useEffect(() => {
    let active = true;
    setLoading(true); setLyrics(null); setError(false); setSeekError(false);
    clearFollowTimer(); lineOffsets.current = {}; followingRef.current = true; setFollowing(true);
    void getTrackLyrics(musicID).then(result => { if (active) setLyrics(result); }).catch(caught => {
      if (active && !(caught instanceof APIError && caught.status === 404)) setError(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [musicID, attempt]);

  const lines = lyrics?.synced_lines ?? [];
  const time = Math.max(0, positionSeconds * 1000);
  const activeIndex = activeLyricIndex(lines, time);
  activeIndexRef.current = activeIndex;
  followingRef.current = following;
  const scrollToCurrent = () => {
    const y = lineOffsets.current[activeIndexRef.current];
    if (y !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, y - viewportHeight.current / 3), animated: true });
  };
  useEffect(() => {
    if (!expanded || !following || activeIndex < 0) return;
    const frame = requestAnimationFrame(scrollToCurrent);
    return () => cancelAnimationFrame(frame);
  }, [activeIndex, expanded, following]);

  async function seekTo(seconds: number) {
    if (!onSeek) return;
    setSeekError(false);
    try { await onSeek(seconds); setFollowing(true); }
    catch { setSeekError(true); }
  }
  const plain = lyrics?.plain_lyrics?.trim();
  // Between vocal lines, show the next lyric rather than jumping to line one.
  const nextIndex = lines.findIndex(line => line.time_ms > time);
  const previewStart = activeIndex >= 0 ? activeIndex : nextIndex >= 0 ? nextIndex : Math.max(0, lines.length - 1);
  const visibleLines = expanded ? lines : lines.slice(previewStart, previewStart + 2);
  const content = loading ? <AnimatedPlayerMessage>Loading lyrics…</AnimatedPlayerMessage> :
    error ? <View><Text style={styles.notice}>Couldn't load lyrics. Check your connection.</Text>
      <Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={styles.retry}><Text style={styles.action}>Retry</Text></Pressable></View> :
    lyrics?.lyrics_type === "INSTRUMENTAL" ? <Text style={styles.notice}>Instrumental · No sung lyrics</Text> :
    lines.length ? visibleLines.map((line, index) => {
      const actualIndex = expanded ? index : previewStart + index;
      const isActive = actualIndex === activeIndex;
      const text = <Text style={[styles.line, isActive && styles.active]}>
        {line.words?.length ? line.words.map((word, wordIndex) => {
          const state = wordTimingState(word.start_ms, word.end_ms, time);
          return <Text key={wordIndex} style={[styles.word, state === 'past' && styles.pastWord, isActive && state === 'active' && styles.activeWord, isActive && styles.currentLineWord]}>
            {wordIndex > 0 ? ' ' : ''}{word.text}
          </Text>;
        }) : line.text}
      </Text>;
      if (!expanded) return <View key={actualIndex}>{text}</View>;
      return <Pressable key={actualIndex} accessibilityRole="button" accessibilityLabel={`Play from: ${line.text}`}
        disabled={!onSeek && !track} onLongPress={() => { if (track) setShareIndex(actualIndex); }} onPress={() => void seekTo(line.time_ms / 1000)}
        onLayout={event => {
          lineOffsets.current[actualIndex] = event.nativeEvent.layout.y;
          if (actualIndex === activeIndexRef.current && followingRef.current) scrollToCurrent();
        }} style={styles.lineTouch}>{text}</Pressable>;
    }) : plain ? <Text numberOfLines={expanded ? undefined : 2} style={styles.line}>{plain}</Text> :
    <AnimatedPlayerMessage>Lyrics aren't available for this song yet.</AnimatedPlayerMessage>;
  return <Animated.View style={[styles.panel, { height: panelHeight }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={expanded ? "Collapse lyrics" : "Expand lyrics"}
      accessibilityState={{ expanded }} onPress={() => { setExpanded(value => !value); setFollowing(true); }} style={styles.header}>
      <Text style={styles.title}>Lyrics</Text><Text style={styles.action}>{expanded ? "Collapse ⌄" : "Expand ⌃"}</Text>
    </Pressable>
    {track && lines.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Create a lyric card" onPress={() => setShareIndex(Math.max(0, activeIndex))} style={styles.follow}><Text style={styles.action}>Share a lyric ↗</Text></Pressable>}
    {track && shareIndex !== null && <LyricShareSheet visible track={track} lines={lines} initialIndex={shareIndex} onClose={() => setShareIndex(null)} />}
    {expanded && !following && <Pressable accessibilityRole="button" accessibilityLabel="Follow current lyrics" onPress={() => setFollowing(true)} style={styles.follow}><Text style={styles.action}>Follow lyrics</Text></Pressable>}
    {seekError && <Text accessibilityRole="alert" style={styles.notice}>Couldn't seek. Try again.</Text>}
    {expanded ? <ScrollView ref={scrollRef} nestedScrollEnabled contentContainerStyle={styles.body}
      onLayout={event => { viewportHeight.current = event.nativeEvent.layout.height; if (followingRef.current) scrollToCurrent(); }}
      style={{flex: 1, minHeight: 0}}
      onContentSizeChange={() => { if (followingRef.current) scrollToCurrent(); }}
      onScrollBeginDrag={() => { clearFollowTimer(); setFollowing(false); }}
      onScrollEndDrag={resumeFollowingSoon}
      onMomentumScrollBegin={clearFollowTimer}
      onMomentumScrollEnd={resumeFollowingSoon}>{content}</ScrollView> :
      <Pressable accessibilityRole="button" accessibilityLabel="Expand lyrics" onPress={() => setExpanded(true)} style={styles.preview}>{content}</Pressable>}
  </Animated.View>;
}

const styles = StyleSheet.create({
  panel: { marginTop: 20, backgroundColor: colors.surfaceElevated, borderRadius: 10, borderWidth: 0, borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4, overflow: "hidden" },
  header: { backgroundColor: "rgba(129,140,248,0.12)", borderWidth: 0, borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4, borderRadius: 10, margin: 8, minHeight: 48, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: colors.textPrimary, fontSize: 18, fontWeight: "800" },
  action: { color: colors.primaryOrange, fontSize: 12, fontWeight: "800" },
  body: { paddingHorizontal: 16, paddingBottom: 80, gap: 12 },
  preview: { flex: 1, paddingHorizontal: 16, paddingBottom: 14, justifyContent: "center", overflow: "hidden" },
  lineTouch: { minHeight: 44, justifyContent: "center" },
  line: { color: colors.textSecondary, fontSize: 17, fontWeight: "600", lineHeight: 26 },
  active: { color: "#818CF8", fontWeight: "800" },
  currentLineWord: { color: "#818CF8" },
  word: { color: colors.textSecondary },
  pastWord: { color: colors.textPrimary },
  activeWord: { color: colors.primaryOrange, fontWeight: "900", textDecorationLine: "underline" },
  follow: { backgroundColor: "rgba(129,140,248,0.12)", borderWidth: 0, borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4, borderRadius: 10, margin: 8, alignSelf: "flex-end", paddingHorizontal: 16, minHeight: 36, justifyContent: "center" },
  notice: { color: colors.textSecondary, fontSize: 13, textAlign: "center" },
  retry: { backgroundColor: "rgba(129,140,248,0.12)", borderWidth: 0, borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4, borderRadius: 10, margin: 8, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
