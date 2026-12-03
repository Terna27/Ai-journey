import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  Keyboard,
  Platform,
  Alert,
  TextInput,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  Linking,
} from "react-native";
import { useEventListener } from "expo";
import { VideoView, useVideoPlayer } from "expo-video";
import { Ionicons, MaterialIcons } from "@expo/vector-icons";
import { createReelComment } from "../../api/reels";
import { recordAdEvent } from "../../api/ads";

import { useReelViewTracking } from "../../hooks/useReelViewTracking";
import type { ReelFeedItem, ReelLiveBroadcast } from "../../types/reel";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../../navigation/types";
import { ReelSocialFollowButton } from "./ReelSocialFollowButton";
import {
  REEL_CONTROLS_AUTO_HIDE_MS,
  REEL_SEEK_SECONDS,
  seekReelPlayer,
} from "../../utils/reelPlaybackControls";
import {
  evaluateOrganicPlayCompletion,
  shouldTriggerRepeatedPlayAd,
} from "../../utils/reelsAdCoordinator";
import {
  buildLiveRoomParams,
  formatScheduledStart,
  resolveReelLiveState,
} from "../../utils/reelsLiveIntegration";

type Props = {
  item: ReelFeedItem;
  active: boolean;
  screenFocused: boolean;
  height: number;
  onArtistPress?: (artistID: number) => void;
  onCreatorPress?: (userID: number, name: string) => void;
  ownUserID?: number | null;
  signedIn?: boolean;
  onSocialLogin?: () => void;
  onMusicPress?: (item: ReelFeedItem) => void;
  onLikePress?: (item: ReelFeedItem) => void;
  onSavePress?: (item: ReelFeedItem) => void;
  onFollowPress?: (item: ReelFeedItem) => void;
  onCommentPress?: (item: ReelFeedItem) => void;
  onInlineCommentAuth?: (item: ReelFeedItem) => boolean;
  onCommentCreated?: (reelID: number) => void;
  onSharePress?: (item: ReelFeedItem) => void;
  ownArtistID?: number | null;
  initialElapsedSeconds?: number;
  onAdProgressUpdate?: (campaignID: number, elapsedSeconds: number) => void;
  onAdSkip?: () => void;
  onAdLockChange?: (locked: boolean) => void;
  onRepeatedPlayTrigger?: (reelID: number) => void;
  restartTrigger?: number;
};

