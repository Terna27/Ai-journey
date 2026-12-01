import { useEffect, useRef } from "react";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";

import type { EditorAudioTrack } from "../types/editor";

type Props = {
  audioTrack: EditorAudioTrack | null;
  isPlaying: boolean;
  playheadMS: number;
  disabled?: boolean;
};

/**
 * Synchronizes background music playback with video editor playhead and timeline.
 * Handles:
 * - Starting and pausing music when video preview plays / pauses.
 * - Seeking through music when timeline is scrubbed.
 * - Respecting audioTrack.startMS and audioTrack.endMS boundaries on the project timeline.
 * - Live volume adjustments.
 * - Safe resource cleanup on unmount.
 */
export function useEditorMusicPlayback({
  audioTrack,
  isPlaying,
  playheadMS,
  disabled = false,
}: Props) {
  const player = useAudioPlayer(null, {
    updateInterval: 100,
  });

  const status = useAudioPlayerStatus(player);

  const mountedRef = useRef(true);
  const currentAudioURLRef = useRef<string | null>(null);
  const isAudioLoadedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      try {
        player.pause();
      } catch {
        // Player may already be released
      }
    };
  }, [player]);

  // Load / Replace audio source when audioTrack URL changes
  useEffect(() => {
    const nextURL = audioTrack?.audioURL?.trim() || null;
    if (nextURL === currentAudioURLRef.current) {
      return;
    }

    currentAudioURLRef.current = nextURL;
    isAudioLoadedRef.current = false;

    if (!nextURL) {
      try {
        player.pause();
      } catch {}
      return;
    }

    try {
      player.pause();
      player.replace({ uri: nextURL });
      player.volume = Math.max(0, Math.min(1, audioTrack?.volume ?? 1.0));
      isAudioLoadedRef.current = true;
    } catch {
      // Audio loading error handled safely without crashing
    }
  }, [audioTrack?.audioURL, player]);

  // Keep volume synchronized
  useEffect(() => {
    if (!audioTrack) return;
    try {
      player.volume = Math.max(0, Math.min(1, audioTrack.volume));
    } catch {}
  }, [audioTrack?.volume, player]);

  // Synchronize playback state and seeking
  const lastPlayheadMSRef = useRef(playheadMS);

  useEffect(() => {
    if (disabled || !audioTrack || !currentAudioURLRef.current) {
      try {
        player.pause();
      } catch {}
      return;
    }

    const startMS = audioTrack.startMS;
    const endMS = audioTrack.endMS;
    const offsetMS = audioTrack.offsetMS || 0;

    const isInsideMusicTimeline = playheadMS >= startMS && playheadMS < endMS;

    if (!isPlaying || !isInsideMusicTimeline) {
      try {
        player.pause();
      } catch {}
      lastPlayheadMSRef.current = playheadMS;
      return;
    }

    // Inside music timeline and playing
    const targetOffsetSec = Math.max(0, (playheadMS - startMS + offsetMS) / 1000);
    const playheadJumped = Math.abs(playheadMS - lastPlayheadMSRef.current) > 300;

    try {
      if (playheadJumped || !status.playing) {
        void player.seekTo(targetOffsetSec);
        player.play();
      }
    } catch {}

    lastPlayheadMSRef.current = playheadMS;
  }, [
    audioTrack,
    disabled,
    isPlaying,
    playheadMS,
    player,
    status.playing,
  ]);

  return {
    isLoaded: Boolean(status.isLoaded),
    isPlaying: Boolean(status.playing),
    currentTime: status.currentTime,
  };
}
