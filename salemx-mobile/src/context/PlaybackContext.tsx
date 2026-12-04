import { AppState } from 'react-native';
import { crossfadeGains, crossfadeDuration, validCrossfadeSeconds } from '../utils/crossfade';
import type { AudioPlayer } from 'expo-audio';
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { fetchAdDelivery, recordAdEvent } from "../api/ads";
import { getSongRadio } from "../api/radio";
import { radioCandidates, rememberRadioTracks } from "../utils/radioQueue";
import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  completePlaybackSession,
  createPlaybackSession,
  updatePlaybackProgress,
} from "../api/playback";
import {
  completePodcastPlaybackSession,
  createPodcastPlaybackSession,
  updatePodcastPlaybackProgress,
} from "../api/podcasts";
import type { UpdatePlaybackProgressInput } from "../api/playback";

import type { AdDeliveryItem } from "../types/ads";
import type { MusicTrack } from "../types/music";
import type {
  Podcast,
  PodcastEpisode,
  PodcastQueueItem,
} from "../types/podcast";
import type { PlaybackRequest, PlaybackSource } from "../types/playback";
import { useAuth } from "./AuthContext";
import { usePremium } from "./PremiumContext";
import {
  type ActiveAdDisplayState,
  canCountNaturalTrackCompletion,
  computeAdTiming,
  evaluateTrackCompletionTransition,
  isEligibleForMusicAudioAd,
  isSeekConsideredEndSkip,
  MUSIC_AD_FETCH_TIMEOUT_MS,
  MUSIC_AD_IMPRESSION_MIN_MS,
  MUSIC_AD_LOAD_TIMEOUT_MS,
  MUSIC_AUDIO_AD_PLACEMENT,
  selectEligibleAudioAdCreative,
  shouldYieldCrossfadeForAdBreak,
  TRACKS_PER_AUDIO_AD,
} from "../utils/musicAudioAds";
import {
  DEFAULT_MUSIC_QUALITY,
  MUSIC_QUALITY_STORAGE_KEY,
  type MusicQuality,
  normalizeMusicQuality,
  recordDataSaverFailure,
  type SelectedMusicStream,
  selectMusicStream,
} from "../utils/musicQuality";
import {
  adjacentQueueIndex,
  buildQueueOrder,
  type RepeatMode,
} from "../utils/queueOrder";

export type PartyPlaybackTarget = { id: string; queue: MusicTrack[]; index: number; positionSeconds: number; playing: boolean };
type PlaybackContextValue = {
  upcomingQueue: {track: MusicTrack; index: number}[];
  enqueueTrack: (track: MusicTrack, next?: boolean) => void;
  removeQueuedTrack: (index: number) => void;
  clearUpcomingQueue: () => void;
  moveQueuedTrack: (index: number, direction: -1 | 1) => void;
  moveQueuedTrackTo: (index: number, upcomingPosition: number) => void;
  playQueuedTrack: (index: number) => void;
 sleepMode:"off"|"minutes"|"end";sleepRemainingSeconds:number|null;setSleepTimer:(value:number|"end"|null)=>void;
 crossfadeSeconds:number;crossfadeActive:boolean;setCrossfadeSeconds:(seconds:number)=>void;
 musicQuality: MusicQuality;
 setMusicQuality: (quality: MusicQuality) => void;
  audioPlayer: AudioPlayer;
  partyMode: boolean;
  didJustFinish: boolean;
  enterParty: () => void;
  exitParty: () => void;
  suspendParty: () => void;
  syncParty: (target: PartyPlaybackTarget) => Promise<void>;
  autoplayEnabled: boolean;
  radioBusy: boolean;
  radioError: string | null;
  toggleAutoplay: () => void;
  startRadio: () => Promise<void>;
  retryRadio: () => Promise<void>;
  currentTrack: MusicTrack | null;
  currentPodcast: Podcast | null;
  currentEpisode: PodcastEpisode | null;
  playableKind: "music" | "podcast" | null;
  activeAd: ActiveAdDisplayState | null;
  queue: MusicTrack[];
  currentIndex: number;
  source: PlaybackSource | null;

  isLoaded: boolean;
  isPlaying: boolean;
  isBuffering: boolean;
  playbackError: string | null;
  positionSeconds: number;
  durationSeconds: number;
  progress: number;

  hasPrevious: boolean;
  hasNext: boolean;
  shuffleEnabled: boolean;
  repeatMode: RepeatMode;
  toggleShuffle: () => void;
  cycleRepeatMode: () => void;

  play: (request: PlaybackRequest) => void;
  playPodcastEpisode: (
    podcast: Podcast,
    episode: PodcastEpisode,
    episodes: PodcastEpisode[],
    startPositionSeconds?: number,
  ) => void;

  resume: () => void;
  pause: () => void;
  togglePlayPause: () => void;

  seek: (seconds: number) => Promise<void>;

  previous: () => void;
  next: () => void;
  retry: () => void;

  clear: () => void;
};

const PlaybackContext = createContext<PlaybackContextValue | null>(null);

const LAST_MUSIC_PLAYBACK_PREFIX = "@salemx:last-music-playback:";

type PersistedMusicPlayback = {
  version: 1;
  track: MusicTrack;
  queue: MusicTrack[];
  currentIndex: number;
  source: PlaybackSource | null;
  positionSeconds: number;
  shuffleEnabled: boolean;
  repeatMode: RepeatMode;
  savedAt: string;
};

function lastMusicPlaybackKey(userID: string | number) {
  return `${LAST_MUSIC_PLAYBACK_PREFIX}${String(userID)}`;
}

function normalizePlaybackRequest(request: PlaybackRequest): PlaybackRequest {
  const requestedQueue =
    Array.isArray(request.queue)&&request.queue.length>0 ? request.queue.filter(candidate=>candidate&&typeof candidate.id==='number') : [request.track];

  const requestedIndex =
    Number.isInteger(request.startIndex) &&
    request.startIndex >= 0 &&
    request.startIndex < requestedQueue.length
      ? request.startIndex
      : -1;

  if (
    requestedIndex >= 0 &&
    requestedQueue[requestedIndex]?.id === request.track.id
  ) {
    return {
      ...request,
      queue: requestedQueue,
      startIndex: requestedIndex,
    };
  }

  const trackIndex = requestedQueue.findIndex(
    (candidate) => candidate?.id === request.track.id,
  );

  if (trackIndex >= 0) {
    return {
      ...request,
      queue: requestedQueue,
      startIndex: trackIndex,
    };
  }

  return {
    ...request,
    queue: [request.track],
    startIndex: 0,
  };
}

