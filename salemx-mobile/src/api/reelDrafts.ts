import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import type * as ImagePicker from "expo-image-picker";
import type { ReelVisibility } from "../types/reel";

const KEY = "salemx:reel-drafts:v1";
const DIRECTORY = `${FileSystem.documentDirectory}salemx-reel-drafts/`;

export type ReelDraft = {
  id: string;
  updatedAt: number;
  video: ImagePicker.ImagePickerAsset;
  caption: string;
  visibility: ReelVisibility;
  trimStartMS: number;
  trimEndMS: number;
  selectedTrackID: number | null;
  musicStartMS: number;
  musicEndMS: number;
  musicVolume: number;
  originalAudioVolume: number;
  originalAudioMuted: boolean;
};

async function readIndex(): Promise<ReelDraft[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Saved drafts index is invalid.");
  return parsed as ReelDraft[];
}

export async function loadReelDrafts(): Promise<ReelDraft[]> {
  return (await readIndex()).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveReelDraft(
  draft: Omit<ReelDraft, "updatedAt">,
): Promise<ReelDraft> {
  await FileSystem.makeDirectoryAsync(DIRECTORY, { intermediates: true });
  const drafts = await readIndex();
  const destination = `${DIRECTORY}${draft.id}.mp4`;
  // Existing drafts already reference the persistent copy; do not copy onto itself.
  if (draft.video.uri !== destination) {
    await FileSystem.copyAsync({ from: draft.video.uri, to: destination });
  }
  const saved: ReelDraft = {
    ...draft,
    video: { ...draft.video, uri: destination },
    updatedAt: Date.now(),
  };
  await AsyncStorage.setItem(
    KEY,
    JSON.stringify([saved, ...drafts.filter((item) => item.id !== saved.id)]),
  );
  return saved;
}

export async function deleteReelDraft(id: string): Promise<void> {
  const drafts = await readIndex();
  const draft = drafts.find((item) => item.id === id);
  await AsyncStorage.setItem(
    KEY,
    JSON.stringify(drafts.filter((item) => item.id !== id)),
  );
  if (draft && draft.video.uri.startsWith(DIRECTORY)) {
    await FileSystem.deleteAsync(draft.video.uri, { idempotent: true });
  }
}

export async function reelDraftVideoExists(draft: ReelDraft): Promise<boolean> {
  return (await FileSystem.getInfoAsync(draft.video.uri)).exists;
}
