import type { MusicTrack } from "../types/music";

export type MusicQuality = "standard" | "data_saver";

export const MUSIC_QUALITY_STORAGE_KEY = "@salemx:music-quality";
export const DEFAULT_MUSIC_QUALITY: MusicQuality = "standard";

export type SelectedMusicStream = {
  url: string;
  standardUrl: string;
  dataSaverUrl: string;
  requestedQuality: MusicQuality;
  effectiveQuality: MusicQuality;
  isDataSaver: boolean;
  fellBackFromDataSaver: boolean;
};

export function normalizeMusicQuality(value: unknown): MusicQuality {
  return value === "data_saver" ? "data_saver" : DEFAULT_MUSIC_QUALITY;
}

function cleanURL(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Resolves the single stream URL to load for a music track.
 * Falls back to Standard automatically when a smaller variant is missing
 * or when Data Saver already failed once for this track/variant URL.
 */
export function selectMusicStream(
  track: MusicTrack | null | undefined,
  quality: MusicQuality,
  failedDataSaverByTrack?: ReadonlyMap<number, string>,
): SelectedMusicStream {
  const requestedQuality = normalizeMusicQuality(quality);
  const standardUrl = cleanURL(track?.audio_url);
  const dataSaverUrl = cleanURL(track?.data_saver_audio_url);

  if (
    requestedQuality === "data_saver" &&
    dataSaverUrl !== "" &&
    dataSaverUrl !== standardUrl
  ) {
    const failedUrl =
      track && typeof track.id === "number"
        ? failedDataSaverByTrack?.get(track.id)
        : undefined;
    if (failedUrl === dataSaverUrl) {
      return {
        url: standardUrl,
        standardUrl,
        dataSaverUrl,
        requestedQuality,
        effectiveQuality: "standard",
        isDataSaver: false,
        fellBackFromDataSaver: standardUrl !== "",
      };
    }

    return {
      url: dataSaverUrl,
      standardUrl,
      dataSaverUrl,
      requestedQuality,
      effectiveQuality: "data_saver",
      isDataSaver: true,
      fellBackFromDataSaver: false,
    };
  }

  return {
    url: standardUrl,
    standardUrl,
    dataSaverUrl,
    requestedQuality,
    effectiveQuality: "standard",
    isDataSaver: false,
    fellBackFromDataSaver: false,
  };
}

/**
 * Records a single-track fallback failure for the failed Data Saver variant URL
 * and returns whether falling back to Standard should happen now.
 */
export function recordDataSaverFailure(
  failedDataSaverByTrack: Map<number, string>,
  track: MusicTrack | null | undefined,
  activeSelection: SelectedMusicStream | null | undefined,
): SelectedMusicStream | null {
  if (!track || !activeSelection?.isDataSaver) {
    return null;
  }
  const standardUrl = cleanURL(track.audio_url);
  const failedVariantUrl = cleanURL(activeSelection.url);
  if (!standardUrl || !failedVariantUrl || standardUrl === failedVariantUrl) {
    return null;
  }
  if (failedDataSaverByTrack.get(track.id) === failedVariantUrl) {
    return null;
  }

  failedDataSaverByTrack.set(track.id, failedVariantUrl);
  return selectMusicStream(track, activeSelection.requestedQuality, failedDataSaverByTrack);
}
