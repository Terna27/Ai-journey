import { useCallback, useEffect, useMemo, useState } from "react";

export const DEFAULT_REEL_MUSIC_CLIP_MS = 15_000;
export const MIN_REEL_MUSIC_CLIP_MS = 3_000;

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

type Options = {
  selectedTrackID: number | null;
  videoDurationMS: number;
  musicDurationMS: number;
};

export function useReelEditor({
  selectedTrackID,
  videoDurationMS,
  musicDurationMS,
}: Options) {
  const [musicStartMS, setMusicStartMS] = useState(0);
  const [musicEndMS, setMusicEndMS] = useState(0);

  const [musicVolume, setMusicVolumeState] = useState(1);
  const [originalAudioVolume, setOriginalAudioVolumeState] = useState(1);
  const [originalAudioMuted, setOriginalAudioMuted] = useState(false);

  /*
   * The music editor represents the COMPLETE song.
   *
   * START and END may therefore move anywhere from
   * 00:00 to the real end of the selected track.
   *
   * The Reel/video duration is a separate concern used
   * later by preview/rendering; it must not prevent the
   * creator from navigating the full soundtrack.
   */
  const maximumMusicClipDurationMS = useMemo(() => {
    if (musicDurationMS <= 0) {
      return 0;
    }

    return musicDurationMS;
  }, [musicDurationMS]);

  const minimumMusicClipDurationMS = useMemo(
    () =>
      maximumMusicClipDurationMS > 0
        ? Math.min(MIN_REEL_MUSIC_CLIP_MS, maximumMusicClipDurationMS)
        : 0,
    [maximumMusicClipDurationMS],
  );

  /*
   * A new track/video starts with a 15-second selection,
   * but 15 seconds is only the default — never the maximum.
   */
  useEffect(() => {
    if (selectedTrackID == null || maximumMusicClipDurationMS <= 0) {
      setMusicStartMS(0);
      setMusicEndMS(0);
      return;
    }

    const defaultDuration = Math.min(
      DEFAULT_REEL_MUSIC_CLIP_MS,
      musicDurationMS,
    );

    setMusicStartMS(0);
    setMusicEndMS(defaultDuration);
  }, [maximumMusicClipDurationMS, selectedTrackID]);

  const setMusicRange = useCallback(
    (requestedStartMS: number, requestedEndMS: number) => {
      if (musicDurationMS <= 0 || maximumMusicClipDurationMS <= 0) {
        return;
      }

      const minimumDuration = Math.min(
        minimumMusicClipDurationMS,
        maximumMusicClipDurationMS,
      );

      const safeStart = clamp(
        requestedStartMS,
        0,
        Math.max(0, musicDurationMS - minimumDuration),
      );

      const maximumEnd = Math.min(
        musicDurationMS,
        safeStart + maximumMusicClipDurationMS,
      );

      const minimumEnd = Math.min(maximumEnd, safeStart + minimumDuration);

      const safeEnd = clamp(requestedEndMS, minimumEnd, maximumEnd);

      setMusicStartMS(Math.round(safeStart));
      setMusicEndMS(Math.round(safeEnd));
    },
    [maximumMusicClipDurationMS, minimumMusicClipDurationMS, musicDurationMS],
  );

  const setMusicVolume = useCallback((value: number) => {
    setMusicVolumeState(clamp(value, 0, 1));
  }, []);

  const setOriginalAudioVolume = useCallback((value: number) => {
    setOriginalAudioVolumeState(clamp(value, 0, 1));
  }, []);

  const resetMusic = useCallback(() => {
    setMusicStartMS(0);
    setMusicEndMS(0);
    setMusicVolumeState(1);
  }, []);

  return {
    musicStartMS,
    musicEndMS,
    musicDurationMS: Math.max(0, musicEndMS - musicStartMS),

    maximumMusicClipDurationMS,
    minimumMusicClipDurationMS,

    musicVolume,
    originalAudioVolume,
    originalAudioMuted,

    setMusicRange,
    setMusicVolume,
    setOriginalAudioVolume,
    setOriginalAudioMuted,

    resetMusic,
  };
}
