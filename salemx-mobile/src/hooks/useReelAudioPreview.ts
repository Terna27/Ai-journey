import { useCallback, useEffect, useRef, useState } from "react";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";

import type { MusicTrack } from "../types/music";

export type ReelAudioPreviewOptions = {
  track?: MusicTrack | null;
  musicVolume?: number;
  onPreviewStart?: () => void;
};

export type ReelAudioPreview = {
  durationMS: number;
  currentMS: number;
  isLoaded: boolean;
  previewing: boolean;
  isPlaying: boolean;
  trackURL: string | null;
  error: string;
  preview: (
    urlOrStartMS?: string | number,
    startMS?: number,
    endMS?: number
  ) => Promise<void>;
  stop: () => void;
  pause: () => void;
};

/**
 * Stable, Android-compatible audio preview hook for reel editing and music catalogue browsing.
 *
 * Supports both:
 * 1. Modal / Catalogue mode: `useReelAudioPreview()` where any track can be previewed on demand.
 * 2. Bound track mode: `useReelAudioPreview({ track, musicVolume, onPreviewStart })`
 */
export function useReelAudioPreview(
  options: ReelAudioPreviewOptions = {}
): ReelAudioPreview {
  const {
    track = null,
    musicVolume = 1.0,
    onPreviewStart,
  } = options ?? {};

  const player = useAudioPlayer(null, {
    updateInterval: 100,
  });

  const status = useAudioPlayerStatus(player);

  const [previewing, setPreviewing] = useState(false);
  const [currentTrackURL, setCurrentTrackURL] = useState<string | null>(
    track?.audio_url?.trim() || null
  );
  const currentTrackURLRef = useRef<string | null>(currentTrackURL);
  currentTrackURLRef.current = currentTrackURL;

  const [error, setError] = useState("");

  const mountedRef = useRef(true);
  const previewGenerationRef = useRef(0);
  const previewStartMSRef = useRef(0);
  const previewEndMSRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      previewGenerationRef.current += 1;
      /*
       * On unmount, protect against calling native methods on released resources.
       * useAudioPlayer automatically disposes the native player.
       */
      try {
        player.pause();
      } catch {
        // Player may already be released by native lifecycle
      }
    };
  }, [player]);

  // Synchronize player volume safely
  useEffect(() => {
    try {
      player.volume = Math.max(0, Math.min(1, musicVolume));
    } catch {
      // Ignore native lifecycle race if player is releasing
    }
  }, [musicVolume, player]);

  // Synchronize bound track changes when used in bound mode
  useEffect(() => {
    const audioURL = track?.audio_url?.trim();
    if (!audioURL) {
      return;
    }

    setCurrentTrackURL(audioURL);
    currentTrackURLRef.current = audioURL;
    previewGenerationRef.current += 1;
    setPreviewing(false);
    setError("");

    try {
      player.replace({
        uri: audioURL,
      });
    } catch {
      setError("This song could not be prepared for preview.");
    }
  }, [player, track?.audio_url]);

  // Stop playback when reached custom preview end marker or track finishes
  useEffect(() => {
    if (!previewing) {
      return;
    }

    if (status.playbackState === "ended" || (status as any).didJustFinish) {
      setPreviewing(false);
      return;
    }

    const currentMS = Math.max(0, Math.round(status.currentTime * 1000));
    if (
      previewEndMSRef.current > previewStartMSRef.current &&
      currentMS >= previewEndMSRef.current
    ) {
      try {
        player.pause();
        void player.seekTo(previewStartMSRef.current / 1000);
      } catch {
        // Safe ignore
      }
      setPreviewing(false);
    }
  }, [player, previewing, status.currentTime, status.playbackState]);

  const stop = useCallback(() => {
    previewGenerationRef.current += 1;
    try {
      player.pause();
      if (previewStartMSRef.current > 0) {
        void player.seekTo(previewStartMSRef.current / 1000);
      }
    } catch {
      // Safe ignore
    }
    setPreviewing(false);
  }, [player]);

  const pause = useCallback(() => {
    previewGenerationRef.current += 1;
    try {
      player.pause();
    } catch {
      // Safe ignore
    }
    setPreviewing(false);
  }, [player]);

  const preview = useCallback(
    async (
      urlOrStartMS?: string | number,
      startMS?: number,
      endMS?: number
    ) => {
      let targetURL: string | null = null;
      let targetStartMS = 0;
      let targetEndMS = 0;

      if (typeof urlOrStartMS === "string") {
        targetURL = urlOrStartMS.trim() || null;
        targetStartMS = typeof startMS === "number" ? startMS : 0;
        targetEndMS = typeof endMS === "number" ? endMS : 0;
      } else if (typeof urlOrStartMS === "number") {
        targetURL = track?.audio_url?.trim() ?? currentTrackURLRef.current ?? null;
        targetStartMS = urlOrStartMS;
        targetEndMS = typeof startMS === "number" ? startMS : 0;
      } else {
        targetURL = track?.audio_url?.trim() ?? currentTrackURLRef.current ?? null;
        targetStartMS = 0;
        targetEndMS = 0;
      }

      if (!targetURL) {
        setError("No audio preview URL available.");
        setPreviewing(false);
        return;
      }

      const isHTTP = targetURL.startsWith("http://") || targetURL.startsWith("https://");
      const isLocal =
        targetURL.startsWith("file://") ||
        targetURL.startsWith("content://") ||
        targetURL.startsWith("/");
      if (!isHTTP && !isLocal) {
        setError("Invalid audio preview URL.");
        setPreviewing(false);
        return;
      }

      setError("");
      const generation = ++previewGenerationRef.current;

      previewStartMSRef.current = Math.max(0, targetStartMS);
      previewEndMSRef.current = Math.max(previewStartMSRef.current, targetEndMS);
      setCurrentTrackURL(targetURL);
      currentTrackURLRef.current = targetURL;

      try {
        player.pause();
      } catch {
        // Safe ignore
      }

      try {
        player.replace({
          uri: targetURL,
        });
      } catch {
        if (mountedRef.current && generation === previewGenerationRef.current) {
          setPreviewing(false);
          setError("This song could not be prepared for preview.");
        }
        return;
      }

      try {
        if (previewStartMSRef.current > 0) {
          await player.seekTo(previewStartMSRef.current / 1000);
        }
      } catch {
        // Safe ignore seek errors
      }

      if (!mountedRef.current || generation !== previewGenerationRef.current) {
        return;
      }

      try {
        player.volume = Math.max(0, Math.min(1, musicVolume));
      } catch {
        // Safe ignore
      }

      try {
        onPreviewStart?.();
        player.play();
        setPreviewing(true);
      } catch {
        if (mountedRef.current && generation === previewGenerationRef.current) {
          setPreviewing(false);
          setError("Could not play audio preview.");
        }
      }
    },
    [musicVolume, onPreviewStart, player, track?.audio_url]
  );

  const durationMS = Number.isFinite(status.duration)
    ? Math.max(0, Math.round(status.duration * 1000))
    : 0;

  const currentMS = Number.isFinite(status.currentTime)
    ? Math.max(0, Math.round(status.currentTime * 1000))
    : 0;

  return {
    durationMS,
    currentMS,
    isLoaded: Boolean(status.isLoaded),
    previewing,
    isPlaying: previewing,
    trackURL: currentTrackURL,
    error,
    preview,
    stop,
    pause,
  };
}
