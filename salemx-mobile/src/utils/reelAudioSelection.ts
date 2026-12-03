import type { EditorAudioTrack } from "../types/editor";
import type { MusicTrack } from "../types/music";

type APIErrorLike = Error & {
  status?: number;
  code?: string | null;
};

function getAPIErrorLike(error: unknown): APIErrorLike | null {
  if (!(error instanceof Error)) {
    return null;
  }
  const candidate = error as APIErrorLike;
  if (
    candidate.name === "APIError" ||
    typeof candidate.status === "number" ||
    typeof candidate.code === "string"
  ) {
    return candidate;
  }
  return null;
}

export const DEFAULT_REEL_SOURCE_SONG_DURATION_MS = 220_000;
export const DEFAULT_REEL_AUDIO_CLIP_MS = 15_000;
export const MAX_REEL_AUDIO_CLIP_MS = 45_000;

export type ReelAudioEligibilityResult =
  | {
      eligible: true;
      track: MusicTrack;
    }
  | {
      eligible: false;
      code: "INVALID_TRACK" | "NO_AUDIO" | "UNLICENSED";
      reason: string;
    };

export type PreloadedReelAudioResolution =
  | {
      ok: true;
      track: MusicTrack;
      audioTrack: EditorAudioTrack;
    }
  | {
      ok: false;
      reason: string;
    };

export function validateReelAudioTrack(
  track: MusicTrack | null | undefined,
  options?: { viewerArtistID?: number | null },
): ReelAudioEligibilityResult {
  if (!track || !Number.isSafeInteger(track.id) || track.id <= 0) {
    return {
      eligible: false,
      code: "INVALID_TRACK",
      reason:
        "This song cannot be used in a Reel because it does not have a valid catalog track ID.",
    };
  }

  if (!track.audio_url?.trim()) {
    return {
      eligible: false,
      code: "NO_AUDIO",
      reason: "This song does not have playable audio available for Reels.",
    };
  }

  if (track.allow_reels_sync === false) {
    const isOwner =
      options?.viewerArtistID != null &&
      track.artist_id != null &&
      track.artist_id === options.viewerArtistID;

    if (!isOwner) {
      return {
        eligible: false,
        code: "UNLICENSED",
        reason:
          "This song is not licensed for Reel video synchronization. You may only synchronize your own music or tracks with confirmed sync rights.",
      };
    }
  }

  return { eligible: true, track };
}

export function buildEditorAudioTrackFromMusicTrack(
  track: MusicTrack,
  options?: { videoDurationMS?: number; volume?: number },
): EditorAudioTrack {
  const videoDurationMS = options?.videoDurationMS ?? 0;
  const initialSegmentDuration =
    videoDurationMS > 0
      ? Math.min(videoDurationMS, MAX_REEL_AUDIO_CLIP_MS)
      : DEFAULT_REEL_AUDIO_CLIP_MS;

  return {
    musicID: track.id,
    title: track.song_title,
    artistName: track.artist_name,
    audioURL: track.audio_url.trim(),
    imageURL: track.image_url,
    durationMS: DEFAULT_REEL_SOURCE_SONG_DURATION_MS,
    startMS: 0,
    endMS: initialSegmentDuration,
    offsetMS: 0,
    volume: options?.volume ?? 0.8,
  };
}

export function fitPreloadedAudioTrackToVideoDuration(
  audioTrack: EditorAudioTrack,
  totalDurationMS: number,
): EditorAudioTrack {
  if (totalDurationMS <= 0) {
    return audioTrack;
  }

  const nextEndMS = Math.max(
    1000,
    Math.min(totalDurationMS, MAX_REEL_AUDIO_CLIP_MS),
  );

  if (audioTrack.startMS === 0 && audioTrack.endMS === nextEndMS) {
    return audioTrack;
  }

  return {
    ...audioTrack,
    startMS: 0,
    endMS: nextEndMS,
  };
}

export function buildCreateReelTrackParams(track: MusicTrack) {
  return {
    initialTrack: track,
    initialTrackId: track.id,
  };
}

export function getReelMusicUploadErrorMessage(error: unknown): string | null {
  const apiError = getAPIErrorLike(error);
  if (apiError) {
    if (
      apiError.code === "MUSIC_SYNC_UNLICENSED" ||
      apiError.code === "INVALID_REEL_MUSIC"
    ) {
      return apiError.message.trim() || "This song cannot be used for Reel audio.";
    }
  }
  return null;
}

export async function resolvePreloadedReelAudioTrack(params: {
  initialTrack?: MusicTrack | null;
  initialTrackId?: number | null;
  fetchTrackByID: (id: number) => Promise<MusicTrack>;
  viewerArtistID?: number | null;
  videoDurationMS?: number;
}): Promise<PreloadedReelAudioResolution> {
  const catalogTrackID = params.initialTrackId ?? params.initialTrack?.id ?? null;

  if (
    catalogTrackID === null ||
    !Number.isSafeInteger(catalogTrackID) ||
    catalogTrackID <= 0
  ) {
    return {
      ok: false,
      reason:
        "This song cannot be used in a Reel because it does not have a valid catalog track ID.",
    };
  }

  let authoritativeTrack: MusicTrack | null = null;

  try {
    authoritativeTrack = await params.fetchTrackByID(catalogTrackID);
  } catch (error) {
    const apiError = getAPIErrorLike(error);
    if (
      apiError &&
      (apiError.status === 400 ||
        apiError.status === 403 ||
        apiError.status === 404)
    ) {
      return {
        ok: false,
        reason:
          apiError.message.trim() ||
          "This song is currently unavailable for Reels.",
      };
    }

    if (params.initialTrack && params.initialTrack.id === catalogTrackID) {
      authoritativeTrack = params.initialTrack;
    } else {
      return {
        ok: false,
        reason:
          error instanceof Error && error.message.trim()
            ? error.message
            : "Could not verify the selected song for Reels.",
      };
    }
  }

  const eligibility = validateReelAudioTrack(authoritativeTrack, {
    viewerArtistID: params.viewerArtistID,
  });

  if (!eligibility.eligible) {
    return {
      ok: false,
      reason: eligibility.reason,
    };
  }

  return {
    ok: true,
    track: eligibility.track,
    audioTrack: buildEditorAudioTrackFromMusicTrack(eligibility.track, {
      videoDurationMS: params.videoDurationMS,
    }),
  };
}