export function PlaybackProvider({ children }: PropsWithChildren) {
  const { status: authStatus, user } = useAuth();
  const { active: premiumActive, status: premiumStatus } = usePremium();
  const premiumStatusKnown = premiumStatus !== null;

  const previousAuthStatusRef = useRef(authStatus);

  const playbackUserIDRef = useRef<string | null>(null);

  const restoredUserIDRef = useRef<string | null>(null);
  /*
   * One player instance for the authenticated application
   * shell. The provider survives screen navigation, so music
   * playback will not belong to Artist, Release, Search, etc.
   *
   * No source is loaded initially.
   */
  const firstPlayer=useAudioPlayer(null,{updateInterval:100});
  const secondPlayer=useAudioPlayer(null,{updateInterval:100});
  const firstStatus=useAudioPlayerStatus(firstPlayer);const secondStatus=useAudioPlayerStatus(secondPlayer);
  const [activePlayer,setActivePlayer]=useState(0);const activePlayerRef=useRef(activePlayer);activePlayerRef.current=activePlayer;
  const player=activePlayer===0?firstPlayer:secondPlayer;const playerStatus=activePlayer===0?firstStatus:secondStatus;
  const pairStatus=useRef([firstStatus,secondStatus]);pairStatus.current=[firstStatus,secondStatus];
  const [crossfadeSeconds,setCrossfadeValue]=useState(0);const [crossfadeActive,setCrossfadeActive]=useState(false);
  const crossfadeTouched=useRef(false);const fadeTimer=useRef<ReturnType<typeof setInterval>|null>(null);
  const fadeRunning=useRef(false);const preparedFade=useRef<{key:string;index:number;slot:number;at:number;track:MusicTrack;selection:SelectedMusicStream}|null>(null);const failedFade=useRef('');const fadeBlockedUntil=useRef(0);
  const [musicQuality, setMusicQualityState] = useState<MusicQuality>(DEFAULT_MUSIC_QUALITY);
  const musicQualityRef = useRef<MusicQuality>(DEFAULT_MUSIC_QUALITY);
  const musicQualityTouchedRef = useRef(false);
  const musicQualityPromiseRef = useRef<Promise<MusicQuality> | null>(null);
  const failedDataSaverByTrackRef = useRef<Map<number, string>>(new Map());
  const activeStreamSelectionRef = useRef<SelectedMusicStream | null>(null);
  const setMusicQuality = useCallback((quality: MusicQuality) => {
    const normalized = normalizeMusicQuality(quality);
    musicQualityTouchedRef.current = true;
    musicQualityRef.current = normalized;
    setMusicQualityState(normalized);
    // Do not interrupt the current track; the updated quality applies from the next track.
    void AsyncStorage.setItem(MUSIC_QUALITY_STORAGE_KEY, normalized).catch(() => {});
  }, []);
  useEffect(() => {
    let active = true;
    const loadPromise = AsyncStorage.getItem(MUSIC_QUALITY_STORAGE_KEY)
      .then((value) => {
        const normalized = normalizeMusicQuality(value);
        if (active && !musicQualityTouchedRef.current) {
          musicQualityRef.current = normalized;
          setMusicQualityState(normalized);
        }
        return musicQualityRef.current;
      })
      .catch(() => musicQualityRef.current);
    musicQualityPromiseRef.current = loadPromise;
    return () => {
      active = false;
    };
  }, []);
  const cancelFade=useRef<()=>void>(()=>{});
  cancelFade.current=()=>{const wasFading=fadeRunning.current;if(fadeTimer.current)clearInterval(fadeTimer.current);fadeTimer.current=null;fadeRunning.current=false;preparedFade.current=null;if(wasFading&&pairStatus.current[activePlayerRef.current]?.didJustFinish)previousDidJustFinishRef.current=false;fadeBlockedUntil.current=performance.now()+500;
   const outgoing=activePlayerRef.current===0?firstPlayer:secondPlayer;const incoming=activePlayerRef.current===0?secondPlayer:firstPlayer;
   try{incoming.pause();incoming.volume=0;outgoing.volume=1}catch{}setCrossfadeActive(false);
  };
  const setCrossfadeSeconds=useCallback((seconds:number)=>{crossfadeTouched.current=true;failedFade.current='';cancelFade.current();const value=validCrossfadeSeconds(seconds);setCrossfadeValue(value);void AsyncStorage.setItem('@salemx:crossfade-seconds',String(value)).catch(()=>{})},[]);
  useEffect(()=>{let active=true;void AsyncStorage.getItem('@salemx:crossfade-seconds').then(value=>{if(active&&!crossfadeTouched.current)setCrossfadeValue(validCrossfadeSeconds(Number(value)))}).catch(()=>{});return()=>{active=false}},[]);
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") cancelFade.current();
    });
    return () => {
      listener.remove();
      audioLoadGeneration.current++;
      adBreakGenerationRef.current++;
      if (adLoadTimeoutRef.current) clearTimeout(adLoadTimeoutRef.current);
      if (fadeTimer.current) clearInterval(fadeTimer.current);
      try {
        firstPlayer.pause();
        secondPlayer.pause();
      } catch {}
    };
  }, [firstPlayer, secondPlayer]);
  const [sleepMode,setSleepMode]=useState<'off'|'minutes'|'end'>('off');const [sleepRemainingSeconds,setSleepRemainingSeconds]=useState<number|null>(null);
  const sleepRef=useRef<{mode:'off'|'minutes'|'end';deadline:number;key:string}>({mode:'off',deadline:0,key:''});const sleepStop=useRef<()=>void>(()=>{});
  const cancelSleep=useCallback(()=>{sleepRef.current={mode:'off',deadline:0,key:''};setSleepMode('off');setSleepRemainingSeconds(null)},[]);
  const [partyMode, setPartyMode] = useState(false);
  const partyModeRef = useRef(false);
  const partyTrackRef = useRef('');
  const partySyncGeneration = useRef(0);
  const nativeStatusRef = useRef(playerStatus);
  nativeStatusRef.current = playerStatus;

  type PendingAdResumeTarget =
    | { kind: "queue"; index: number }
    | { kind: "radio"; anchorID: number; anchorTitle: string; tracks: MusicTrack[] };

  const [activeAdBreak, setActiveAdBreak] = useState<{
    ad: AdDeliveryItem;
    breakID: string;
    isLoading: boolean;
  } | null>(null);
  const activeAdBreakRef = useRef<{
    ad: AdDeliveryItem;
    breakID: string;
    isLoading: boolean;
  } | null>(null);
  const pendingAdTargetRef = useRef<PendingAdResumeTarget | null>(null);
  const completedTracksSinceAdRef = useRef(0);
  const playbackInstanceIDRef = useRef(0);
  const countedInstanceIDRef = useRef(0);
  const seekDisqualifiedRef = useRef(false);
  const prefetchedAdRef = useRef<{ ad: AdDeliveryItem; fetchedAt: number } | null>(null);
  const prefetchInstanceIDRef = useRef(0);
  const adBreakGenerationRef = useRef(0);
  const adLoadTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const adPausedByUserRef = useRef(false);
  const adImpressionRecordedRef = useRef(false);
  const adPlayedMSRef = useRef(0);
  const adLastSampleAtRef = useRef<number | null>(null);

  const clearAdLoadTimeout = useCallback(() => {
    if (adLoadTimeoutRef.current) {
      clearTimeout(adLoadTimeoutRef.current);
      adLoadTimeoutRef.current = null;
    }
  }, []);

  const startNewTrackInstance = useCallback(() => {
    playbackInstanceIDRef.current += 1;
    seekDisqualifiedRef.current = false;
  }, []);

  const cancelAdBreak = useCallback(
    (options?: { pausePlayer?: boolean }) => {
      adBreakGenerationRef.current += 1;
      clearAdLoadTimeout();
      pendingAdTargetRef.current = null;
      activeAdBreakRef.current = null;
      setActiveAdBreak(null);
      adPausedByUserRef.current = false;
      adImpressionRecordedRef.current = false;
      adPlayedMSRef.current = 0;
      adLastSampleAtRef.current = null;
      if (options?.pausePlayer) {
        try {
          player.pause();
        } catch {}
      }
    },
    [clearAdLoadTimeout, player],
  );


  /*
   * Salem-X owns one audible music session.
   *
   * doNotMix requests normal media audio focus on Android,
   * allowing the OS to coordinate interruptions such as
   * phone calls and playback from other media applications.
   *
   * Background capability is configured here so this same
   * player can later become the M10 lock-screen/background
   * player without introducing a second music session.
   *
   * Artist hero video is a visual layer only. It must remain
   * muted and must never configure or own this audio session.
   */
  useEffect(() => {
    let cancelled = false;

    const configureAudioSession = async () => {
      try {
        await setAudioModeAsync({
          playsInSilentMode: true,
          shouldPlayInBackground: true,
          interruptionMode: "doNotMix",
          shouldRouteThroughEarpiece: false,
        });
      } catch (error) {
        if (cancelled) {
          return;
        }

        const message =
          error instanceof Error
            ? error.message
            : "Unable to configure audio playback.";

        setLocalPlaybackError(message);
      }
    };

    void configureAudioSession();

    return () => {
      cancelled = true;
    };
  }, []);

  const [autoplayEnabled, setAutoplayEnabled] = useState(false);
  const [radioBusy, setRadioBusy] = useState(false);
  const [radioError, setRadioError] = useState<string | null>(null);
  const radioGeneration = useRef(0);
  const radioController = useRef<AbortController | null>(null);
  const radioHistory = useRef<number[]>([]);
  const autoplayRef = useRef(false);
  const preferenceTouched = useRef(false);
  const invalidateRadio = useCallback(() => {
 audioLoadGeneration.current++;failedFade.current='';cancelFade.current();
    radioGeneration.current += 1;
    radioController.current?.abort();
    radioController.current = null;
    setRadioBusy(false);
    setRadioError(null);
  }, []);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem('@salemx:autoplay-enabled').then(value => {
      if (active && !preferenceTouched.current) {
        const enabled = value === 'true';
        autoplayRef.current = enabled;
        setAutoplayEnabled(enabled);
      }
    }).catch(() => {});
    return () => { active = false; radioGeneration.current += 1; radioController.current?.abort(); };
  }, []);
  const toggleAutoplay = useCallback(() => {
    preferenceTouched.current = true;
    const enabled = !autoplayRef.current;
    autoplayRef.current = enabled;
    setAutoplayEnabled(enabled);
    void AsyncStorage.setItem('@salemx:autoplay-enabled', String(enabled)).catch(() => {});
    invalidateRadio();
  }, [invalidateRadio]);

  const [currentTrack, setCurrentTrack] = useState<MusicTrack | null>(null);

  const [currentPodcast, setCurrentPodcast] = useState<Podcast | null>(null);

  const [currentEpisode, setCurrentEpisode] = useState<PodcastEpisode | null>(
    null,
  );

  const [podcastQueue, setPodcastQueue] = useState<PodcastQueueItem[]>([]);

  const [playableKind, setPlayableKind] = useState<"music" | "podcast" | null>(
    null,
  );

  const [queue, setQueue] = useState<MusicTrack[]>([]);
  const queueRef = useRef(queue);
  queueRef.current = queue;

  const [currentIndex, setCurrentIndex] = useState(-1);
  const [shuffleEnabled, setShuffleEnabled] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>("off");
  const toggleShuffle = useCallback(
    () => { invalidateRadio(); setShuffleEnabled((value) => !value); },
    [invalidateRadio],
  );
  const cycleRepeatMode = useCallback(
    () => {
      invalidateRadio();
      setRepeatMode((value) =>
        value === "off" ? "all" : value === "all" ? "one" : "off",
      );
    },
    [invalidateRadio],
  );
  const queueIndexRef = useRef(currentIndex);
  queueIndexRef.current = currentIndex;
  const queueOrder = useMemo(
    () =>
      buildQueueOrder(
        playableKind === "podcast" ? podcastQueue.length : queue.length,
        queueIndexRef.current,
        shuffleEnabled,
      ),
    [queue, podcastQueue, playableKind, shuffleEnabled],
  );

  const [source, setSource] = useState<PlaybackSource | null>(null);

  const [localPlaybackError, setLocalPlaybackError] = useState<string | null>(
    null,
  );

  /*
   * Detect the false -> true edge of didJustFinish.
   *
   * Expo Audio can leave didJustFinish=true across more
   * than one status update. Tracking the boolean edge
   * prevents a completed source from advancing the queue
   * more than once.
   */
  const previousDidJustFinishRef = useRef(false);

  /*
   * Backend listening-history tracking.
   *
   * The native audio player remains the playback authority.
   * These refs mirror enough of its latest state to report
   * genuine progress without rerendering the provider for
   * every tracking mutation.
   */
  const trackingGenerationRef = useRef(0);

  const activeSessionRef = useRef<{
    id: string;
    kind: "music" | "podcast";
    mediaID: number;
    listenedMS: number;
    lastReportedListenedMS: number;
  } | null>(null);

  const trackingMediaRef = useRef<{
    kind: "music" | "podcast";
    id: number;
  } | null>(null);

  const latestPositionMSRef = useRef(0);

  const latestDurationMSRef = useRef(0);

  const latestPlayingRef = useRef(false);

  const lastSampleAtRef = useRef<number | null>(null);

  const buildProgressPayload = useCallback(
    (): UpdatePlaybackProgressInput => ({
      duration_ms: latestDurationMSRef.current,
      position_ms: latestPositionMSRef.current,
      listened_ms: activeSessionRef.current?.listenedMS ?? 0,
    }),
    [],
  );

  const finishTrackedSession = useCallback(async () => {
    const session = activeSessionRef.current;

    activeSessionRef.current = null;
    trackingMediaRef.current = null;
    lastSampleAtRef.current = null;

    if (!session || session.listenedMS <= 0) {
      return;
    }

    try {
      const complete =
        session.kind === "music"
          ? completePlaybackSession
          : completePodcastPlaybackSession;

      await complete(session.id, {
        duration_ms: latestDurationMSRef.current,
        position_ms: latestPositionMSRef.current,
        listened_ms: session.listenedMS,
      });
    } catch {
      /*
       * Playback must continue even when analytics/history
       * reporting is temporarily unavailable.
       */
    }
  }, []);

  const beginTrackedSession = useCallback(
    (kind: "music" | "podcast", mediaID: number) => {
      const generation = trackingGenerationRef.current + 1;

      trackingGenerationRef.current = generation;

      void finishTrackedSession();

      // Negative music IDs belong to the session-only Audius queue.
      if (kind === "music" && mediaID <= 0) return;

      trackingMediaRef.current = { kind, id: mediaID };

      latestPositionMSRef.current = 0;
      latestDurationMSRef.current = 0;
      lastSampleAtRef.current = Date.now();

      void (async () => {
        try {
          const session =
            kind === "music"
              ? await createPlaybackSession({
                  music_id: mediaID,
                  duration_ms: 0,
                  position_ms: 0,
                })
              : await createPodcastPlaybackSession({
                  episode_id: mediaID,
                  duration_ms: 0,
                  position_ms: 0,
                });

          if (
            trackingGenerationRef.current !== generation ||
            trackingMediaRef.current?.kind !== kind ||
            trackingMediaRef.current.id !== mediaID
          ) {
            return;
          }

          activeSessionRef.current = {
            id: session.id,
            kind,
            mediaID,
            listenedMS: 0,
            lastReportedListenedMS: 0,
          };
        } catch {
          /*
           * A history failure must not prevent the user
           * from listening to an otherwise playable track.
           */
        }
      })();
    },
    [finishTrackedSession],
  );

  const audioLoadGeneration=useRef(0);
  const loadAudio = useCallback(
    (audioSource: string, startPositionSeconds = 0) => {
      const audioURL = typeof audioSource==='string'?audioSource.trim():'';
 const generation=++audioLoadGeneration.current;

      if (!audioURL) {
        const message = "This track does not have a playable audio source.";

        setLocalPlaybackError(message);

        try{player.pause()}catch{}return false;
      }

      /*
       * A new source is also a new recovery attempt.
       * Expo Audio's native error remains available through
       * playerStatus.error.
       */
      setLocalPlaybackError(null);

      try {
        player.replace({
          uri: audioURL,
        });

        if (startPositionSeconds > 0) {
          void player.seekTo(startPositionSeconds).then(() => { if (generation===audioLoadGeneration.current&&!partyModeRef.current) player.play(); }).catch(error=>{if(generation===audioLoadGeneration.current){try{player.pause()}catch{}setLocalPlaybackError(error instanceof Error?error.message:'Unable to seek this track.')}});
        } else {
          player.play();
        }
        return true;
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Unable to start audio playback.";

        setLocalPlaybackError(message);

        try{player.pause()}catch{}return false;
      }
    },
    [player],
  );

  const loadMusicTrack = useCallback(
    (track: MusicTrack, startPositionSeconds = 0) => {
      const selection = selectMusicStream(
        track,
        musicQualityRef.current,
        failedDataSaverByTrackRef.current,
      );
      activeStreamSelectionRef.current = selection;
      const loaded = loadAudio(selection.url, startPositionSeconds);
      if (!loaded && selection.isDataSaver) {
        const fallback = recordDataSaverFailure(
          failedDataSaverByTrackRef.current,
          track,
          selection,
        );
        if (fallback) {
          activeStreamSelectionRef.current = fallback;
          loadAudio(fallback.url, startPositionSeconds);
        }
      }
    },
    [loadAudio],
  );

  const playQueueIndexRef = useRef<(index: number) => void>(() => {});
  const commitRadioContinuationRef = useRef<
    (target: Extract<PendingAdResumeTarget, { kind: "radio" }>) => void
  >(() => {});

  const isAdEligibleNow = useCallback(
    () =>
      !currentTrack?.audius && isEligibleForMusicAudioAd({
        authStatus,
        premiumActive,
        premiumStatusKnown,
        playableKind,
        partyMode,
      }),
    [authStatus, currentTrack?.audius, partyMode, playableKind, premiumActive, premiumStatusKnown],
  );

  const resumeAfterAdBreak = useCallback(() => {
    const target = pendingAdTargetRef.current;
    adBreakGenerationRef.current += 1;
    clearAdLoadTimeout();
    pendingAdTargetRef.current = null;
    activeAdBreakRef.current = null;
    setActiveAdBreak(null);
    adPausedByUserRef.current = false;
    adImpressionRecordedRef.current = false;
    adPlayedMSRef.current = 0;
    adLastSampleAtRef.current = null;
    previousDidJustFinishRef.current = false;
    setLocalPlaybackError(null);

    if (!target || partyModeRef.current) {
      return;
    }

    if (target.kind === "queue") {
      playQueueIndexRef.current(target.index);
    } else {
      commitRadioContinuationRef.current(target);
    }
  }, [clearAdLoadTimeout]);

  const resumeAfterAdBreakRef = useRef(resumeAfterAdBreak);
  resumeAfterAdBreakRef.current = resumeAfterAdBreak;

  const armAdLoadTimeout = useCallback((breakGen: number) => {
    clearAdLoadTimeout();
    adLoadTimeoutRef.current = setTimeout(() => {
      if (
        adBreakGenerationRef.current !== breakGen ||
        !activeAdBreakRef.current?.isLoading ||
        adPausedByUserRef.current
      ) {
        return;
      }
      resumeAfterAdBreakRef.current();
    }, MUSIC_AD_LOAD_TIMEOUT_MS);
  }, [clearAdLoadTimeout]);

  const startAdBreak = useCallback(
    async (target: PendingAdResumeTarget) => {
      const breakGen = ++adBreakGenerationRef.current;
      clearAdLoadTimeout();
      cancelFade.current();
      pendingAdTargetRef.current = target;
      adPausedByUserRef.current = false;
      adImpressionRecordedRef.current = false;
      adPlayedMSRef.current = 0;
      adLastSampleAtRef.current = null;
      previousDidJustFinishRef.current = false;

      void finishTrackedSession();

      let candidateAd: AdDeliveryItem | null = null;
      const prefetched = prefetchedAdRef.current;
      prefetchedAdRef.current = null;

      if (prefetched && Date.now() - prefetched.fetchedAt < 5 * 60 * 1000) {
        candidateAd = prefetched.ad;
      } else {
        let fetchTimeout: ReturnType<typeof setTimeout> | undefined;
        try {
          const ads = await Promise.race([
            fetchAdDelivery(MUSIC_AUDIO_AD_PLACEMENT, 5),
            new Promise<AdDeliveryItem[]>((resolve) => {
              fetchTimeout = setTimeout(
                () => resolve([]),
                MUSIC_AD_FETCH_TIMEOUT_MS,
              );
            }),
          ]);
          candidateAd = selectEligibleAudioAdCreative(ads);
        } catch {
          candidateAd = null;
        } finally {
          if (fetchTimeout) clearTimeout(fetchTimeout);
        }
      }

      if (adBreakGenerationRef.current !== breakGen || partyModeRef.current) {
        return;
      }

      if (!candidateAd) {
        resumeAfterAdBreakRef.current();
        return;
      }

      const breakID = `${candidateAd.ad_id}_${Date.now()}_${breakGen}`;
      const adState = {
        ad: candidateAd,
        breakID,
        isLoading: !adPausedByUserRef.current,
      };
      activeAdBreakRef.current = adState;
      setActiveAdBreak(adState);
      setLocalPlaybackError(null);

      try {
        player.replace({ uri: candidateAd.media_url.trim() });
        if (adPausedByUserRef.current) {
          player.pause();
        } else {
          player.play();
          armAdLoadTimeout(breakGen);
        }
      } catch {
        resumeAfterAdBreakRef.current();
      }
    },
    [armAdLoadTimeout, clearAdLoadTimeout, finishTrackedSession, player],
  );

  const play = useCallback(
    (request: PlaybackRequest) => {
 if(!request?.track){setLocalPlaybackError("This song is unavailable.");return}
      cancelAdBreak();
      invalidateRadio();
      radioHistory.current = [request.track.id];
      const normalized = normalizePlaybackRequest(request);

      /*
       * Validate the selected source before committing the
       * contextual playback state.
       */
      if (!(normalized.track.audio_url?.trim?.()??'')) {
        player.pause();setLocalPlaybackError(
          "This track does not have a playable audio source.",
        );
        return;
      }

      /*
       * Update the Salem-X playback session before handing
       * the media source to the native player. The request
       * already contains a validated contextual start index
       * from buildPlaybackRequest().
       */
      startNewTrackInstance();
      setCurrentTrack(normalized.track);
      setCurrentPodcast(null);
      setCurrentEpisode(null);
      setPodcastQueue([]);
      setPlayableKind("music");

      setQueue([...normalized.queue]);

      setCurrentIndex(normalized.startIndex);

      setSource({
        ...normalized.source,
      });

      beginTrackedSession("music", normalized.track.id);

      const start = request.startPositionSeconds;
      loadMusicTrack(normalized.track, typeof start === "number" && Number.isFinite(start) ? Math.max(0, start) : 0);
    },
    [beginTrackedSession, cancelAdBreak, loadMusicTrack, invalidateRadio, player, startNewTrackInstance],
  );

  const playPodcastEpisode = useCallback(
    (
      podcast: Podcast,
      episode: PodcastEpisode,
      episodes: PodcastEpisode[],
      startPositionSeconds = 0,
    ) => {
      cancelAdBreak();
      invalidateRadio();
      if (!(episode.audio_url?.trim?.()??'')) {
        setLocalPlaybackError("This episode does not have playable audio.");
        return;
      }

      const items = episodes.map((item) => ({ podcast, episode: item }));
      const index = Math.max(
        0,
        items.findIndex((item) => item.episode.id === episode.id),
      );

      setCurrentTrack(null);
      setQueue([]);
      setSource({ type: "podcast", id: podcast.id, title: podcast.title });
      setCurrentPodcast(podcast);
      setCurrentEpisode(episode);
      setPodcastQueue(items.length > 0 ? items : [{ podcast, episode }]);
      setCurrentIndex(index);
      setPlayableKind("podcast");

      beginTrackedSession("podcast", episode.id);
      loadAudio(episode.audio_url, startPositionSeconds);
    },
    [beginTrackedSession, cancelAdBreak, loadAudio, invalidateRadio],
  );

  const playQueueIndex = useCallback(
    (index: number) => {
      cancelAdBreak();
      invalidateRadio();
      const activeQueue = queueRef.current;
      if (index < 0 || index >= activeQueue.length) {
        return;
      }

      const track = activeQueue[index];

      if (!track) {
        return;
      }

      if (!(track.audio_url?.trim?.()??'')) {
        setLocalPlaybackError(
          "This track does not have a playable audio source.",
        );
        return;
      }

      startNewTrackInstance();
      radioHistory.current = rememberRadioTracks(radioHistory.current, [track.id]);
      setCurrentTrack(track);
      setCurrentIndex(index);

      beginTrackedSession("music", track.id);
      loadMusicTrack(track);
    },
    [beginTrackedSession, cancelAdBreak, loadMusicTrack, invalidateRadio, startNewTrackInstance],
  );
  playQueueIndexRef.current = playQueueIndex;

  const playPodcastQueueIndex = useCallback(
    (index: number) => {
      cancelAdBreak();
      invalidateRadio();
      const item = podcastQueue[index];

      if (!(item?.episode.audio_url?.trim?.()??'')) {
        return;
      }

      setCurrentPodcast(item.podcast);
      setCurrentEpisode(item.episode);
      setCurrentIndex(index);
      beginTrackedSession("podcast", item.episode.id);
      loadAudio(item.episode.audio_url);
    },
    [beginTrackedSession, cancelAdBreak, loadAudio, podcastQueue, invalidateRadio],
  );

  useEffect(() => {
    if (playerStatus.playing && !playerStatus.error) {
      setLocalPlaybackError(null);
    }
  }, [playerStatus.error, playerStatus.playing]);

  const resume = useCallback(() => {
    invalidateRadio();
    if (activeAdBreakRef.current || pendingAdTargetRef.current) {
      adPausedByUserRef.current = false;
      if (activeAdBreakRef.current?.isLoading) {
        armAdLoadTimeout(adBreakGenerationRef.current);
      }
      if (activeAdBreakRef.current) {
        player.play();
      }
      return;
    }

    if (!currentTrack && !currentEpisode) {
      return;
    }

    player.play();
  }, [armAdLoadTimeout, currentEpisode, currentTrack, player, invalidateRadio]);

  const pause = useCallback(() => {
    invalidateRadio();
    if (activeAdBreakRef.current || pendingAdTargetRef.current) {
      adPausedByUserRef.current = true;
      clearAdLoadTimeout();
    }
    player.pause();
  }, [clearAdLoadTimeout, player, invalidateRadio]);

  sleepStop.current=()=>{cancelSleep();invalidateRadio();cancelAdBreak({pausePlayer:true});player.pause()};
  const setSleepTimer=useCallback((value:number|'end'|null)=>{
   cancelSleep();if(value===null||partyModeRef.current||(!currentTrack&&!currentEpisode))return;
   if(value==='end'){cancelFade.current();sleepRef.current={mode:'end',deadline:0,key:playableKind==='podcast'?`podcast:${currentEpisode?.id}`:`music:${currentTrack?.id}`};setSleepMode('end');return}
   if(!Number.isFinite(value)||value<1||value>180)return;const seconds=Math.round(value*60);sleepRef.current={mode:'minutes',deadline:performance.now()+seconds*1000,key:''};setSleepMode('minutes');setSleepRemainingSeconds(seconds);
  },[cancelSleep,currentTrack,currentEpisode,playableKind]);
  useEffect(()=>{if(sleepMode!=='minutes')return;const check=()=>{const timer=sleepRef.current;if(timer.mode!=='minutes')return;const remaining=Math.max(0,Math.ceil((timer.deadline-performance.now())/1000));setSleepRemainingSeconds(remaining);if(remaining===0)sleepStop.current()};const timer=setInterval(check,1000);const listener=AppState.addEventListener('change',state=>{if(state==='active')check()});check();return()=>{clearInterval(timer);listener.remove()}},[sleepMode]);
  useEffect(()=>{if(sleepRef.current.mode!=='end'||activeAdBreakRef.current)return;const key=playableKind==='podcast'?`podcast:${currentEpisode?.id}`:`music:${currentTrack?.id}`;if(key!==sleepRef.current.key)cancelSleep()},[playableKind,currentTrack?.id,currentEpisode?.id,cancelSleep]);
  const togglePlayPause = useCallback(() => {
    invalidateRadio();
    if (activeAdBreakRef.current || pendingAdTargetRef.current) {
      if (playerStatus.playing) {
        adPausedByUserRef.current = true;
        clearAdLoadTimeout();
        player.pause();
      } else {
        adPausedByUserRef.current = false;
        if (activeAdBreakRef.current?.isLoading) {
          armAdLoadTimeout(adBreakGenerationRef.current);
        }
        if (activeAdBreakRef.current) {
          player.play();
        }
      }
      return;
    }

    if (!currentTrack && !currentEpisode) {
      return;
    }

    if (playerStatus.playing) {
      player.pause();
      return;
    }

    player.play();
  }, [armAdLoadTimeout, clearAdLoadTimeout, currentEpisode, currentTrack, player, playerStatus.playing, invalidateRadio]);

  const seek = useCallback(
    async (seconds: number) => {
      if (activeAdBreakRef.current || pendingAdTargetRef.current) {
        return;
      }

      invalidateRadio();
      if ((!currentTrack && !currentEpisode) || !Number.isFinite(seconds)) {
        return;
      }

      const safeDuration = Number.isFinite(playerStatus.duration)
        ? Math.max(0, playerStatus.duration)
        : 0;

      const targetSeconds =
        safeDuration > 0
          ? Math.min(safeDuration, Math.max(0, seconds))
          : Math.max(0, seconds);

      if (
        playableKind === "music" &&
        isSeekConsideredEndSkip({
          targetSeconds,
          durationSeconds: safeDuration,
        })
      ) {
        seekDisqualifiedRef.current = true;
      }

      await player.seekTo(targetSeconds);
    },
    [currentEpisode, currentTrack, playableKind, player, playerStatus.duration, invalidateRadio],
  );

  const previous = useCallback(() => {
    if (activeAdBreakRef.current || pendingAdTargetRef.current) {
      return;
    }
    invalidateRadio();
    const target = adjacentQueueIndex(queueOrder, currentIndex, -1, repeatMode);
    if (target < 0) {
      return;
    }

    if (playableKind === "podcast") {
      playPodcastQueueIndex(target);
    } else {
      playQueueIndex(target);
    }
  }, [
    currentIndex,
    invalidateRadio,
    playableKind,
    playPodcastQueueIndex,
    playQueueIndex,
    queueOrder,
    repeatMode,
  ]);

  const commitRadioContinuation = useCallback(
    (target: { anchorID: number; anchorTitle: string; tracks: MusicTrack[] }) => {
      const track = target.tracks[0];
      if (!track || !(track.audio_url?.trim?.() ?? "")) {
        return;
      }

      startNewTrackInstance();
      setQueue(target.tracks);
      setCurrentIndex(0);
      setCurrentTrack(track);
      radioHistory.current = rememberRadioTracks(radioHistory.current, [
        track.id,
      ]);
      beginTrackedSession("music", track.id);
      loadMusicTrack(track);
      setSource({
        type: "radio",
        id: target.anchorID,
        title: `Radio · ${target.anchorTitle}`,
      });
    },
    [beginTrackedSession, loadMusicTrack, startNewTrackInstance],
  );
  commitRadioContinuationRef.current = commitRadioContinuation;

  const requestRadio = useCallback(
    async (
      mode: "start" | "continue",
      options?: { shouldPlayAd?: boolean },
    ) => {
      if (!currentTrack || currentTrack.audius || playableKind !== "music" || radioController.current)
        return;
      const anchor = currentTrack;
      const excluded = [
        ...new Set([
          ...radioHistory.current,
          ...(mode === "continue" ? queue.map((track) => track.id) : []),
          anchor.id,
        ]),
      ].slice(-200);
      const generation = ++radioGeneration.current;
      const controller = new AbortController();
      radioController.current = controller;
      setRadioBusy(true);
      setRadioError(null);
      const timeout = setTimeout(() => controller.abort(), 12000);
      try {
        const response = await getSongRadio(
          anchor.id,
          excluded,
          controller.signal,
        );
        if (
          generation !== radioGeneration.current ||
          controller.signal.aborted
        )
          return;
        const fresh = radioCandidates(response.tracks ?? [], excluded);
        if (!fresh.length) {
          setRadioError("No new songs are available for this radio right now.");
          return;
        }
        if (mode === "start") {
          // Keep the current audio running; replace only the upcoming queue.
          setQueue([anchor, ...fresh]);
          setCurrentIndex(0);
          setRepeatMode("off");
          autoplayRef.current = true;
          preferenceTouched.current = true;
          setAutoplayEnabled(true);
          void AsyncStorage.setItem("@salemx:autoplay-enabled", "true").catch(
            () => {},
          );
          setSource({
            type: "radio",
            id: anchor.id,
            title: `Radio · ${anchor.song_title}`,
          });
        } else {
          if (!autoplayRef.current) return;
          const radioTarget = {
            kind: "radio" as const,
            anchorID: anchor.id,
            anchorTitle: anchor.song_title,
            tracks: fresh,
          };
          if (options?.shouldPlayAd) {
            void startAdBreak(radioTarget);
          } else {
            commitRadioContinuation(radioTarget);
          }
        }
      } catch {
        if (generation === radioGeneration.current)
          setRadioError(
            "Radio could not load. Check your connection and retry.",
          );
      } finally {
        clearTimeout(timeout);
        if (generation === radioGeneration.current) {
          radioController.current = null;
          setRadioBusy(false);
        }
      }
    },
    [
      commitRadioContinuation,
      currentTrack,
      playableKind,
      queue,
      startAdBreak,
    ],
  );
  const startRadio = useCallback(() => requestRadio('start'), [requestRadio]);
  const retryRadio = useCallback(() => requestRadio(playerStatus.didJustFinish && autoplayRef.current ? 'continue' : 'start'), [requestRadio, playerStatus.didJustFinish]);

  const next = useCallback(() => {
    if (activeAdBreakRef.current || pendingAdTargetRef.current) {
      return;
    }

    const target = adjacentQueueIndex(queueOrder, currentIndex, 1, repeatMode);
    if (target < 0) {
      if (playableKind === 'music' && !currentTrack?.audius && autoplayEnabled && repeatMode === 'off') void requestRadio('continue');
      return;
    }

    if (playableKind === "podcast") {
      playPodcastQueueIndex(target);
    } else {
      playQueueIndex(target);
    }
  }, [
    currentIndex,
    currentTrack,
    playableKind,
    playPodcastQueueIndex,
    playQueueIndex,
    podcastQueue.length,
    queue.length,
    queueOrder,
    repeatMode,
    autoplayEnabled,
    requestRadio,
  ]);

  const retry = useCallback(() => {
    if (activeAdBreakRef.current || pendingAdTargetRef.current) {
      resumeAfterAdBreakRef.current();
      return;
    }

    invalidateRadio();
    if (!currentTrack && !currentEpisode) {
      return;
    }

    if (playableKind === "podcast") {
      loadAudio(currentEpisode?.audio_url ?? "", playerStatus.currentTime);
      return;
    }

    if (currentTrack) {
      loadMusicTrack(currentTrack, playerStatus.currentTime);
    }
  }, [
    currentEpisode,
    currentTrack,
    loadAudio,
    loadMusicTrack,
    playableKind,
    playerStatus.currentTime,
    invalidateRadio,
  ]);

  const clear = useCallback(() => {
 cancelSleep();
    cancelAdBreak();
    completedTracksSinceAdRef.current = 0;
    prefetchedAdRef.current = null;
    failedDataSaverByTrackRef.current.clear();
    activeStreamSelectionRef.current = null;
    invalidateRadio();
    radioHistory.current = [];
    setShuffleEnabled(false);
    setRepeatMode("off");
    previousDidJustFinishRef.current = false;

    trackingGenerationRef.current += 1;
    void finishTrackedSession();

    player.pause();

    /*
     * Expo Audio 57 requires replace() to receive a real AudioSource;
     * passing null reaches the native bridge and is rejected. Pausing is
     * sufficient to release audible playback before LiveKit takes over the
     * microphone session. The next track still replaces this retained,
     * paused source normally through loadAudio().
     */
    void player.seekTo(0).catch(() => {
      // A player created without a source has nothing to seek.
    });

    setCurrentTrack(null);
    setCurrentPodcast(null);
    setCurrentEpisode(null);
    setPodcastQueue([]);
    setPlayableKind(null);
    setQueue([]);
    setCurrentIndex(-1);
    setSource(null);
    setLocalPlaybackError(null);
  }, [finishTrackedSession, player, invalidateRadio,cancelSleep]);

  /*
   * Mirror native status and accumulate genuine wall-clock
   * listening time only while the player reports playing.
   */
  useEffect(() => {
    const now = Date.now();
    const activeBreak = activeAdBreakRef.current;

    if (activeBreak) {
      const previousAdSample = adLastSampleAtRef.current;

      if (playerStatus.error || localPlaybackError) {
        resumeAfterAdBreakRef.current();
        return;
      }

      if (playerStatus.playing) {
        if (activeBreak.isLoading) {
          clearAdLoadTimeout();
          const loadedBreak = { ...activeBreak, isLoading: false };
          activeAdBreakRef.current = loadedBreak;
          setActiveAdBreak(loadedBreak);
        }

        if (previousAdSample !== null) {
          const elapsedMS = Math.min(1500, Math.max(0, now - previousAdSample));
          adPlayedMSRef.current += elapsedMS;
        }

        if (
          !adImpressionRecordedRef.current &&
          adPlayedMSRef.current >= MUSIC_AD_IMPRESSION_MIN_MS
        ) {
          adImpressionRecordedRef.current = true;
          void recordAdEvent({
            campaign_id: activeBreak.ad.campaign_id,
            creative_id: activeBreak.ad.creative_id,
            placement: MUSIC_AUDIO_AD_PLACEMENT,
            placement_id: activeBreak.ad.placement_id,
            event_type: "impression",
            idempotency_key: `imp_${activeBreak.breakID}`,
            session_id: activeBreak.breakID,
            visibility_percentage: 100,
            duration_ms: Math.round(adPlayedMSRef.current),
          });
        }
      }

      adLastSampleAtRef.current = now;
      return;
    }

    const previousSample = lastSampleAtRef.current;

    latestPositionMSRef.current = Math.max(
      0,
      Math.round(playerStatus.currentTime * 1000),
    );

    latestDurationMSRef.current = Math.max(
      0,
      Math.round(playerStatus.duration * 1000),
    );

    latestPlayingRef.current = playerStatus.playing;

    if (
      previousSample !== null &&
      playerStatus.playing &&
      activeSessionRef.current
    ) {
      /*
       * The status interval is 100 ms. Cap a single sample
       * so app suspension cannot be counted as listening.
       */
      const elapsedMS = Math.min(1500, Math.max(0, now - previousSample));

      activeSessionRef.current.listenedMS += elapsedMS;
    }

    lastSampleAtRef.current = now;
  }, [
    clearAdLoadTimeout,
    localPlaybackError,
    playerStatus.currentTime,
    playerStatus.duration,
    playerStatus.error,
    playerStatus.playing,
  ]);

  // Fall back to Standard once per track if the Data Saver stream fails in native playback.
  useEffect(() => {
    if (
      !playerStatus.error ||
      playableKind !== "music" ||
      partyModeRef.current ||
      activeAdBreakRef.current ||
      !currentTrack
    ) {
      return;
    }
    const fallback = recordDataSaverFailure(
      failedDataSaverByTrackRef.current,
      currentTrack,
      activeStreamSelectionRef.current,
    );
    if (!fallback) {
      return;
    }
    activeStreamSelectionRef.current = fallback;
    loadAudio(fallback.url, Math.max(0, playerStatus.currentTime));
  }, [
    currentTrack,
    loadAudio,
    playableKind,
    playerStatus.currentTime,
    playerStatus.error,
  ]);

  /*
   * Persist progress periodically. Only one history row is
   * maintained by the backend for each user/track pair.
   */
  useEffect(() => {
    const interval = setInterval(() => {
      const session = activeSessionRef.current;

      if (
        !session ||
        !latestPlayingRef.current ||
        session.listenedMS - session.lastReportedListenedMS < 4000
      ) {
        return;
      }

      const payload = buildProgressPayload();

      session.lastReportedListenedMS = session.listenedMS;

      const update =
        session.kind === "music"
          ? updatePlaybackProgress
          : updatePodcastPlaybackProgress;

      void update(session.id, payload).catch(() => {
        /*
         * Allow a later interval to retry reporting the
         * newest cumulative playback state.
         */
        if (activeSessionRef.current?.id === session.id) {
          session.lastReportedListenedMS = Math.max(
            0,
            session.lastReportedListenedMS - 4000,
          );
        }
      });
    }, 5000);

    return () => {
      clearInterval(interval);
    };
  }, [buildProgressPayload]);

  useEffect(() => {
    return () => {
      trackingGenerationRef.current += 1;
      void finishTrackedSession();
    };
  }, [finishTrackedSession]);

  useEffect(() => {
    if (
      playableKind !== "music" ||
      partyMode ||
      activeAdBreakRef.current ||
      pendingAdTargetRef.current ||
      !currentTrack ||
      completedTracksSinceAdRef.current < TRACKS_PER_AUDIO_AD - 1 ||
      !isAdEligibleNow()
    ) {
      if (premiumActive) {
        prefetchedAdRef.current = null;
      }
      return;
    }

    if (prefetchInstanceIDRef.current === playbackInstanceIDRef.current) {
      return;
    }
    prefetchInstanceIDRef.current = playbackInstanceIDRef.current;

    let cancelled = false;
    void fetchAdDelivery(MUSIC_AUDIO_AD_PLACEMENT, 5)
      .then((ads) => {
        if (cancelled || !isAdEligibleNow()) {
          return;
        }
        const selected = selectEligibleAudioAdCreative(ads);
        if (selected) {
          prefetchedAdRef.current = { ad: selected, fetchedAt: Date.now() };
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    currentTrack,
    isAdEligibleNow,
    partyMode,
    playableKind,
    premiumActive,
  ]);

  useEffect(() => {
    const didJustFinish = playerStatus.didJustFinish;

    const justFinished = didJustFinish && !previousDidJustFinishRef.current;

    previousDidJustFinishRef.current = didJustFinish;

    if (justFinished && activeAdBreakRef.current) {
      const finishedBreak = activeAdBreakRef.current;
      if (
        !adImpressionRecordedRef.current &&
        adPlayedMSRef.current >= MUSIC_AD_IMPRESSION_MIN_MS
      ) {
        adImpressionRecordedRef.current = true;
        void recordAdEvent({
          campaign_id: finishedBreak.ad.campaign_id,
          creative_id: finishedBreak.ad.creative_id,
          placement: MUSIC_AUDIO_AD_PLACEMENT,
          placement_id: finishedBreak.ad.placement_id,
          event_type: "impression",
          idempotency_key: `imp_${finishedBreak.breakID}`,
          session_id: finishedBreak.breakID,
          visibility_percentage: 100,
          duration_ms: Math.round(adPlayedMSRef.current),
        });
      }

      if (sleepRef.current.mode === "end" && !partyModeRef.current) {
        sleepStop.current();
        return;
      }

      resumeAfterAdBreakRef.current();
      return;
    }

    if(justFinished&&sleepRef.current.mode==='end'&&!partyModeRef.current){sleepStop.current();return}
    if (
      fadeRunning.current ||
      partyModeRef.current ||
      pendingAdTargetRef.current ||
      !justFinished ||
      (!currentTrack && !currentEpisode)
    ) {
      return;
    }

    const nextIndex =
      repeatMode === "one"
        ? currentIndex
        : adjacentQueueIndex(queueOrder, currentIndex, 1, repeatMode);

    const activeQueueLength =
      playableKind === "podcast" ? podcastQueue.length : queue.length;

    if (playableKind === "podcast") {
      if (nextIndex >= 0 && nextIndex < activeQueueLength) {
        playPodcastQueueIndex(nextIndex);
      }
      return;
    }

    if (currentTrack?.audius) {
      if (nextIndex >= 0 && nextIndex < activeQueueLength) {
        playQueueIndex(nextIndex);
      }
      return;
    }

    const canCount = canCountNaturalTrackCompletion({
      playableKind,
      partyMode: partyModeRef.current,
      isPlayingAd: Boolean(activeAdBreakRef.current),
      hasPlaybackError: Boolean(localPlaybackError || playerStatus.error),
      seekDisqualified: seekDisqualifiedRef.current,
      alreadyCounted:
        countedInstanceIDRef.current === playbackInstanceIDRef.current,
      sleepMode: sleepRef.current.mode,
    });

    if (canCount) {
      countedInstanceIDRef.current = playbackInstanceIDRef.current;
    }

    const eligible = !queue[nextIndex]?.audius && isAdEligibleNow();

    if (nextIndex >= 0 && nextIndex < activeQueueLength) {
      const transition = evaluateTrackCompletionTransition({
        completedTracksSinceAd: completedTracksSinceAdRef.current,
        canCountCompletion: canCount,
        eligibleForAd: eligible,
        hasNextAutoTrack: true,
      });
      completedTracksSinceAdRef.current = transition.nextCompletedTracksSinceAd;

      if (transition.shouldPlayAd) {
        void startAdBreak({ kind: "queue", index: nextIndex });
      } else {
        playQueueIndex(nextIndex);
      }
    } else if (autoplayEnabled && repeatMode === "off") {
      const transition = evaluateTrackCompletionTransition({
        completedTracksSinceAd: completedTracksSinceAdRef.current,
        canCountCompletion: canCount,
        eligibleForAd: eligible,
        hasNextAutoTrack: true,
      });
      completedTracksSinceAdRef.current = transition.nextCompletedTracksSinceAd;

      void requestRadio("continue", { shouldPlayAd: transition.shouldPlayAd });
    } else {
      const transition = evaluateTrackCompletionTransition({
        completedTracksSinceAd: completedTracksSinceAdRef.current,
        canCountCompletion: canCount,
        eligibleForAd: eligible,
        hasNextAutoTrack: false,
      });
      completedTracksSinceAdRef.current = transition.nextCompletedTracksSinceAd;
    }
  }, [
    currentIndex,
    currentTrack,
    currentEpisode,
    isAdEligibleNow,
    localPlaybackError,
    playQueueIndex,
    playPodcastQueueIndex,
    playableKind,
    playerStatus.didJustFinish,
    playerStatus.error,
    crossfadeActive,
    queue.length,
    podcastQueue.length,
    queueOrder,
    repeatMode,
    autoplayEnabled,
    requestRadio,
    startAdBreak,
  ]);

  useEffect(()=>{
   if(fadeRunning.current)return;
   if(activeAdBreakRef.current||pendingAdTargetRef.current||sleepRef.current.mode==='end'||crossfadeSeconds===0||partyModeRef.current||playableKind!=='music'||repeatMode==='one'||!currentTrack||currentTrack.audius||!playerStatus.playing||playerStatus.isBuffering||AppState.currentState!=='active'){
    if(preparedFade.current)cancelFade.current();return;
   }
   const target=adjacentQueueIndex(queueOrder,currentIndex,1,repeatMode);const track=queue[target];
   const remaining=playerStatus.duration-playerStatus.currentTime;
   const nextSelection=selectMusicStream(track,musicQuality,failedDataSaverByTrackRef.current);
   if(track?.audius){
    if(preparedFade.current)cancelFade.current();return;
   }
   if(target<0||target===currentIndex||!nextSelection.url||playerStatus.duration<=0)return;
   if(shouldYieldCrossfadeForAdBreak({completedTracksSinceAd:completedTracksSinceAdRef.current,eligibleForAd:isAdEligibleNow(),hasNextAutoTrack:true})){
    if(preparedFade.current)cancelFade.current();return;
   }
   const key=`${currentTrack.id}:${currentIndex}:${target}:${track.id}:${nextSelection.url}`;
   if(failedFade.current===key||performance.now()<fadeBlockedUntil.current)return;
   if(preparedFade.current?.key!==key){if(preparedFade.current)cancelFade.current();if(remaining>crossfadeSeconds+6)return;
    const slot=activePlayer===0?1:0;const incoming=slot===0?firstPlayer:secondPlayer;
    try{incoming.pause();incoming.volume=0;incoming.replace({uri:nextSelection.url});preparedFade.current={key,index:target,slot,at:performance.now(),track,selection:nextSelection}}catch{
      const fallback = recordDataSaverFailure(failedDataSaverByTrackRef.current, track, nextSelection);
      if (!fallback) { failedFade.current=key; }
      cancelFade.current();
    }return;
   }
   const prepared=preparedFade.current;const incoming=prepared.slot===0?firstPlayer:secondPlayer;const status=pairStatus.current[prepared.slot];
   if(status.error){
    const fallback = recordDataSaverFailure(failedDataSaverByTrackRef.current, prepared.track, prepared.selection);
    if (!fallback) { failedFade.current=key; }
    cancelFade.current();return;
   }
   if(remaining>crossfadeSeconds||remaining<0.25||!status.isLoaded||status.isBuffering||performance.now()-prepared.at<250)return;
   const duration=crossfadeDuration(crossfadeSeconds,remaining,status.duration);if(duration<0.25)return;
   const outgoing=player;const outgoingSlot=activePlayer;const started=performance.now();
   fadeRunning.current=true;setCrossfadeActive(true);
   try{incoming.volume=0;incoming.play()}catch{failedFade.current=key;cancelFade.current();return}
   fadeTimer.current=setInterval(()=>{
    const inStatus=pairStatus.current[prepared.slot],outStatus=pairStatus.current[outgoingSlot];
    if(AppState.currentState!=='active'||partyModeRef.current||inStatus.error||inStatus.isBuffering||(!outStatus.playing&&!outStatus.didJustFinish)||(performance.now()-started>750&&!inStatus.playing)){
     if (inStatus.error) {
       recordDataSaverFailure(failedDataSaverByTrackRef.current, prepared.track, prepared.selection);
     }
     failedFade.current=key;cancelFade.current();return;
    }
    const progress=Math.min(1,(performance.now()-started)/(duration*1000));const gains=crossfadeGains(progress);
    try{outgoing.volume=gains.outgoing;incoming.volume=gains.incoming}catch{failedFade.current=key;cancelFade.current();return}
    if(progress>=1){if(fadeTimer.current)clearInterval(fadeTimer.current);fadeTimer.current=null;
     outgoing.pause();outgoing.volume=1;incoming.volume=1;activePlayerRef.current=prepared.slot;setActivePlayer(prepared.slot);
     preparedFade.current=null;fadeRunning.current=false;setCrossfadeActive(false);previousDidJustFinishRef.current=false;
     if(canCountNaturalTrackCompletion({playableKind:'music',partyMode:partyModeRef.current,isPlayingAd:Boolean(activeAdBreakRef.current),hasPlaybackError:false,seekDisqualified:seekDisqualifiedRef.current,alreadyCounted:countedInstanceIDRef.current===playbackInstanceIDRef.current,sleepMode:sleepRef.current.mode})){
      countedInstanceIDRef.current=playbackInstanceIDRef.current;completedTracksSinceAdRef.current+=1;
     }
     startNewTrackInstance();
     activeStreamSelectionRef.current=prepared.selection;
     radioHistory.current=rememberRadioTracks(radioHistory.current,[track.id]);setCurrentTrack(track);setCurrentIndex(target);beginTrackedSession('music',track.id);
    }
   },50);
  },[sleepMode,crossfadeSeconds,musicQuality,partyMode,playableKind,repeatMode,currentTrack,currentIndex,queue,queueOrder,playerStatus,firstStatus,secondStatus,activePlayer,player,firstPlayer,secondPlayer,beginTrackedSession,isAdEligibleNow,startNewTrackInstance]);

  const enterParty = useCallback(() => {
 cancelSleep();
    cancelAdBreak();
    invalidateRadio();
    partyModeRef.current = true;
    partyTrackRef.current = '';
    partySyncGeneration.current += 1;
    setPartyMode(true);
    setShuffleEnabled(false);
    setRepeatMode('off');
    player.pause();
  }, [invalidateRadio, player,cancelSleep]);
  const suspendParty = useCallback(() => {
    partySyncGeneration.current += 1;
    player.pause();
  }, [player]);
  const exitParty = useCallback(() => {
    partyModeRef.current = false;
    partyTrackRef.current = '';
    partySyncGeneration.current += 1;
    player.pause();
    setPartyMode(false);
    previousDidJustFinishRef.current = false;
  }, [player]);
  const syncParty = useCallback(async (target: PartyPlaybackTarget) => {
    if (!partyModeRef.current) return;
    const track = target.queue[target.index];
    if (!track || !(track.audio_url?.trim?.()??'')) throw new Error('Party song is unavailable.');
    const generation = ++partySyncGeneration.current;
    const key = `${target.id}:${target.index}:${track.id}`;
    const changed = partyTrackRef.current !== key;
    if (changed) {
      invalidateRadio();
      player.pause();
      player.replace({ uri: track.audio_url });
      partyTrackRef.current = key;
      setCurrentTrack(track);setCurrentPodcast(null);setCurrentEpisode(null);setPodcastQueue([]);
      setPlayableKind('music');setQueue([...target.queue]);setCurrentIndex(target.index);
      setSource({type:'party',id:target.id,title:'Listening party'});
      setLocalPlaybackError(null);beginTrackedSession('music',track.id);
    }
    const status = nativeStatusRef.current;
    const requestedPosition = Math.max(0, target.positionSeconds);
    const position = !changed && status.duration > 0 ? Math.min(status.duration, requestedPosition) : requestedPosition;
    if (changed || Math.abs(status.currentTime - position) > (target.playing ? 1.5 : 0.25)) {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([player.seekTo(position),new Promise<never>((_,reject)=>{
          timeout=setTimeout(()=>reject(new Error('Audio is still buffering. Reconnecting…')),5000);
        })]);
      } finally { if(timeout)clearTimeout(timeout); }
    }
    if (!partyModeRef.current || generation !== partySyncGeneration.current) return;
    // A finished track waits for the host's next-track action; never restart it locally.
    if (target.playing && !(status.didJustFinish && !changed && position >= Math.max(0, status.duration - 0.25))) player.play();
    else player.pause();
  }, [beginTrackedSession,invalidateRadio,player]);

  const activeAd = useMemo<ActiveAdDisplayState | null>(() => {
    if (!activeAdBreak) {
      return null;
    }

    const timing = computeAdTiming({
      playerPositionSeconds: playerStatus.currentTime,
      playerDurationSeconds: playerStatus.duration,
      creativeDurationSeconds: activeAdBreak.ad.duration_seconds,
    });

    return {
      ad: activeAdBreak.ad,
      isLoading: activeAdBreak.isLoading,
      ...timing,
    };
  }, [activeAdBreak, playerStatus.currentTime, playerStatus.duration]);

  const playbackError = activeAd
    ? null
    : (localPlaybackError ?? (
      playerStatus.error && currentTrack?.audius
        ? "This Audius track is unavailable right now."
        : playerStatus.error ?? null
    ));

  const hasPrevious =
    !activeAd &&
    adjacentQueueIndex(queueOrder, currentIndex, -1, repeatMode) >= 0;

  const hasNext =
    !activeAd &&
    (adjacentQueueIndex(queueOrder, currentIndex, 1, repeatMode) >= 0 ||
      (playableKind === "music" &&
        !currentTrack?.audius &&
        autoplayEnabled &&
        repeatMode === "off" &&
        !radioBusy));

  const positionSeconds = activeAd
    ? activeAd.positionSeconds
    : Number.isFinite(playerStatus.currentTime)
      ? Math.max(0, playerStatus.currentTime)
      : 0;

  const durationSeconds = activeAd
    ? activeAd.durationSeconds
    : Number.isFinite(playerStatus.duration)
      ? Math.max(0, playerStatus.duration)
      : 0;

  const progress = activeAd
    ? activeAd.progress
    : durationSeconds > 0
      ? Math.min(1, Math.max(0, positionSeconds / durationSeconds))
      : 0;

  const persistLastMusicPlayback = useCallback(
    (userIDOverride?: string | null) => {
      const userID =
        userIDOverride ??
        (user?.id !== undefined && user?.id !== null
          ? String(user.id)
          : playbackUserIDRef.current);

      if (
        !userID ||
        !currentTrack ||
        currentTrack.audius ||
        queue.some((track) => Boolean(track.audius)) ||
        playableKind !== "music" ||
        activeAdBreakRef.current ||
        pendingAdTargetRef.current
      ) {
        return;
      }

      const safeQueue = queue.length > 0 ? [...queue] : [currentTrack];

      const safeIndex =
        currentIndex >= 0 && currentIndex < safeQueue.length
          ? currentIndex
          : Math.max(
              0,
              safeQueue.findIndex((track) => track.id === currentTrack.id),
            );

      const snapshot: PersistedMusicPlayback = {
        version: 1,
        track: currentTrack,
        queue: safeQueue,
        currentIndex: safeIndex,
        source,
        positionSeconds: Number.isFinite(playerStatus.currentTime)
          ? Math.max(0, playerStatus.currentTime)
          : 0,
        shuffleEnabled,
        repeatMode,
        savedAt: new Date().toISOString(),
      };

      void AsyncStorage.setItem(
        lastMusicPlaybackKey(userID),
        JSON.stringify(snapshot),
      ).catch(() => {
        // Playback persistence must never interrupt listening.
      });
    },
    [
      currentIndex,
      currentTrack,
      playableKind,
      playerStatus.currentTime,
      queue,
      repeatMode,
      shuffleEnabled,
      source,
      user?.id,
    ],
  );

  /*
   * Keep the latest music snapshot reasonably fresh without
   * writing to AsyncStorage on every 500 ms player update.
   */
  useEffect(() => {
    if (
      authStatus !== "authenticated" ||
      !user?.id ||
      !currentTrack ||
      playableKind !== "music"
    ) {
      return;
    }

    const userID = String(user.id);

    playbackUserIDRef.current = userID;

    persistLastMusicPlayback(userID);

    const interval = setInterval(() => {
      persistLastMusicPlayback(userID);
    }, 3000);

    return () => {
      clearInterval(interval);
    };
  }, [
    authStatus,
    currentTrack,
    playableKind,
    persistLastMusicPlayback,
    user?.id,
  ]);

  /*
   * Restore the last song for the authenticated user.
   *
   * Restoration is intentionally paused. The MiniPlayer is visible,
   * but playback only resumes after the user taps Play.
   */
  useEffect(() => {
    if (authStatus !== "authenticated" || !user?.id) {
      return;
    }

    const userID = String(user.id);

    playbackUserIDRef.current = userID;

    if (restoredUserIDRef.current === userID) {
      return;
    }

    restoredUserIDRef.current = userID;

    let cancelled = false;

    void (async () => {
      try {
        const raw = await AsyncStorage.getItem(lastMusicPlaybackKey(userID));

        if (!raw || cancelled || partyModeRef.current) {
          return;
        }

        const snapshot = JSON.parse(raw) as PersistedMusicPlayback;

        if (
          snapshot.version !== 1 ||
          !snapshot.track ||
          !snapshot.track.audio_url?.trim?.()
        ) {
          return;
        }

        const restoredQueue =
          Array.isArray(snapshot.queue) && snapshot.queue.length > 0
            ? snapshot.queue
            : [snapshot.track];

        let restoredIndex = snapshot.currentIndex;

        if (
          !Number.isInteger(restoredIndex) ||
          restoredIndex < 0 ||
          restoredIndex >= restoredQueue.length ||
          restoredQueue[restoredIndex]?.id !== snapshot.track.id
        ) {
          restoredIndex = restoredQueue.findIndex(
            (track) => track.id === snapshot.track.id,
          );
        }

        if (restoredIndex < 0) {
          restoredIndex = 0;
        }

        if (cancelled || partyModeRef.current) {
          return;
        }

        setCurrentTrack(snapshot.track);
        setCurrentPodcast(null);
        setCurrentEpisode(null);
        setPodcastQueue([]);
        setPlayableKind("music");

        setQueue(restoredQueue);
        setCurrentIndex(restoredIndex);
        setSource(snapshot.source ?? null);

        setShuffleEnabled(Boolean(snapshot.shuffleEnabled));
        setRepeatMode(snapshot.repeatMode ?? "off");

        setLocalPlaybackError(null);

        if (musicQualityPromiseRef.current) {
          await musicQualityPromiseRef.current;
        }
        const restoredSelection = selectMusicStream(
          snapshot.track,
          musicQualityRef.current,
          failedDataSaverByTrackRef.current,
        );
        activeStreamSelectionRef.current = restoredSelection;

        player.replace({
          uri: restoredSelection.url,
        });

        const restoredPosition = Number.isFinite(snapshot.positionSeconds)
          ? Math.max(0, snapshot.positionSeconds)
          : 0;

        if (restoredPosition > 0) {
          await player.seekTo(restoredPosition);
        }

        if (cancelled || partyModeRef.current) {
          return;
        }

        /*
         * Do not autoplay restored music.
         */
        player.pause();

        beginTrackedSession("music", snapshot.track.id);
      } catch {
        /*
         * Invalid or stale local playback state must never
         * block authentication or Home rendering.
         */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authStatus, beginTrackedSession, user?.id]);

  useEffect(() => {
    const previousStatus = previousAuthStatusRef.current;

    previousAuthStatusRef.current = authStatus;

    if (
      previousStatus === "authenticated" &&
      authStatus === "unauthenticated"
    ) {
      /*
       * Save before clearing the in-memory player.
       * The persisted snapshot belongs to the previous user.
       */
      persistLastMusicPlayback(playbackUserIDRef.current);

      restoredUserIDRef.current = null;

      clear();
    }
  }, [authStatus, clear, persistLastMusicPlayback]);

  const queueEditSnapshot = useRef({queue, currentIndex, queueOrder, partyMode, playableKind});
  queueEditSnapshot.current = {queue, currentIndex, queueOrder, partyMode, playableKind};
  const upcomingQueue = useMemo(() => queueOrder.slice(queueOrder.indexOf(currentIndex) + 1).map(index => ({track: queue[index], index})).filter(item => item.track), [queue, queueOrder, currentIndex]);
  const editUpcoming = useCallback((operation: (items: MusicTrack[], current: number, order: number[]) => boolean) => {
    const snapshot = queueEditSnapshot.current;
    if (snapshot.partyMode || snapshot.playableKind !== 'music') return;
    const items = snapshot.queueOrder.map(index => snapshot.queue[index]);
    const current = snapshot.queueOrder.indexOf(snapshot.currentIndex);
    if (current < 0 || !operation(items, current, snapshot.queueOrder)) return;
    invalidateRadio();
    // Explicit edits adopt the displayed playback order and switch shuffle off.
    const order = items.map((_, index) => index);
    queueEditSnapshot.current = {...snapshot, queue: items, currentIndex: current, queueOrder: order};
    setShuffleEnabled(false); setQueue(items); setCurrentIndex(current);
  }, [invalidateRadio]);
  const enqueueTrack = useCallback((track: MusicTrack, next = false) => {
    if (queueEditSnapshot.current.partyMode || !track?.audio_url?.trim?.()) return;
    if (queueEditSnapshot.current.playableKind !== 'music') {
      play({track, queue: [track], startIndex: 0, source: {type: 'library'}}); return;
    }
    editUpcoming((items, current) => {items.splice(next ? current + 1 : items.length, 0, track); return true;});
  }, [editUpcoming, play]);
  const clearUpcomingQueue = useCallback(() => {
    editUpcoming((items, current) => {
      if (current >= items.length - 1) return false;
      items.splice(current + 1);
      return true;
    });
  }, [editUpcoming]);
  const removeQueuedTrack = useCallback((index: number) => editUpcoming((items, current, order) => {
    const position = order.indexOf(index); if (position <= current) return false;
    items.splice(position, 1); return true;
  }), [editUpcoming]);
  const moveQueuedTrack = useCallback((index: number, direction: -1 | 1) => editUpcoming((items, current, order) => {
    const position = order.indexOf(index), target = position + direction;
    if (position <= current || target <= current || target >= items.length) return false;
    [items[position], items[target]] = [items[target], items[position]]; return true;
  }), [editUpcoming]);
  const moveQueuedTrackTo = useCallback((index: number, upcomingPosition: number) => editUpcoming((items, current, order) => {
    const position = order.indexOf(index), target = current + 1 + upcomingPosition;
    if (!Number.isInteger(upcomingPosition) || position <= current || target <= current || target >= items.length || position === target) return false;
    const [track] = items.splice(position, 1); items.splice(target, 0, track); return true;
  }), [editUpcoming]);
  const playQueuedTrack = useCallback((index: number) => {
    const snapshot = queueEditSnapshot.current;
    if (snapshot.partyMode || snapshot.playableKind !== 'music' || !Number.isInteger(index) || !snapshot.queue[index]) return;
    playQueueIndex(index);
  }, [playQueueIndex]);

  const value = useMemo<PlaybackContextValue>(
    () => ({
      upcomingQueue, enqueueTrack, removeQueuedTrack, clearUpcomingQueue, moveQueuedTrack, moveQueuedTrackTo, playQueuedTrack,
      sleepMode,sleepRemainingSeconds,setSleepTimer,
      crossfadeSeconds,crossfadeActive,setCrossfadeSeconds,
      musicQuality, setMusicQuality,
      audioPlayer: player,
      partyMode, didJustFinish: playerStatus.didJustFinish, enterParty, exitParty, suspendParty, syncParty,
      autoplayEnabled, radioBusy, radioError,
      toggleAutoplay: partyMode ? () => {} : toggleAutoplay,
      startRadio: partyMode ? async () => {} : startRadio,
      retryRadio: partyMode ? async () => {} : retryRadio,
      currentTrack,
      currentPodcast,
      currentEpisode,
      playableKind,
      activeAd,
      queue,
      currentIndex,
      source,

      isLoaded: playerStatus.isLoaded,

      isPlaying: playerStatus.playing,

      isBuffering: playerStatus.isBuffering,

      playbackError,

      positionSeconds,
      durationSeconds,
      progress,

      hasPrevious,
      hasNext,
      shuffleEnabled,
      repeatMode,
      toggleShuffle: partyMode ? () => {} : toggleShuffle,
      cycleRepeatMode: partyMode ? () => {} : cycleRepeatMode,

      play: partyMode ? () => {} : play,
      playPodcastEpisode: partyMode ? () => {} : playPodcastEpisode,
      resume: partyMode ? () => {} : resume,
      pause: partyMode ? () => {} : pause,
      togglePlayPause: partyMode ? () => {} : togglePlayPause,
      seek: partyMode ? async () => {} : seek,
      previous: partyMode ? () => {} : previous,
      next: partyMode ? () => {} : next,
      retry: partyMode ? () => {} : retry,
      clear: partyMode ? () => {} : clear,
    }),
    [
      upcomingQueue, enqueueTrack, removeQueuedTrack, clearUpcomingQueue, moveQueuedTrack, moveQueuedTrackTo, playQueuedTrack,
      sleepMode,sleepRemainingSeconds,setSleepTimer,
      crossfadeSeconds,crossfadeActive,setCrossfadeSeconds,musicQuality,setMusicQuality,player,
      partyMode, playerStatus.didJustFinish, enterParty, exitParty, suspendParty, syncParty,
      autoplayEnabled, radioBusy, radioError, toggleAutoplay, startRadio, retryRadio,
      currentTrack,
      currentPodcast,
      currentEpisode,
      playableKind,
      activeAd,
      queue,
      currentIndex,
      source,
      playerStatus.isLoaded,
      playerStatus.playing,
      playerStatus.isBuffering,
      playbackError,
      positionSeconds,
      durationSeconds,
      progress,
      hasPrevious,
      hasNext,
      shuffleEnabled,
      repeatMode,
      toggleShuffle,
      cycleRepeatMode,
      play,
      playPodcastEpisode,
      resume,
      pause,
      togglePlayPause,
      seek,
      previous,
      next,
      retry,
      clear,
    ],
  );

  return (
    <PlaybackContext.Provider value={value}>
      {children}
    </PlaybackContext.Provider>
  );
}

export function usePlayback() {
  const context = useContext(PlaybackContext);

  if (!context) {
    throw new Error("usePlayback must be used within PlaybackProvider");
  }

  return context;
}