function countLabel(value: number) {
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  }

  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(value >= 10_000 ? 0 : 1)}K`;
  }

  return String(value);
}

export { formatScheduledStart, buildLiveRoomParams };

export function ReelCard({
  item,
  active,
  screenFocused,
  height,
  onArtistPress,
  onCreatorPress,
  ownUserID,
  signedIn = false,
  onSocialLogin,
  onMusicPress,
  onLikePress,
  onSavePress,
  onFollowPress,
  onCommentPress,
  onInlineCommentAuth,
  onCommentCreated,
  onSharePress,
  ownArtistID,
  initialElapsedSeconds,
  onAdProgressUpdate,
  onAdSkip,
  onAdLockChange,
  onRepeatedPlayTrigger,
  restartTrigger,
}: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const isNavigatingToLiveRef = useRef(false);
  const isSponsored = Boolean(item.is_sponsored && item.ad);
  const campaignID = item.ad?.campaign_id;
  const { isLive, isScheduled, liveBroadcast } = resolveReelLiveState(item);

  const [manuallyPaused, setManuallyPaused] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState);
  const controlsHideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSeekRef = useRef<{ targetSeconds: number; timestamp: number } | null>(null);

  const clearControlsHideTimer = useCallback(() => {
    if (controlsHideTimeoutRef.current !== null) {
      clearTimeout(controlsHideTimeoutRef.current);
      controlsHideTimeoutRef.current = null;
    }
  }, []);

  const scheduleControlsHide = useCallback(() => {
    clearControlsHideTimer();
    controlsHideTimeoutRef.current = setTimeout(() => {
      controlsHideTimeoutRef.current = null;
      setControlsVisible(false);
    }, REEL_CONTROLS_AUTO_HIDE_MS);
  }, [clearControlsHideTimer]);

  useEffect(() => {
    return () => {
      clearControlsHideTimer();
    };
  }, [clearControlsHideTimer]);

  const initialUnlocked = Boolean(isSponsored && (initialElapsedSeconds ?? 0) >= 5);
  const [isUnlocked, setIsUnlocked] = useState(initialUnlocked);
  const [elapsedPlaybackMs, setElapsedPlaybackMs] = useState(
    isSponsored ? Math.min(5000, Math.round((initialElapsedSeconds ?? 0) * 1000)) : 0
  );

  const unlockedRef = useRef(initialUnlocked);
  const accumulatedPlaybackMsRef = useRef(
    isSponsored ? Math.min(5000, Math.round((initialElapsedSeconds ?? 0) * 1000)) : 0
  );
  const campaignIDRef = useRef(campaignID);
  const onAdProgressUpdateRef = useRef(onAdProgressUpdate);
  const onAdLockChangeRef = useRef(onAdLockChange);
  const onAdSkipRef = useRef(onAdSkip);
  const lastNotifiedLockRef = useRef<boolean | null>(null);

  useEffect(() => {
    campaignIDRef.current = campaignID;
    onAdProgressUpdateRef.current = onAdProgressUpdate;
    onAdLockChangeRef.current = onAdLockChange;
    onAdSkipRef.current = onAdSkip;
  }, [campaignID, onAdLockChange, onAdProgressUpdate, onAdSkip]);

  // Organic full-play tracking refs
  const consecutiveOrganicPlaysRef = useRef(0);
  const organicLoopPlaybackMsRef = useRef(0);
  const lastOrganicTickRef = useRef(Date.now());
  const loopDisqualifiedRef = useRef(false);
  const lastObservedOrganicPosRef = useRef<number | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      setAppState(nextState);
    });
    return () => {
      sub.remove();
    };
  }, []);

  // Reset consecutive play count and transient seek/control state when reel changes or becomes inactive
  useEffect(() => {
    consecutiveOrganicPlaysRef.current = 0;
    organicLoopPlaybackMsRef.current = 0;
    loopDisqualifiedRef.current = false;
    lastObservedOrganicPosRef.current = null;
    pendingSeekRef.current = null;
    if (!active) {
      clearControlsHideTimer();
      setControlsVisible(false);
    }
  }, [active, clearControlsHideTimer, item.reel.id]);

  useEffect(() => {
    if (isSponsored && (initialElapsedSeconds ?? 0) >= 5 && !unlockedRef.current) {
      unlockedRef.current = true;
      accumulatedPlaybackMsRef.current = 5000;
      setElapsedPlaybackMs(5000);
      setIsUnlocked(true);
    }
  }, [initialElapsedSeconds, isSponsored]);

  useEffect(() => {
    if (!isSponsored) {
      return;
    }
    const locked = active && !isUnlocked;
    if (lastNotifiedLockRef.current !== locked) {
      lastNotifiedLockRef.current = locked;
      onAdLockChangeRef.current?.(locked);
    }
  }, [active, isSponsored, isUnlocked]);

  // SalemxInlineCommentComposerV1
  const [commentText, setCommentText] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  // SalemxKeyboardLiftV1: lift the playing video and composer while typing.
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvent, (event) => {
      setKeyboardHeight(Math.max(0, event.endCoordinates.height));
    });
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const [sendingComment, setSendingComment] = useState(false);
  const commentInput = useRef<TextInput>(null);
  const sendInlineComment = async () => {
    const body = commentText.trim();
    if (!body || sendingComment || !active || !screenFocused) return;
    if (onInlineCommentAuth && !onInlineCommentAuth(item)) return;
    setSendingComment(true);
    try {
      await createReelComment(item.reel.id, body);
      setCommentText("");
      Keyboard.dismiss();
      setEmojiOpen(false);
      onCommentCreated?.(item.reel.id);
    } catch {
      Alert.alert("Comment not sent", "Please try again.");
    } finally {
      setSendingComment(false);
    }
  };

  const videoURL = item.reel.video_url.trim();

  const player = useVideoPlayer(videoURL, (instance) => {
    instance.loop = true;
    instance.muted = false;
    instance.timeUpdateEventInterval = 0.1;
  });

  // Restart reel at beginning if requested by parent (after repeated-play ad completes/skips)
  useEffect(() => {
    if (restartTrigger && restartTrigger > 0 && active && screenFocused && !isSponsored) {
      try {
        player.currentTime = 0;
        player.play();
        clearControlsHideTimer();
        setControlsVisible(false);
        setManuallyPaused(false);
        pendingSeekRef.current = null;
        consecutiveOrganicPlaysRef.current = 0;
        organicLoopPlaybackMsRef.current = 0;
        loopDisqualifiedRef.current = false;
        lastObservedOrganicPosRef.current = 0;
      } catch {
        // Player object safety
      }
    }
  }, [active, clearControlsHideTimer, isSponsored, player, restartTrigger, screenFocused]);

  // Track organic playback duration and disqualify seeking/backgrounding
  useEffect(() => {
    if (isSponsored || !active || !screenFocused || manuallyPaused || appState !== "active") {
      if (appState !== "active") {
        loopDisqualifiedRef.current = true;
      }
      return;
    }

    lastOrganicTickRef.current = Date.now();

    const interval = setInterval(() => {
      const now = Date.now();
      const delta = now - lastOrganicTickRef.current;
      lastOrganicTickRef.current = now;

      if (delta <= 0 || delta > 1000) {
        return;
      }

      try {
        const isPlaying = player.playing;
        const status = player.status;
        const currentSeconds = Number(player.currentTime);

        if (isPlaying && status === "readyToPlay" && Number.isFinite(currentSeconds)) {
          if (lastObservedOrganicPosRef.current !== null) {
            const posDelta = currentSeconds - lastObservedOrganicPosRef.current;
            // Seeking forward by > 1.8s or backward by > 1.0s disqualifies this loop
            if (posDelta > 1.8 || posDelta < -1.0) {
              loopDisqualifiedRef.current = true;
            }
          }
          lastObservedOrganicPosRef.current = currentSeconds;

          if (!loopDisqualifiedRef.current) {
            organicLoopPlaybackMsRef.current += delta;
          }
        }
      } catch {
        // Player object safety
      }
    }, 100);

    return () => {
      clearInterval(interval);
    };
  }, [active, appState, isSponsored, manuallyPaused, player, screenFocused]);

  const unlockAd = useCallback(() => {
    if (unlockedRef.current) {
      return;
    }
    unlockedRef.current = true;
    accumulatedPlaybackMsRef.current = 5000;
    setElapsedPlaybackMs(5000);
    setIsUnlocked(true);
    if (campaignIDRef.current) {
      onAdProgressUpdateRef.current?.(campaignIDRef.current, 5);
    }
  }, []);

  useEventListener(player, "playToEnd", () => {
    if (isSponsored) {
      unlockAd();
      onAdSkipRef.current?.();
      return;
    }

    if (!isSponsored && active && screenFocused && !manuallyPaused && appState === "active") {
      const durationSeconds = Number(player.duration);
      const isFullPlay = evaluateOrganicPlayCompletion({
        durationSeconds,
        loopPlaybackMs: organicLoopPlaybackMsRef.current,
        isDisqualified: loopDisqualifiedRef.current,
      });

      // Reset loop tracker for next loop
      organicLoopPlaybackMsRef.current = 0;
      loopDisqualifiedRef.current = false;
      lastObservedOrganicPosRef.current = 0;

      if (isFullPlay) {
        consecutiveOrganicPlaysRef.current += 1;
        if (shouldTriggerRepeatedPlayAd(consecutiveOrganicPlaysRef.current)) {
          consecutiveOrganicPlaysRef.current = 0;
          onRepeatedPlayTrigger?.(item.reel.id);
        }
      }
    }
  });

  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "error" && isSponsored) {
      unlockAd();
    }
  });

  useEffect(() => {
    if (!isSponsored || !active || !screenFocused || isUnlocked) {
      return;
    }

    const watchdog = setTimeout(() => {
      unlockAd();
    }, 6000);

    return () => {
      clearTimeout(watchdog);
    };
  }, [active, isSponsored, isUnlocked, screenFocused, unlockAd]);

  const lastPlaybackTickRef = useRef(Date.now());

  useEffect(() => {
    if (
      !isSponsored ||
      !active ||
      !screenFocused ||
      manuallyPaused ||
      isUnlocked ||
      appState !== "active"
    ) {
      return;
    }

    lastPlaybackTickRef.current = Date.now();

    const interval = setInterval(() => {
      const now = Date.now();
      const delta = now - lastPlaybackTickRef.current;
      lastPlaybackTickRef.current = now;

      if (delta <= 0 || delta > 1000) {
        return;
      }

      if (unlockedRef.current) {
        return;
      }

      try {
        const isPlaying = Boolean(player.playing);
        const status = player.status;
        const currentSeconds = Number(player.currentTime);
        const durationSeconds = Number(player.duration);

        if (
          Number.isFinite(durationSeconds) &&
          durationSeconds > 0 &&
          durationSeconds < 5 &&
          Number.isFinite(currentSeconds) &&
          currentSeconds >= durationSeconds - 0.2
        ) {
          unlockAd();
          return;
        }

        const isActivelyPlaying = isPlaying && status === "readyToPlay";

        if (isActivelyPlaying) {
          const next = Math.min(5000, accumulatedPlaybackMsRef.current + delta);
          accumulatedPlaybackMsRef.current = next;
          setElapsedPlaybackMs(next);

          if (campaignIDRef.current) {
            onAdProgressUpdateRef.current?.(campaignIDRef.current, next / 1000);
          }

          if (next >= 5000) {
            unlockAd();
          }
        }
      } catch {
        // Player object safety
      }
    }, 100);

    return () => {
      clearInterval(interval);
    };
  }, [
    active,
    appState,
    isSponsored,
    isUnlocked,
    manuallyPaused,
    player,
    screenFocused,
    unlockAd,
  ]);

  const handleSkipPress = () => {
    if (!isUnlocked) return;
    try {
      player.pause();
    } catch {
      // Ignore release errors
    }
    onAdSkip?.();
  };

  const shouldPlay = active && screenFocused && !manuallyPaused;

  const trackedPositionMSRef = useRef(0);
  const trackedDurationMSRef = useRef(item.reel.duration_ms || 0);

  useEffect(() => {
    if (!active || !screenFocused) {
      return;
    }

    const capturePlayerState = () => {
      try {
        const positionSeconds = Number(player.currentTime);

        if (Number.isFinite(positionSeconds) && positionSeconds >= 0) {
          trackedPositionMSRef.current = Math.round(positionSeconds * 1000);
        }

        const durationSeconds = Number(player.duration);

        if (Number.isFinite(durationSeconds) && durationSeconds > 0) {
          trackedDurationMSRef.current = Math.round(durationSeconds * 1000);
        }
      } catch {
        /*
         * expo-video may release its native shared object during
         * navigation/unmount. Tracking must never crash playback UI.
         */
      }
    };

    capturePlayerState();

    const interval = setInterval(capturePlayerState, 500);

    return () => {
      clearInterval(interval);
    };
  }, [active, player, screenFocused]);

  const getPositionMS = useCallback(() => {
    return trackedPositionMSRef.current;
  }, []);

  const getDurationMS = useCallback(() => {
    return trackedDurationMSRef.current;
  }, []);

  useReelViewTracking({
    reelID: item.reel.id,
    active: active && !item.is_sponsored,
    screenFocused,
    paused: manuallyPaused,
    getPositionMS,
    getDurationMS,
  });

  const hasRecordedImpression = useRef(false);

  useEffect(() => {
    if (
      !item.is_sponsored ||
      !item.ad ||
      !active ||
      !screenFocused ||
      hasRecordedImpression.current
    ) {
      return;
    }

    const timer = setTimeout(() => {
      if (hasRecordedImpression.current) return;
      hasRecordedImpression.current = true;
      const idempotencyKey = `imp-reel-${item.ad!.campaign_id}-${item.ad!.creative_id}-${Date.now()}`;
      void recordAdEvent({
        campaign_id: item.ad!.campaign_id,
        creative_id: item.ad!.creative_id,
        placement: item.ad!.placement || "reels_feed_video",
        placement_id: item.ad!.placement_id,
        event_type: "impression",
        idempotency_key: idempotencyKey,
        visibility_percentage: 100,
        duration_ms: 1000,
      }).catch(() => {});
    }, 1000);

    return () => {
      clearTimeout(timer);
    };
  }, [active, item.ad, item.is_sponsored, screenFocused]);

  useEffect(() => {
    if (!active || !screenFocused) {
      clearControlsHideTimer();
      setControlsVisible(false);
      player.pause();
      return;
    }

    if (!manuallyPaused) {
      player.play();
    }
  }, [active, clearControlsHideTimer, manuallyPaused, player, screenFocused]);

  useEffect(() => {
    if (active) {
      clearControlsHideTimer();
      setControlsVisible(false);
      setManuallyPaused(false);
      pendingSeekRef.current = null;
    }
  }, [active, clearControlsHideTimer]);

  const handleAdClick = useCallback(async () => {
    if (!item.ad) return;
    const dest = item.ad.destination_url?.trim();
    if (!dest) return;

    const clickKey = `click-reel-${item.ad.campaign_id}-${item.ad.creative_id}-${Date.now()}`;
    void recordAdEvent({
      campaign_id: item.ad.campaign_id,
      creative_id: item.ad.creative_id,
      placement: item.ad.placement || "reels_feed_video",
      placement_id: item.ad.placement_id,
      event_type: "click",
      idempotency_key: clickKey,
      metadata: { target_url: dest },
    }).catch(() => {});

    try {
      const supported = await Linking.canOpenURL(dest);
      if (supported) {
        await Linking.openURL(dest);
      } else {
        Alert.alert("Unable to open link", dest);
      }
    } catch {
      Alert.alert("Unable to open link", dest);
    }
  }, [item.ad]);

  const artist = item.artist;
  const creator = item.creator;

  const displayName =
    item.is_sponsored && (item.ad?.name || item.ad?.advertiser_name)
      ? item.ad.name || item.ad.advertiser_name
      : artist?.name?.trim() || creator?.name?.trim() || "Salem-X Creator";

  const avatar =
    artist?.profile_image_url?.trim() || creator?.avatar?.trim() || null;

  const openArtist = () => {
    if (item.is_sponsored) {
      void handleAdClick();
      return;
    }
    if (creator?.user_id && onCreatorPress) {
      onCreatorPress(creator.user_id, displayName);
    } else if (item.reel.creator_user_id && onCreatorPress) {
      onCreatorPress(item.reel.creator_user_id, displayName);
    }
  };

  const handleJoinLive = useCallback(() => {
    if (isNavigatingToLiveRef.current) {
      return;
    }

    const live = item.live_broadcast;
    if (!live || live.status !== "LIVE") {
      return;
    }

    isNavigatingToLiveRef.current = true;

    // Explicitly pause the Reel before navigating away so audio does not collide with LiveKit
    try {
      player.pause();
    } catch {
      // expo-video safety
    }

    try {
      navigation.navigate("LiveRoom", buildLiveRoomParams(live));
    } catch {
      // Navigation safety
    }

    // Reset navigation lock after transition delay to prevent rapid double-tap navigation
    setTimeout(() => {
      isNavigatingToLiveRef.current = false;
    }, 1200);
  }, [item.live_broadcast, navigation, player]);

  const handleScheduledPress = useCallback(() => {
    const live = item.live_broadcast;
    if (!live) {
      return;
    }

    const formattedTime = formatScheduledStart(live.scheduled_start_at);

    Alert.alert(
      "Upcoming Live Broadcast",
      `"${live.episode_title}"\nPodcast: ${live.podcast_title}\nScheduled: ${formattedTime}`,
      [{ text: "OK" }]
    );
  }, [item.live_broadcast]);

  const togglePlayback = () => {
    if (!active || !screenFocused) {
      return;
    }

    clearControlsHideTimer();

    if (manuallyPaused) {
      setControlsVisible(false);
      setManuallyPaused(false);
      player.play();
      return;
    }

    setControlsVisible(true);
    setManuallyPaused(true);
    player.pause();
  };

  const handleBackdropPress = () => {
    if (!active || !screenFocused) {
      return;
    }

    if (manuallyPaused) {
      clearControlsHideTimer();
      setControlsVisible(false);
      setManuallyPaused(false);
      player.play();
      return;
    }

    if (controlsVisible) {
      clearControlsHideTimer();
      setControlsVisible(false);
      return;
    }

    setControlsVisible(true);
    scheduleControlsHide();
  };

  const handleSeekBy = (deltaSeconds: number) => {
    if (!active || !screenFocused) {
      return;
    }

    const recentPendingSeek = pendingSeekRef.current;
    const overrideCurrentSeconds =
      recentPendingSeek && Date.now() - recentPendingSeek.timestamp < 400
        ? recentPendingSeek.targetSeconds
        : undefined;

    try {
      const result = seekReelPlayer({
        active,
        screenFocused,
        player,
        trackedPositionMS: trackedPositionMSRef.current,
        trackedDurationMS: trackedDurationMSRef.current,
        reelDurationMS: item.reel.duration_ms,
        deltaSeconds,
        overrideCurrentSeconds,
      });

      if (result.sought && result.targetSeconds !== null) {
        pendingSeekRef.current = {
          targetSeconds: result.targetSeconds,
          timestamp: Date.now(),
        };
        trackedPositionMSRef.current = Math.round(result.targetSeconds * 1000);
        lastObservedOrganicPosRef.current = result.targetSeconds;
        loopDisqualifiedRef.current = true;
      }
    } catch {
      // expo-video may release its native shared object during navigation/unmount.
    }

    if (manuallyPaused) {
      clearControlsHideTimer();
      setControlsVisible(true);
    } else {
      setControlsVisible(true);
      scheduleControlsHide();
    }
  };

  const showCenterControls = active && screenFocused && (manuallyPaused || controlsVisible);

  return (
    <View style={[styles.container, { height }]}>
      {/* SalemxLetterboxVideoRegion: top 15%, video 63%, bottom 22%. */}
      <View style={[styles.videoRegion, keyboardHeight > 0 && {
        bottom: keyboardHeight + height * 0.08,
      }]}>
        {item.reel.poster_url ? (
          <Image
            source={{ uri: item.reel.poster_url }}
            resizeMode="contain"
            style={StyleSheet.absoluteFill}
          />
        ) : null}

        <VideoView
          player={player}
          nativeControls={false}
          contentFit="contain"
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: videoReady ? 1 : 0,
            },
          ]}
          onFirstFrameRender={() => {
            setVideoReady(true);
          }}
        />

        {/* SalemxTapToPauseOverlay: above native video, below interactive controls. */}
        <Pressable
          accessibilityLabel={
            manuallyPaused
              ? "Play Reel"
              : controlsVisible
                ? "Hide Reel playback controls"
                : "Show Reel playback controls"
          }
          accessibilityRole="button"
          onPress={handleBackdropPress}
          style={StyleSheet.absoluteFill}
        />

        {!videoReady && active ? (
          <View pointerEvents="none" style={styles.loading}>
            <ActivityIndicator size="small" color="#FFFFFF" />
          </View>
        ) : null}

        {showCenterControls ? (
          <View pointerEvents="box-none" style={styles.centerControlsOverlay}>
            <View pointerEvents="box-none" style={styles.centerControlsRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back 5 seconds"
                onPress={() => handleSeekBy(-REEL_SEEK_SECONDS)}
                style={({ pressed }) => [
                  styles.seekCircle,
                  pressed && styles.centerControlPressed,
                ]}
              >
                <MaterialIcons name="replay-5" size={28} color="#FFFFFF" />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={manuallyPaused ? "Play Reel" : "Pause Reel"}
                onPress={togglePlayback}
                style={({ pressed }) => [
                  styles.playCircle,
                  pressed && styles.centerControlPressed,
                ]}
              >
                <Ionicons
                  name={manuallyPaused ? "play" : "pause"}
                  size={28}
                  color="#FFFFFF"
                  style={manuallyPaused ? styles.playIconOffset : undefined}
                />
              </Pressable>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Forward 5 seconds"
                onPress={() => handleSeekBy(REEL_SEEK_SECONDS)}
                style={({ pressed }) => [
                  styles.seekCircle,
                  pressed && styles.centerControlPressed,
                ]}
              >
                <MaterialIcons name="forward-5" size={28} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>

      <View pointerEvents="box-none" style={[
        styles.content,
        keyboardHeight > 0 && { bottom: keyboardHeight + 12 },
      ]}>
        <View pointerEvents="box-none" style={styles.details}>
          <View style={styles.creatorRow}>
            {/* Avatar (with LIVE ring & badge when creator is broadcasting) */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                isLive
                  ? `Join live broadcast by ${displayName}`
                  : `View ${displayName}'s profile`
              }
              accessibilityHint={
                isLive ? "Navigates to live audio room" : "Opens creator profile"
              }
              disabled={!item.reel.creator_user_id && !item.is_sponsored}
              onPress={isLive ? handleJoinLive : openArtist}
              style={({ pressed }) => [
                styles.avatarPressable,
                pressed && styles.pressed,
              ]}
              hitSlop={4}
            >
              <View
                style={[
                  styles.avatarWrapper,
                  isLive && styles.avatarWrapperLive,
                ]}
              >
                {avatar ? (
                  <Image source={{ uri: avatar }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarFallbackText}>
                      {displayName.slice(0, 1).toUpperCase()}
                    </Text>
                  </View>
                )}
              </View>

              {isLive ? (
                <View style={styles.avatarLiveBadge}>
                  <Text style={styles.avatarLiveBadgeText}>LIVE</Text>
                </View>
              ) : null}
            </Pressable>

            {/* Creator Name */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`View ${displayName}'s profile`}
              disabled={!item.reel.creator_user_id && !item.is_sponsored}
              onPress={openArtist}
              style={({ pressed }) => [
                styles.creatorNamePressable,
                pressed && styles.pressed,
              ]}
              hitSlop={4}
            >
              <Text numberOfLines={1} style={styles.creatorName}>
                {displayName}
              </Text>
            </Pressable>

            {/* LIVE Badge */}
            {isLive ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Join live broadcast: ${liveBroadcast?.title || displayName}`}
                accessibilityHint="Opens live audio room"
                onPress={handleJoinLive}
                style={({ pressed }) => [
                  styles.liveChip,
                  pressed && styles.pressed,
                ]}
                hitSlop={6}
              >
                <View style={styles.liveDot} />
                <Text style={styles.liveChipText}>LIVE</Text>
              </Pressable>
            ) : null}

            {/* SCHEDULED Badge */}
            {isScheduled && liveBroadcast ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Upcoming live broadcast: ${liveBroadcast.title || displayName}. Starts ${formatScheduledStart(liveBroadcast.scheduled_start_at)}`}
                accessibilityHint="Shows live stream schedule details"
                onPress={handleScheduledPress}
                style={({ pressed }) => [
                  styles.scheduledChip,
                  pressed && styles.pressed,
                ]}
                hitSlop={6}
              >
                <Ionicons
                  name="calendar-outline"
                  size={11}
                  color="#FFD700"
                  style={{ marginRight: 3 }}
                />
                <Text style={styles.scheduledChipText}>
                  {`Live ${formatScheduledStart(liveBroadcast.scheduled_start_at)}`}
                </Text>
              </Pressable>
            ) : null}

            {/* Sponsored badge or Follow button */}
            {item.is_sponsored ? (
              <View style={styles.sponsoredBadge}>
                <Text style={styles.sponsoredBadgeText}>Sponsored</Text>
              </View>
            ) : (
              <ReelSocialFollowButton
                userID={item.reel.creator_user_id}
                ownUserID={ownUserID}
                signedIn={signedIn}
                onLogin={() => onSocialLogin?.()}
              />
            )}

            {!item.is_sponsored && artist?.id ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="View artist profile"
                onPress={openArtist}
                style={({ pressed }) => [pressed && styles.pressed]}
              >
                <Text style={styles.artistArrow}>›</Text>
              </Pressable>
            ) : null}
          </View>

          {item.reel.caption ? (
            <View pointerEvents="none">
              <Text numberOfLines={3} style={styles.caption}>
                {item.reel.caption}
              </Text>
            </View>
          ) : null}

          {item.is_sponsored && item.ad?.destination_url ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.ad.cta_label || "Learn More"} - Sponsored link`}
              onPress={() => { void handleAdClick(); }}
              style={({ pressed }) => [
                styles.ctaButton,
                pressed && styles.ctaButtonPressed,
              ]}
            >
              <Text style={styles.ctaButtonText}>
                {item.ad.cta_label || "Learn More"}
              </Text>
              <Ionicons
                name="open-outline"
                size={14}
                color="#FFFFFF"
                style={{ marginLeft: 6 }}
              />
            </Pressable>
          ) : null}

          {!item.is_sponsored && item.music ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Play full song ${item.music.title}`}
              onPress={() => {
                /*
                 * Explicitly stop the Reel before handing playback
                 * to Salem-X's normal music player.
                 */
                if (active && screenFocused) {
                  setManuallyPaused(true);

                  try {
                    player.pause();
                  } catch {
                    // expo-video may release during navigation.
                  }
                }

                onMusicPress?.(item);
              }}
              style={({ pressed }) => [
                styles.musicPill,
                pressed && styles.musicPillPressed,
              ]}
            >
              <Ionicons name="musical-note" size={12} color="#FFFFFF" />

              <Text numberOfLines={1} style={styles.musicText}>
                {item.music.title} · {item.music.artist_name}
              </Text>

              <Ionicons
                name="play-circle-outline"
                size={15}
                color="rgba(255,255,255,0.86)"
              />
            </Pressable>
          ) : null}

          {!item.is_sponsored ? (
            <View style={styles.inlineCommentArea}>
              <View style={styles.inlineCommentRow}>
                <TextInput
                  ref={commentInput}
                  accessibilityLabel="Write a Reel comment"
                  placeholder="Write a comment..."
                  placeholderTextColor="#A9A9B3"
                  value={commentText}
                  onChangeText={setCommentText}
                  style={styles.inlineCommentInput}
                  maxLength={1000}
                  returnKeyType="send"
                  onSubmitEditing={() => { void sendInlineComment(); }}
                />
                <Pressable accessibilityRole="button" accessibilityLabel="Choose emoji"
                  onPress={() => setEmojiOpen((value) => !value)} style={styles.inlineCommentIcon}>
                  <Ionicons name="happy-outline" size={21} color="#FFFFFF" />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Mention a user"
                  onPress={() => { setCommentText((value) => `${value}${value && !value.endsWith(" ") ? " " : ""}@`); commentInput.current?.focus(); }}
                  style={styles.inlineCommentIcon}>
                  <Ionicons name="at" size={21} color="#FFFFFF" />
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel="Send comment"
                  disabled={!commentText.trim() || sendingComment}
                  onPress={() => { void sendInlineComment(); }} style={styles.inlineCommentIcon}>
                  <Ionicons name="send" size={20} color={commentText.trim() ? "#B7A5FF" : "#777780"} />
                </Pressable>
              </View>
              {emojiOpen ? (
                <View style={styles.inlineEmojiRow}>
                  {["❤️", "😂", "🔥", "😍", "👏", "😮", "🙏", "👍"].map((emoji) => (
                    <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={`Insert ${emoji}`}
                      onPress={() => { setCommentText((value) => value + emoji); setEmojiOpen(false); commentInput.current?.focus(); }}>
                      <Text style={styles.inlineEmoji}>{emoji}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        <View pointerEvents="box-none" style={styles.actions}>
          {item.is_sponsored ? (
            <>
              {item.ad?.destination_url ? (
                <Pressable
                  accessibilityLabel={item.ad.cta_label || "Learn More"}
                  accessibilityRole="button"
                  onPress={() => { void handleAdClick(); }}
                  style={({ pressed }) => [
                    styles.action,
                    pressed && { opacity: 0.65 },
                  ]}
                >
                  <View style={[styles.actionButton, styles.adActionButton]}>
                    <Ionicons name="open-outline" size={24} color="#FFFFFF" />
                  </View>
                  <Text style={styles.actionCount}>
                    {item.ad.cta_label || "Visit"}
                  </Text>
                </Pressable>
              ) : null}

              <Pressable
                accessibilityLabel="Share Reel"
                accessibilityRole="button"
                onPress={() => onSharePress?.(item)}
                style={({ pressed }) => [
                  styles.action,
                  pressed && { opacity: 0.65 },
                ]}
              >
                <View style={styles.actionButton}>
                  <Ionicons name="arrow-redo-outline" size={24} color="#FFFFFF" />
                </View>
                <Text style={styles.actionCount}>Share</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable
                accessibilityLabel={item.viewer.liked ? "Unlike Reel" : "Like Reel"}
                accessibilityRole="button"
                onPress={() => onLikePress?.(item)}
                style={({ pressed }) => [
                  styles.action,
                  pressed && { opacity: 0.65 },
                ]}
              >
                <View style={styles.actionButton}>
                  <Ionicons
                    name={item.viewer.liked ? "thumbs-up" : "thumbs-up-outline"}
                    size={25}
                    color="#FFFFFF"
                  />
                </View>
                <Text style={styles.actionCount}>
                  {countLabel(item.reel.like_count)}
                </Text>
              </Pressable>

              <Pressable
                accessibilityLabel="Open Reel comments"
                accessibilityRole="button"
                onPress={() => onCommentPress?.(item)}
                style={({ pressed }) => [
                  styles.action,
                  pressed && { opacity: 0.65 },
                ]}
              >
                <View style={styles.actionButton}>
                  <Ionicons name="chatbubble-outline" size={24} color="#FFFFFF" />
                </View>
                <Text style={styles.actionCount}>
                  {countLabel(item.reel.comment_count)}
                </Text>
              </Pressable>

              <Pressable
                accessibilityLabel={
                  item.viewer.saved ? "Remove saved Reel" : "Save Reel"
                }
                accessibilityRole="button"
                onPress={() => onSavePress?.(item)}
                style={({ pressed }) => [
                  styles.action,
                  pressed && { opacity: 0.65 },
                ]}
              >
                <View style={styles.actionButton}>
                  <Ionicons
                    name={item.viewer.saved ? "bookmark" : "bookmark-outline"}
                    size={25}
                    color="#FFFFFF"
                  />
                </View>
                <Text style={styles.actionCount}>
                  {countLabel(item.reel.save_count)}
                </Text>
              </Pressable>

              <Pressable
                accessibilityLabel="Share Reel"
                accessibilityRole="button"
                onPress={() => onSharePress?.(item)}
                style={({ pressed }) => [
                  styles.action,
                  pressed && { opacity: 0.65 },
                ]}
              >
                <View style={styles.actionButton}>
                  <Ionicons name="arrow-redo-outline" size={24} color="#FFFFFF" />
                </View>
                <Text style={styles.actionCount}>
                  {countLabel(item.reel.share_count)}
                </Text>
              </Pressable>

              {/* salemx-reel-view-count-v1 */}
              <View
                accessible
                accessibilityLabel={`${item.reel.view_count ?? 0} Reel views`}
                style={styles.action}
              >
                <View style={styles.actionButton}>
                  <Ionicons name="eye-outline" size={25} color="#FFFFFF" />
                </View>
                <Text style={styles.actionCount}>
                  {countLabel(Math.max(0, item.reel.view_count ?? 0))}
                </Text>
              </View>
            </>
          )}
        </View>
      </View>

      {isSponsored ? (
        <View
          pointerEvents="box-none"
          style={[styles.skipOverlay, { top: 48 }]}
        >
          {isUnlocked ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Skip ad"
              accessibilityHint="Skips to next video"
              hitSlop={8}
              onPress={handleSkipPress}
              style={({ pressed }) => [
                styles.skipButtonEnabled,
                pressed && styles.skipButtonPressed,
              ]}
            >
              <Text style={styles.skipTextEnabled}>Skip ad</Text>
              <Ionicons
                name="play-skip-forward"
                size={13}
                color="#FFFFFF"
                style={{ marginLeft: 6 }}
              />
            </Pressable>
          ) : (
            <View
              accessible={true}
              accessibilityRole="text"
              accessibilityLabel={`Skip ad in ${Math.max(1, Math.min(5, Math.ceil((5000 - elapsedPlaybackMs) / 1000)))} seconds`}
              style={styles.skipButtonDisabled}
            >
              <Ionicons
                name="timer-outline"
                size={14}
                color="rgba(255,255,255,0.7)"
                style={{ marginRight: 5 }}
              />
              <Text style={styles.skipTextDisabled}>
                {`Skip in ${Math.max(1, Math.min(5, Math.ceil((5000 - elapsedPlaybackMs) / 1000)))}`}
              </Text>
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#000000",
  },

  videoRegion: {
    position: "absolute",
    top: 0,
    bottom: "8%",
    left: 0,
    right: 0,
    backgroundColor: "#000000",
    overflow: "hidden",
  },

  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#000000",
  },

  centerControlsOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },

  centerControlsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 24,
  },

  seekCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.52)",
  },

  playCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.52)",
  },

  playIconOffset: {
    marginLeft: 3,
  },

  centerControlPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.94 }],
  },

  content: {
    position: "absolute",
    right: 14,
    bottom: "3%",
    left: 14,
    paddingBottom: 12,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12,
  },

  details: {
    flex: 1,
    minWidth: 0,
    paddingBottom: 4,
  },

  inlineCommentArea: { marginTop: 8, width: "100%" },
  inlineCommentRow: { flexDirection: "row", alignItems: "center", borderRadius: 20,
    backgroundColor: "#23232B", paddingHorizontal: 8, minHeight: 40 },
  inlineCommentInput: { flex: 1, minWidth: 0, color: "#FFFFFF", fontSize: 12,
    paddingVertical: 7, paddingHorizontal: 4 },
  inlineCommentIcon: { paddingHorizontal: 5, paddingVertical: 7 },
  inlineEmojiRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 9,
    backgroundColor: "#23232B", borderRadius: 12, marginTop: 4 },
  inlineEmoji: { fontSize: 20 },
  creatorRow: {
    alignSelf: "flex-start",
    maxWidth: "92%",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  avatarPressable: {
    alignItems: "center",
    justifyContent: "center",
  },

  avatarWrapper: {
    padding: 2,
    borderRadius: 13,
  },

  avatarWrapperLive: {
    borderWidth: 2,
    borderColor: "#FF2B56",
  },

  avatarLiveBadge: {
    position: "absolute",
    bottom: -4,
    backgroundColor: "#FF2B56",
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#000000",
  },

  avatarLiveBadgeText: {
    color: "#FFFFFF",
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.5,
  },

  creatorNamePressable: {
    flexShrink: 1,
  },

  liveChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FF2B56",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 12,
  },

  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#FFFFFF",
    marginRight: 4,
  },

  liveChipText: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.3,
  },

  scheduledChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(20, 20, 30, 0.85)",
    borderWidth: 1,
    borderColor: "rgba(255, 215, 0, 0.5)",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 12,
  },

  scheduledChipText: {
    color: "#FFD700",
    fontSize: 11,
    fontWeight: "600",
  },

  avatar: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
  },

  avatarFallback: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#818CF8",
  },

  avatarFallbackText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
  },

  creatorName: {
    flexShrink: 1,
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "900",
  },

  artistArrow: {
    color: "#FFFFFF",
    fontSize: 20,
    lineHeight: 20,
  },

  followButton: {
    minHeight: 26,
    marginLeft: 2,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    backgroundColor: "#818CF8",
  },

  followingButton: {
    borderWidth: 0,
    borderColor: "transparent", shadowColor: "#000000", shadowOffset: {width: 0, height: 3}, shadowOpacity: 0.24, shadowRadius: 6, elevation: 4,
    backgroundColor: "rgba(0,0,0,0.32)",
  },

  followButtonText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "900",
  },

  followingButtonText: {
    color: "#FFFFFF",
  },

  followButtonPressed: {
    opacity: 0.68,
  },

  caption: {
    marginTop: 9,
    maxWidth: 290,
    color: "#FFFFFF",
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "500",
  },

  musicPill: {
    alignSelf: "flex-start",
    maxWidth: 280,
    marginTop: 10,
    minHeight: 30,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 10,
    backgroundColor: "rgba(0,0,0,0.46)",
  },

  musicPillPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.98 }],
  },

  musicText: {
    flexShrink: 1,
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
  },

  actions: {
    width: 48,
    alignItems: "center",
    gap: 13,
  },

  action: {
    minWidth: 52,
    alignItems: "center",
  },

  actionButton: {
    width: 44,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },

  actionCount: {
    marginTop: 0,
    color: "#FFFFFF",
    fontSize: 12,
    lineHeight: 15,
    fontWeight: "700",
    textShadowColor: "rgba(0,0,0,0.75)",
    textShadowOffset: {
      width: 0,
      height: 1,
    },
    textShadowRadius: 2,
  },

  actionLabel: {
    marginTop: 3,
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "700",
  },

  pressed: {
    opacity: 0.7,
  },
  sponsoredBadge: {
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 8,
  },
  sponsoredBadgeText: {
    color: "#FFFFFF",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  ctaButton: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: "#6366F1",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    marginTop: 8,
  },
  ctaButtonPressed: {
    opacity: 0.8,
  },
  ctaButtonText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
  adActionButton: {
    backgroundColor: "#6366F1",
    borderRadius: 6,
  },
  skipOverlay: {
    position: "absolute",
    right: 14,
    zIndex: 50,
    elevation: 10,
    alignItems: "flex-end",
  },
  skipButtonDisabled: {
    minHeight: 44,
    minWidth: 90,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.65)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  skipTextDisabled: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  skipButtonEnabled: {
    minHeight: 44,
    minWidth: 96,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 22,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#6366F1",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 6,
  },
  skipButtonPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.97 }],
  },
  skipTextEnabled: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
});
