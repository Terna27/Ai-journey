import { useCallback, useEffect, useRef, useState } from "react";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";

import type { MusicTrack } from "../types/music";

type Options = {
  track: MusicTrack | null;
  musicVolume: number;
  onPreviewStart?: () => void;
};

export function useReelAudioPreview({
  track,
  musicVolume,
  onPreviewStart,
}: Options) {
  const player = useAudioPlayer(null, {
    updateInterval: 100,
  });

  const status = useAudioPlayerStatus(player);

  const [previewing, setPreviewing] = useState(false);

  const [error, setError] = useState("");

  const mountedRef = useRef(true);
  const previewGenerationRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      previewGenerationRef.current += 1;
    };
  }, []);

  const previewStartMSRef = useRef(0);

  const previewEndMSRef = useRef(0);

  /*
   * Do not manually pause this player during component
   * unmount. useAudioPlayer owns the native resource and
   * releases it automatically.
   *
   * Calling pause() from cleanup can race against that
   * release and produce:
   *
   * "Cannot use shared object that was already released".
   */

  useEffect(() => {
    try {
      player.volume = musicVolume;
    } catch {
      /*
       * Ignore a lifecycle race if the native player
       * has already begun releasing.
       */
    }
  }, [musicVolume, player]);

  useEffect(() => {
    previewGenerationRef.current += 1;
    setPreviewing(false);
    setError("");

    const audioURL = track?.audio_url?.trim();

    if (!audioURL) {
      return;
    }

    try {
      /*
       * replace() is enough here.
       * Do not pause first — the old native object may
       * already be transitioning during navigation.
       */
      player.replace({
        uri: audioURL,
      });
    } catch {
      setError("This song could not be prepared for preview.");
    }
  }, [player, track]);

  /*
   * Stop exactly at the selected END indicator.
   */
  useEffect(() => {
    if (!previewing) {
      return;
    }

    const currentMS = Math.max(0, Math.round(status.currentTime * 1000));

    if (
      previewEndMSRef.current <= previewStartMSRef.current ||
      currentMS < previewEndMSRef.current
    ) {
      return;
    }

    try {
      player.pause();

      void player.seekTo(previewStartMSRef.current / 1000);
    } catch {
      /*
       * If navigation already released the player,
       * there is nothing left to stop.
       */
    }

    setPreviewing(false);
  }, [player, previewing, status.currentTime]);

  const stop = useCallback(() => {
    previewGenerationRef.current += 1;

    /*
     * stop() is called only from active editor actions.
     * Still protect against native lifecycle races.
     */
    try {
      player.pause();
    } catch {
      // Native player may already be released.
    }

    setPreviewing(false);
  }, [player]);

  const preview = useCallback(
    async (musicStartMS: number, musicEndMS: number) => {
      if (!track?.audio_url?.trim() || musicEndMS <= musicStartMS) {
        return;
      }

      if (previewing) {
        stop();
        return;
      }

      setError("");

      const generation = ++previewGenerationRef.current;

      previewStartMSRef.current = Math.max(0, musicStartMS);

      previewEndMSRef.current = Math.max(previewStartMSRef.current, musicEndMS);

      try {
        /*
         * START indicator is authoritative.
         */
        await player.seekTo(previewStartMSRef.current / 1000);

        if (
          !mountedRef.current ||
          generation !== previewGenerationRef.current
        ) {
          return;
        }

        player.volume = musicVolume;

        /*
         * Restart the video preview immediately
         * before the soundtrack begins.
         */
        onPreviewStart?.();

        player.play();

        setPreviewing(true);
      } catch {
        setPreviewing(false);

        setError("Could not preview the selected music section.");
      }
    },
    [musicVolume, onPreviewStart, player, previewing, stop, track],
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

    isLoaded: status.isLoaded,

    previewing,
    error,

    preview,
    stop,
  };
}
