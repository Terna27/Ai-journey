import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { AppStackParamList } from '../../navigation/AppNavigator';
import { getMusicByID } from '../../api/music';
import type { MusicTrack } from '../../types/music';
import { useAuth } from '../../context/AuthContext';
import { usePlayback } from '../../context/PlaybackContext';
import { Artwork } from '../../components/music/Artwork';
import { parseSharedMoment, formatLyricMoment } from '../../lib/lyricSharing';
import { colors } from '../../theme';
import { useScreenTopSpacing } from '../../components/layout/Screen';

export const PENDING_SHARED_MOMENT = '@salemx:pending-shared-moment';
export function SharedTrackScreen({ route, navigation }: NativeStackScreenProps<AppStackParamList, 'SharedTrack'>) {
  const topPadding = useScreenTopSpacing();
  const [track, setTrack] = useState<MusicTrack | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const { status } = useAuth();
  const { play } = usePlayback();
  let moment: ReturnType<typeof parseSharedMoment> | null = null;
  try { moment = parseSharedMoment(route.params.musicID, route.params.t); } catch { /* Show invalid-link state. */ }
  const musicID = moment?.musicID;
  useEffect(() => {
    let active = true;
    setTrack(null); setError(''); setLoading(true);
    if (!musicID) { setLoading(false); return; }
    void getMusicByID(musicID).then(value => { if (active) setTrack(value); })
      .catch(() => { if (active) setError('This song could not be loaded. It may be unavailable, or your connection needs checking.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [musicID, attempt]);
  async function listen() {
    if (!moment) return;
    if (status !== 'authenticated') {
      try {
        await AsyncStorage.setItem(PENDING_SHARED_MOMENT, JSON.stringify({ musicID: moment.musicID, t: moment.seconds }));
        navigation.navigate('Auth');
      } catch { setError('Could not save the shared moment. Please try again.'); }
      return;
    }
    if (!track) return;
    try {
      play({ track, queue: [track], startIndex: 0, source: { type: 'library', title: 'Shared lyric' }, startPositionSeconds: moment.seconds });
      navigation.navigate('Root');
    } catch { setError('Unable to start this song. Try again.'); }
  }
  return <View style={[styles.screen, { paddingTop: Math.max(24, topPadding) }]}>
    <Text style={styles.brand}>SALEM-X · SHARED LYRIC</Text>
    {!moment ? <Text style={styles.notice}>This song link is invalid.</Text> : <>
      {loading && <ActivityIndicator color={colors.primaryOrange} />}
      {track && <><Artwork uri={track.image_url} label={track.song_title} size={220} /><Text style={styles.title}>{track.song_title}</Text><Text style={styles.notice}>{track.artist_name}</Text></>}
      <Text style={styles.notice}>Listen from {formatLyricMoment(moment.seconds * 1000)}</Text>
      <Pressable accessibilityRole="button" onPress={() => void listen()} disabled={status === 'authenticated' && !track} style={styles.button}>
        <Text style={styles.buttonText}>{status === 'authenticated' ? 'Play this moment' : 'Sign in to listen'}</Text>
      </Pressable>
      {error && <><Text accessibilityRole="alert" style={styles.notice}>{error}</Text><Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={styles.retry}><Text style={styles.link}>Retry</Text></Pressable></>}
    </>}
    <Pressable accessibilityRole="button" onPress={() => navigation.navigate(status === 'authenticated' ? 'Root' : 'Auth')} style={styles.retry}><Text style={styles.link}>Go to Salem-X</Text></Pressable>
  </View>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24 },
  brand: { color: colors.primaryOrange, fontSize: 12, fontWeight: '800', letterSpacing: 2 }, title: { color: colors.textPrimary, fontSize: 24, fontWeight: '800', textAlign: 'center' },
  notice: { color: colors.textSecondary, fontSize: 15, textAlign: 'center', lineHeight: 22 }, button: { minHeight: 48, paddingHorizontal: 24, justifyContent: 'center', borderRadius: 10, backgroundColor: colors.primaryOrange },
  buttonText: { color: colors.background, fontWeight: '900' }, retry: { minHeight: 44, justifyContent: 'center' }, link: { color: colors.primaryOrange, fontWeight: '800' },
});
