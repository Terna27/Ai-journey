import { File } from "expo-file-system";

import { authApi } from "./client";

import type { Reel, ReelVisibility } from "../types/reel";

export type CreateReelUploadInput = {
  video: {
    uri: string;
    name: string;
    type: string;
  };
  caption?: string;
  musicID?: number | null;
  visibility: ReelVisibility;
};

export function createReelUpload(input: CreateReelUploadInput) {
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

  const caption = input.caption?.trim();

  if (caption) {
    form.append("caption", caption);
  }

  if (input.musicID) {
    form.append("music_id", String(input.musicID));
  }

  form.append("visibility", input.visibility);

  return authApi.post<Reel>("/api/v1/me/reels", form);
}
