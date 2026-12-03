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
  };
}
