import { useRef, useState } from "react";
import { ActivityIndicator, Animated, Linking, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { Artwork } from "../../components/music/Artwork";
import { NowPlayingArtist } from "../../components/playback/NowPlayingArtist";
import { NowPlayingLyrics } from "../../components/playback/NowPlayingLyrics";
import { AnimatedPlayerMessage } from "../../components/playback/AnimatedPlayerMessage";
import { usePlayback } from "../../context/PlaybackContext";
import { useAuth } from "../../context/AuthContext";
import { useLikedMusic } from "../../hooks/useLikedMusic";
import type { RootStackParamList } from "../../navigation/types";
import { colors } from "../../theme";
import { useScreenTopSpacing } from "../../components/layout/Screen";
import { formatDisplayLabel } from "../../utils/displayLabels";
import { formatRemainingAdTime } from "../../utils/musicAudioAds";
import { buildCreateReelTrackParams } from "../../utils/reelAudioSelection";

function formatTime(seconds: number) {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

export function NowPlayingScreen() {
  const insets = useSafeAreaInsets();
  const topPadding = useScreenTopSpacing();
  const { width } = useWindowDimensions();
  const playback = usePlayback();
  const { currentTrack, currentPodcast, currentEpisode, playableKind, activeAd, source, isPlaying, isBuffering,
    playbackError, positionSeconds, durationSeconds, progress, hasPrevious, hasNext, togglePlayPause,
    previous, next, seek, retry, shuffleEnabled, repeatMode, toggleShuffle, cycleRepeatMode } = playback;
  const { user, status } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const liked = useLikedMusic(status === "authenticated");
  const [saveBusy, setSaveBusy] = useState(false);
  const [saveError, setSaveError] = useState("");
  const seekWidth = useRef(1);
  const scrollY = useRef(new Animated.Value(0)).current;
  const isAd = Boolean(activeAd);
  const podcast = !isAd && playableKind === "podcast";
  const audius = !isAd && !podcast ? currentTrack?.audius : undefined;
  const artistID = !isAd && !podcast ? currentTrack?.artist_id : null;
  const artworkSize = Math.max(120, Math.min(width - 40, 430));
  const title = isAd
    ? (activeAd?.ad.name || "Sponsored Audio")
    : podcast
      ? currentEpisode?.title
      : currentTrack?.song_title;
  const subtitle = isAd
    ? (activeAd?.ad.advertiser_name || "Salem-X Sponsor")
    : podcast
      ? currentPodcast?.title
      : currentTrack?.artist_name;
  const artworkURL = isAd
    ? null
    : podcast
      ? currentEpisode?.artwork_url || currentPodcast?.artwork_url
      : currentTrack?.image_url;
  const remainingLabel = isAd
    ? activeAd?.isLoading
      ? "Loading…"
      : `-${formatRemainingAdTime(activeAd?.remainingSeconds ?? 0)}`
    : formatTime(durationSeconds);
  const createReelWithSong = () => {
    if (!currentTrack || isAd || podcast || audius) return;
    if (status !== "authenticated") {
      navigation.navigate("LoginGate", {
        message: "Sign in to create a Reel with this song.",
      });
      return;
    }
    playback.pause();
    navigation.navigate("CreateReel", buildCreateReelTrackParams(currentTrack));
  };
    const saveTrack = async () => {
    if (!currentTrack || saveBusy || audius) return;
    if (status !== "authenticated") { navigation.navigate("LoginGate", { message: "Sign in to save songs." }); return; }
    setSaveBusy(true); setSaveError("");
    try { if (liked.isLiked(currentTrack.id)) await liked.unlike(currentTrack.id); else await liked.like(currentTrack.id); }
    catch { setSaveError("Couldn't update liked songs. Please try again."); }
    finally { setSaveBusy(false); }
  };
  if (!currentTrack && !currentEpisode && !activeAd) return <View style={styles.empty}>
    <Text style={styles.title}>Nothing playing</Text><Text style={styles.subtitle}>Choose a song or podcast to start.</Text>
  </View>;

  return <Animated.ScrollView style={styles.screen} showsVerticalScrollIndicator={false}
    contentContainerStyle={[styles.content, { paddingTop: topPadding, paddingBottom: insets.bottom + 32 }]} scrollEventThrottle={16}
    onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}>
    <LinearGradient pointerEvents="none" colors={["rgba(129,140,248,0.18)", "rgba(11,11,13,0)"]}
      style={styles.backdrop} />
    <Text numberOfLines={1} style={styles.source}>
      {isAd
        ? `ADVERTISEMENT${activeAd?.isLoading ? "" : ` · ${formatRemainingAdTime(activeAd?.remainingSeconds ?? 0)} LEFT`}`
        : `PLAYING FROM ${formatDisplayLabel(source?.title) || (podcast ? "PODCASTS" : "SALEM-X")}`}
    </Text>
    <Animated.View style={[styles.artwork, { transform: [{ scale: scrollY.interpolate({ inputRange: [0, 300], outputRange: [1, 0.94], extrapolate: "clamp" }) }] }]}>
      <Artwork uri={artworkURL} label={title || "Now playing"} size={artworkSize} radiusValue={20} />
    </Animated.View>
    <View style={styles.titleRow}>
      <View style={styles.copy}>
        {isAd ? (
          <View style={styles.adPill}>
            <Text style={styles.adPillText}>Advertisement</Text>
          </View>
        ) : null}
        <Text numberOfLines={2} style={styles.title}>{title}</Text>
        <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text>
      </View>
      {!isAd && !podcast && !audius && currentTrack && <Pressable accessibilityRole="button" accessibilityLabel={liked.isLiked(currentTrack.id) ? "Remove from liked songs" : "Save to liked songs"}
        disabled={saveBusy || liked.loading} onPress={() => void saveTrack()} style={styles.control}>
        <Text style={[styles.icon, liked.isLiked(currentTrack.id) && styles.active]}>{liked.isLiked(currentTrack.id) ? "✓" : "+"}</Text>
      </Pressable>}
    </View>
    {!isAd && !podcast && !audius && (saveError || liked.error) ? <Text style={styles.error}>{saveError || liked.error}</Text> : null}
    {audius && (
      <View style={styles.attribution}>
        <Text style={styles.caption}>{audius.copyrightNotice}</Text>
        <Pressable
          accessibilityRole="link"
          style={styles.attributionLink}
          onPress={() => void Linking.openURL(audius.trackURL).catch(() => {})}
        >
          <Text style={styles.active}>Listen on Audius</Text>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          style={styles.attributionLink}
          onPress={() => void Linking.openURL("https://openaudiofoundation.org/open-music-license.pdf").catch(() => {})}
        >
          <Text style={styles.caption}>Audius Open Music License</Text>
        </Pressable>
      </View>
    )}
    {playbackError ? <Pressable accessibilityRole="button" onPress={retry} style={styles.errorBox}>
      <Text style={styles.error}>{playbackError} · Tap to retry</Text>
    </Pressable> : null}
    <Pressable accessibilityRole="adjustable" accessibilityLabel="Playback position"
      accessibilityValue={{ min: 0, max: Math.round(durationSeconds), now: Math.round(positionSeconds), text: formatTime(positionSeconds) }}
      accessibilityActions={isAd ? [] : [{ name: "increment", label: "Forward ten seconds" }, { name: "decrement", label: "Back ten seconds" }]}
      onAccessibilityAction={event => { if (!isAd) void seek(Math.max(0, Math.min(durationSeconds, positionSeconds + (event.nativeEvent.actionName === "increment" ? 10 : -10)))); }}
      disabled={isAd || durationSeconds <= 0}
      onLayout={event => { seekWidth.current = event.nativeEvent.layout.width; }}
      onPress={event => { if (!isAd) void seek(durationSeconds * Math.max(0, Math.min(1, event.nativeEvent.locationX / seekWidth.current))); }}
      style={styles.seekArea}>
      <View pointerEvents="none" style={styles.rail}><View style={[styles.fill, { width: `${Math.max(0, Math.min(1, progress)) * 100}%` }]} /></View>
    </Pressable>
    <View style={styles.times}><Text style={styles.time}>{formatTime(positionSeconds)}</Text><Text style={styles.time}>{remainingLabel}</Text></View>
    <View style={styles.controls}>
      <Pressable accessibilityRole="button" accessibilityLabel={shuffleEnabled ? "Turn shuffle off" : "Turn shuffle on"} accessibilityState={{ selected: shuffleEnabled }}
        disabled={isAd} onPress={toggleShuffle} style={[styles.control, isAd && styles.disabled]}><Text style={[styles.mode, shuffleEnabled && styles.active]}>⤨</Text><Text style={[styles.caption, shuffleEnabled && styles.active]}>Shuffle</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={podcast ? "Previous episode" : "Previous song"} disabled={!hasPrevious} onPress={previous}
        style={[styles.control, !hasPrevious && styles.disabled]}><Text style={styles.icon}>|◀</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={isPlaying ? "Pause" : "Play"} disabled={isBuffering || !!playbackError}
        onPress={togglePlayPause} style={styles.play}>{isBuffering ? <ActivityIndicator color="#312E81" /> : <Text style={styles.playIcon}>{isPlaying ? "Ⅱ" : "▶"}</Text>}</Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={podcast ? "Next episode" : "Next song"} disabled={!hasNext} onPress={next}
        style={[styles.control, !hasNext && styles.disabled]}><Text style={styles.icon}>▶|</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Repeat ${repeatMode}. Tap to change.`} accessibilityState={{ selected: repeatMode !== "off" }}
        disabled={isAd} onPress={cycleRepeatMode} style={[styles.control, isAd && styles.disabled]}><Text style={[styles.mode, repeatMode !== "off" && styles.active]}>{repeatMode === "one" ? "↻¹" : "↻"}</Text><Text style={[styles.caption, repeatMode !== "off" && styles.active]}>{repeatMode === "off" ? "Repeat" : repeatMode === "all" ? "All" : "One"}</Text></Pressable>
    </View>
    {!isAd && !podcast && !audius && currentTrack ? (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Create Reel with this song"
        onPress={createReelWithSong}
        style={({ pressed }) => [
          styles.createReelButton,
          pressed && styles.createReelButtonPressed,
        ]}
      >
        <Ionicons name="film-outline" size={18} color={colors.primaryOrange} />
        <Text style={styles.createReelButtonText}>Create Reel with this song</Text>
      </Pressable>
    ) : null}
    {podcast && <View style={styles.times}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back ten seconds" style={styles.control} onPress={() => void seek(Math.max(0, positionSeconds - 10))}><Text style={styles.subtitle}>−10s</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="Forward ten seconds" style={styles.control} onPress={() => void seek(Math.min(durationSeconds, positionSeconds + 10))}><Text style={styles.subtitle}>+10s</Text></Pressable>
    </View>}
    {!isAd && !podcast && !audius && currentTrack ? <>
      <View style={styles.hint}><AnimatedPlayerMessage bounce>⌃  Swipe up for lyrics, the artist and more songs</AnimatedPlayerMessage></View>
      <NowPlayingLyrics key={currentTrack.id} musicID={currentTrack.id} positionSeconds={positionSeconds} onSeek={seek} track={currentTrack} />
    </> : null}
    {artistID ? <>
      <NowPlayingArtist key={`${artistID}:${user?.id ?? "guest"}`} artistID={artistID} />
    </> : !isAd && !podcast && !audius ? <Text style={styles.hint}>Artist details aren't linked to this song yet.</Text> : null}
    {!isAd && !podcast && !audius && currentTrack && <View style={styles.radioBox}>
      <View style={styles.times}>
        <Pressable accessibilityRole="button" disabled={playback.radioBusy} onPress={() => void playback.startRadio()} style={styles.radioButton}><Text style={styles.active}>{playback.radioBusy ? 'Loading radio…' : 'Start song radio'}</Text></Pressable>
        <Pressable accessibilityRole="switch" accessibilityLabel="Continue with related songs when the queue ends" accessibilityState={{ checked: playback.autoplayEnabled }} onPress={playback.toggleAutoplay} style={styles.radioButton}><Text style={playback.autoplayEnabled ? styles.active : styles.subtitle}>Autoplay {playback.autoplayEnabled ? 'On' : 'Off'}</Text></Pressable>
      </View>
      <View style={{paddingVertical:12,gap:8}}><Text style={styles.active}>Sleep timer · {playback.sleepMode==='off'?'Off':playback.sleepMode==='end'?'When this song ends':`${Math.floor((playback.sleepRemainingSeconds??0)/60)}:${String((playback.sleepRemainingSeconds??0)%60).padStart(2,'0')} remaining`}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{[5,10,15,30,45,60,90].map(minutes=><Pressable key={minutes} accessibilityRole="button" disabled={playback.partyMode} onPress={()=>playback.setSleepTimer(minutes)} style={{backgroundColor:"rgba(129,140,248,0.12)",padding:10,minHeight:44,borderWidth:0,borderColor:"transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,borderRadius:10}}><Text style={styles.active}>{minutes} min</Text></Pressable>)}<Pressable accessibilityRole="button" disabled={playback.partyMode} onPress={()=>playback.setSleepTimer('end')} style={{backgroundColor:"rgba(129,140,248,0.12)",padding:10,minHeight:44,borderWidth:0,borderColor:"transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,borderRadius:10}}><Text style={styles.active}>When this song ends</Text></Pressable>{playback.sleepMode!=='off'&&<Pressable accessibilityRole="button" onPress={()=>playback.setSleepTimer(null)} style={styles.radioButton}><Text style={styles.subtitle}>Cancel timer</Text></Pressable>}</View><Text style={styles.caption}>{playback.partyMode?'Leave the listening party to use a personal sleep timer.':'When this song ends overrides repeat, autoplay and crossfade. Skipping to another song cancels that option.'}</Text><Text style={styles.caption}>Minute timers may be delayed if Android suspends the app in the background.</Text></View>
      <View style={{paddingVertical:12,gap:8}}><Text style={styles.active}>Crossfade · {playback.crossfadeSeconds===0?'Off':`${playback.crossfadeSeconds} seconds`}{playback.crossfadeActive?' · Blending songs':''}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{[0,2,4,6,8,12].map(seconds=><Pressable key={seconds} accessibilityRole="radio" accessibilityLabel={seconds===0?'Crossfade off':`Crossfade ${seconds} seconds`} accessibilityState={{selected:playback.crossfadeSeconds===seconds}} onPress={()=>playback.setCrossfadeSeconds(seconds)} style={{backgroundColor:"rgba(129,140,248,0.12)",padding:10,minHeight:44,borderWidth:0,borderColor:"transparent",shadowColor:"#000",shadowOffset:{width:0,height:3},shadowOpacity:0.24,shadowRadius:6,elevation:4,borderRadius:10}}><Text style={playback.crossfadeSeconds===seconds?styles.active:styles.subtitle}>{seconds===0?'Off':`${seconds}s`}</Text></Pressable>)}</View><Text style={styles.caption}>Blends queued songs while the app is active. Podcasts, repeat-one and listening parties use normal transitions. If the next song is not ready, playback continues normally.</Text></View>
      <View style={{paddingVertical:12,gap:8}}><Text style={styles.active}>Music quality · {playback.musicQuality==='data_saver'?'Data Saver':'Standard'}</Text><View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>{([{value:'standard',label:'Standard'},{value:'data_saver',label:'Data Saver'}] as const).map(option=>{const selected=playback.musicQuality===option.value;return <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={`Music quality ${option.label}`} accessibilityState={{checked:selected,selected}} onPress={()=>playback.setMusicQuality(option.value)} style={{backgroundColor:"rgba(129,140,248,0.12)",padding:10,minHeight:44,borderWidth:0,borderColor:"transparent",shadowColor:"#000",shadowOffset:{width:0,height:3},shadowOpacity:0.24,shadowRadius:6,elevation:4,borderRadius:10}}><Text style={selected?styles.active:styles.subtitle}>{option.label}</Text></Pressable>;})}</View><Text style={styles.caption}>Applies from the next track so the current song keeps playing. Songs without a smaller version use Standard.</Text></View>
      <Text style={styles.caption}>Related music continues when the queue ends. Repeat takes priority.</Text>
      {playback.radioError && <><Text accessibilityRole="alert" style={styles.error}>{playback.radioError}</Text><Pressable accessibilityRole="button" disabled={playback.radioBusy} onPress={() => void playback.retryRadio()} style={styles.radioButton}><Text style={styles.active}>Retry radio</Text></Pressable></>}
    </View>}
  </Animated.ScrollView>;
}

const styles = StyleSheet.create({
  attribution: { marginTop: 8 },
  attributionLink: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  radioBox: { marginTop: 20, padding: 14, borderRadius: 10, backgroundColor: "transparent", borderWidth: 0, borderColor: "transparent" },
  radioButton: { backgroundColor: "rgba(129,140,248,0.12)", borderWidth: 0, borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4, borderRadius: 10, margin: 3, minHeight: 44, paddingHorizontal: 10, justifyContent: "center" },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, width: "100%", maxWidth: 500, alignSelf: "center", paddingHorizontal: 20 },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, height: 600 },
  empty: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.background, padding: 24 },
  source: { color: colors.textSecondary, textAlign: "center", fontSize: 10, fontWeight: "800", letterSpacing: 1, marginBottom: 20 },
  artwork: { alignSelf: "center", marginBottom: 24, shadowColor: "#000", shadowOffset: { width: 0, height: 16 }, shadowOpacity: 0.4, shadowRadius: 20, elevation: 8 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  copy: { flex: 1 }, title: { color: "#FFF", fontSize: 24, lineHeight: 30, fontWeight: "800" },
  adPill: { alignSelf: "flex-start", marginBottom: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: "rgba(129,140,248,0.20)" },
  adPillText: { color: colors.primaryOrange, fontSize: 10, fontWeight: "900", letterSpacing: 0.4 },
  subtitle: { color: colors.textSecondary, fontSize: 15, marginTop: 5 },
  seekArea: { backgroundColor: "rgba(129,140,248,0.12)", borderWidth: 0, borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4, borderRadius: 10, paddingHorizontal: 10, height: 44, justifyContent: "center", marginTop: 12 },
  rail: { height: 4, backgroundColor: "rgba(255,255,255,0.22)", borderRadius: 10, overflow: "hidden" },
  fill: { height: 4, backgroundColor: colors.primaryOrange, borderRadius: 10 },
  times: { flexDirection: "row", justifyContent: "space-between" },
  time: { color: colors.textSecondary, fontSize: 11, fontVariant: ["tabular-nums"] },
  controls: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 18 },
  control: { backgroundColor: "rgba(129,140,248,0.12)", borderWidth: 0, borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4, borderRadius: 10, minWidth: 44, minHeight: 48, alignItems: "center", justifyContent: "center" },
  icon: { fontSize: 24, color: "#FFF", fontWeight: "800" },
  mode: { fontSize: 27, color: colors.textSecondary }, caption: { fontSize: 9, color: colors.textSecondary },
  active: { color: colors.primaryOrange }, disabled: { opacity: 0.3 },
  play: { width: 70, height: 70, borderRadius: 35, backgroundColor: colors.primaryOrange, alignItems: "center", justifyContent: "center" },
  playIcon: { fontSize: 30, color: "#312E81", fontWeight: "900" },
  hint: { color: colors.textSecondary, textAlign: "center", fontSize: 12, marginTop: 24, paddingVertical: 12 },
  error: { color: colors.error, fontSize: 12, marginTop: 8 },
  errorBox: { backgroundColor: "rgba(129,140,248,0.12)", borderWidth: 0, borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  createReelButton: {
    marginTop: 16,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "rgba(129,140,248,0.14)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    alignSelf: "center",
  },
  createReelButtonPressed: { opacity: 0.78 },
  createReelButtonText: { color: colors.primaryOrange, fontSize: 14, fontWeight: "800" },
});
