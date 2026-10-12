import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, PixelRatio, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import { captureRef, releaseCapture } from 'react-native-view-shot';
import type { LyricLine } from '../../api/lyrics';
import type { MusicTrack } from '../../types/music';
import { buildLyricLink, formatLyricMoment, lyricSelection } from '../../lib/lyricSharing';
import { colors } from '../../theme';

const themes = [
  { name: 'Ember', colors: ['#552517', '#151015'] as const, accent: '#FFAE84' },
  { name: 'Midnight', colors: ['#162B4D', '#11131D'] as const, accent: '#9CCBFF' },
  { name: 'Rose', colors: ['#512137', '#18111C'] as const, accent: '#FFBCD9' },
];
type Props = { visible: boolean; track: MusicTrack; lines: LyricLine[]; initialIndex: number; onClose: () => void };

export function LyricShareSheet({ visible, track, lines, initialIndex, onClose }: Props) {
  const [selected, setSelected] = useState<number[]>([]);
  const [themeIndex, setThemeIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [artworkReady, setArtworkReady] = useState(false);
  const [artworkFailed, setArtworkFailed] = useState(false);
  const [layoutReady, setLayoutReady] = useState(false);
  const cardRef = useRef<View>(null);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(360, width - 40);
  const theme = themes[themeIndex];
  useEffect(() => {
    if (!visible) return;
    setSelected([Math.max(0, Math.min(initialIndex, lines.length - 1))]);
    setError(''); setArtworkReady(!track.image_url); setArtworkFailed(false); setLayoutReady(false);
  }, [visible, track.id, track.image_url, initialIndex, lines.length]);
  let selection: ReturnType<typeof lyricSelection> | null = null;
  try { selection = lyricSelection(lines, selected); } catch { /* Show validation on action. */ }
  const link = selection ? buildLyricLink(track.id, selection.startMS) : '';

  function choose(index: number) {
    const next = selected.includes(index) ? selected.filter(value => value !== index) : [...selected, index];
    if (next.length) {
      try { lyricSelection(lines, next); } catch (err) { setError(err instanceof Error ? err.message : 'Invalid selection.'); return; }
    }
    setSelected(next); setError('');
  }
  async function share(image: boolean) {
    if (busy) return;
    let uri: string | undefined;
    setError(''); setBusy(true);
    try {
      const excerpt = lyricSelection(lines, selected);
      const momentLink = buildLyricLink(track.id, excerpt.startMS);
      if (image) {
        if (!artworkReady || !layoutReady) throw new Error('Wait for the artwork and card to load.');
        if (!await Sharing.isAvailableAsync()) throw new Error('Image sharing is unavailable on this device. Use Share lyrics + link.');
        // Wait for the selected text and theme to finish laying out.
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile', width: 1080 / PixelRatio.get() });
        await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: `${track.song_title} · Salem-X`, UTI: 'public.png' });
      } else {
        await Share.share({ title: `${track.song_title} · Salem-X`, message: `${excerpt.text}\n\n${track.song_title} — ${track.artist_name}\nListen from ${formatLyricMoment(excerpt.startMS)}: ${momentLink}` });
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to share. Try again.'); }
    finally { if (uri) releaseCapture(uri); setBusy(false); }
  }
  return <Modal visible={visible} animationType="slide" onRequestClose={() => { if (!busy) onClose(); }}>
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={styles.header}><Text style={styles.heading}>Share a lyric</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Close lyric card" disabled={busy} onPress={onClose} style={styles.button}><Text style={styles.action}>Close</Text></Pressable></View>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.hint}>Choose up to four consecutive lines. Long-press a lyric to start here.</Text>
        <View ref={cardRef} collapsable={false} onLayout={() => setLayoutReady(true)} style={{ width: cardWidth }}>
          <LinearGradient colors={theme.colors} style={styles.card}>
            <Text style={[styles.brand, { color: theme.accent }]}>SALEM-X</Text>
            <View style={styles.track}>
              {track.image_url && !artworkFailed ? <Image key={`${track.id}:${track.image_url}`} source={{ uri: track.image_url }} style={styles.artwork}
                onLoad={() => setArtworkReady(true)} onError={() => { setArtworkFailed(true); setArtworkReady(true); }} /> :
                <View style={[styles.artwork, styles.placeholder]}><Text style={styles.mark}>♪</Text></View>}
              <View style={{ flex: 1 }}><Text style={styles.song}>{track.song_title}</Text><Text style={styles.artist}>{track.artist_name}</Text></View>
            </View>
            <Text style={[styles.quoteMark, { color: theme.accent }]}>“</Text>
            <Text style={styles.quote}>{selection?.text || 'Select your favorite lines below'}</Text>
            <View style={styles.footer}><Text style={[styles.moment, { color: theme.accent }]}>{selection ? formatLyricMoment(selection.startMS) : ''} · Listen on Salem-X</Text>
              <Text style={styles.link}>{link}</Text></View>
          </LinearGradient>
        </View>
        <View style={styles.themes}>{themes.map((item, index) => <Pressable key={item.name} accessibilityRole="button" accessibilityState={{ selected: index === themeIndex }}
          disabled={busy} onPress={() => setThemeIndex(index)} style={[styles.theme, index === themeIndex && styles.selected]}><Text style={styles.action}>{item.name}</Text></Pressable>)}</View>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" disabled={busy || !selection || !artworkReady || !layoutReady} onPress={() => void share(true)} style={[styles.primary, (busy || !selection || !artworkReady) && styles.disabled]}><Text style={styles.primaryText}>Share image</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={busy || !selection} onPress={() => void share(false)} style={styles.button}><Text style={styles.action}>Share lyrics + link</Text></Pressable>
        </View>
        {busy && <ActivityIndicator color={colors.primaryOrange} />}
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        <Text style={styles.hint}>Share lyrics + link sends a tappable website link. It can open Salem-X when installed, or show the song in a browser. Image cards include the link as text.</Text>
        {lines.map((line, index) => <Pressable key={`${line.time_ms}:${index}`} accessibilityRole="checkbox" accessibilityState={{ checked: selected.includes(index) }}
          disabled={busy} onPress={() => choose(index)} style={[styles.lyric, selected.includes(index) && styles.selected]}><Text style={styles.lyricText}>{line.text}</Text><Text style={styles.timestamp}>{formatLyricMoment(line.time_ms)}</Text></Pressable>)}
      </ScrollView>
    </View>
  </Modal>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20 },
  heading: { color: colors.textPrimary, fontSize: 22, fontWeight: '800' }, content: { alignItems: 'center', gap: 14, padding: 20 },
  hint: { color: colors.textSecondary, fontSize: 13, lineHeight: 20, width: '100%' }, card: { padding: 24, minHeight: 360 },
  brand: { fontSize: 12, fontWeight: '900', letterSpacing: 4, marginBottom: 22 }, track: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  artwork: { width: 64, height: 64, borderRadius: 12 }, placeholder: { backgroundColor: '#ffffff18', justifyContent: 'center', alignItems: 'center' }, mark: { color: '#FFFFFF', fontSize: 30 },
  song: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' }, artist: { color: '#FFFFFFB3', fontSize: 13, marginTop: 4 },
  quoteMark: { fontSize: 52, fontWeight: '900', height: 54, marginTop: 18 }, quote: { color: '#FFFFFF', fontSize: 24, fontWeight: '800', lineHeight: 33 },
  footer: { borderTopWidth: 1, borderTopColor: '#ffffff22', marginTop: 26, paddingTop: 16, gap: 8 }, moment: { fontSize: 12, fontWeight: '800' }, link: { color: '#FFFFFF99', fontSize: 10 },
  themes: { flexDirection: 'row', gap: 8 }, theme: { padding: 12, borderRadius: 20, borderWidth: 1, borderColor: colors.border }, selected: { borderColor: colors.primaryOrange, backgroundColor: '#FF5E3A18' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }, button: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  action: { color: colors.primaryOrange, fontWeight: '800' }, primary: { minHeight: 44, backgroundColor: colors.primaryOrange, borderRadius: 24, paddingHorizontal: 20, justifyContent: 'center' }, primaryText: { color: colors.background, fontWeight: '900' }, disabled: { opacity: .45 },
  error: { color: colors.error, width: '100%' }, lyric: { width: '100%', padding: 14, minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: 12, gap: 6 }, lyricText: { color: colors.textPrimary, fontSize: 15, lineHeight: 22 }, timestamp: { color: colors.textMuted, fontSize: 11 },
});
