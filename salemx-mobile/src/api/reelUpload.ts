import { File } from "expo-file-system";

import { authApi } from "./client";

import type { Reel, ReelVisibility } from "../types/reel";

export type CreateReelUploadInput = {
  video: {
    uri: string;
    name: string;
    type: string;
  };
  clipFiles?: Array<{
    uri: string;
    name: string;
    type: string;
  }>;
  caption?: string;
  musicID?: number | null;
  durationMS: number;

  musicStartMS?: number | null;
  musicEndMS?: number | null;
  musicVolume?: number;
  originalAudioVolume?: number;
  originalAudioMuted?: boolean;

  visibility: ReelVisibility;
  editManifest?: string;
};

export function createReelUpload(input: CreateReelUploadInput) {
  if (!Number.isFinite(input.durationMS) ||
      input.durationMS <= 0 ||
      Math.round(input.durationMS) > 180_000) {
    throw new Error("Reels must be between 1 millisecond and 3 minutes long.");
  }

  const form = new FormData();

  /*
   * Expo SDK uses a real File/Blob-compatible object for
   * multipart uploads.
   *
   * Passing the old React Native { uri, name, type } object
   * causes "Unsupported FormDataPart implementation".
   */
  const videoFile = new File(input.video.uri);

  form.append("video", videoFile, input.video.name);

  if (input.clipFiles && input.clipFiles.length > 0) {
    for (const clip of input.clipFiles) {
      const extraFile = new File(clip.uri);
      form.append("clip_files", extraFile, clip.name);
    }
  }

  const caption = input.caption?.trim();

  if (caption) {
    form.append("caption", caption);
  }

  if (input.musicID) {
    form.append("music_id", String(input.musicID));
  }

  form.append("duration_ms", String(Math.max(0, Math.round(input.durationMS))));

  if (input.musicStartMS != null) {
    form.append(
      "music_start_ms",
      String(Math.max(0, Math.round(input.musicStartMS))),
    );
  }

  if (input.musicEndMS != null) {
    form.append(
      "music_end_ms",
      String(Math.max(0, Math.round(input.musicEndMS))),
    );
  }

  form.append("music_volume", String(input.musicVolume ?? 1));

  form.append("original_audio_volume", String(input.originalAudioVolume ?? 1));

  form.append(
    "original_audio_muted",
    String(input.originalAudioMuted ?? false),
  );

  form.append("visibility", input.visibility);

  if (input.editManifest) {
    form.append("edit_manifest", input.editManifest);
  }

  return authApi.post<Reel>("/api/v1/me/reels", form);
}
