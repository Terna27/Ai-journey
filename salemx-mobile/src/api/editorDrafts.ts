import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import type { EditorProjectManifest } from "../types/editor";

const MANIFEST_KEY = "salemx:editor-manifest-drafts:v2";
const DIRECTORY = `${FileSystem.documentDirectory}salemx-editor-drafts/`;

async function readIndex(): Promise<EditorProjectManifest[]> {
  try {
    const raw = await AsyncStorage.getItem(MANIFEST_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as EditorProjectManifest[];
  } catch {
    return [];
  }
}

export async function loadEditorDrafts(): Promise<EditorProjectManifest[]> {
  const list = await readIndex();
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadEditorDraft(id: string): Promise<EditorProjectManifest | null> {
  const drafts = await readIndex();
  const project = drafts.find((d) => d.id === id);
  if (!project) return null;

  // Check clip files exist on disk
  const verifiedClips = await Promise.all(
    project.clips.map(async (clip) => {
      try {
        const info = await FileSystem.getInfoAsync(clip.uri);
        if (!info.exists) {
          console.warn(`Draft clip missing from disk: ${clip.uri}`);
          return null;
        }
        return clip;
      } catch {
        return clip;
      }
    })
  );

  return {
    ...project,
    clips: verifiedClips.filter((c): c is typeof project.clips[0] => c !== null),
  };
}

export async function saveEditorDraft(
  project: EditorProjectManifest
): Promise<EditorProjectManifest> {
  await FileSystem.makeDirectoryAsync(DIRECTORY, { intermediates: true });
  const drafts = await readIndex();

  // Ensure clips are persisted to application document directory
  const persistedClips = await Promise.all(
    project.clips.map(async (clip) => {
      const destination = `${DIRECTORY}${project.id}-${clip.id}.mp4`;
      if (clip.uri !== destination && !clip.uri.startsWith(DIRECTORY)) {
        try {
          await FileSystem.copyAsync({ from: clip.uri, to: destination });
          return { ...clip, uri: destination };
        } catch {
          // If copy fails, retain original URI
          return clip;
        }
      }
      return clip;
    })
  );

  const updated: EditorProjectManifest = {
    ...project,
    clips: persistedClips,
    updatedAt: Date.now(),
  };

  const remaining = drafts.filter((d) => d.id !== project.id);
  await AsyncStorage.setItem(MANIFEST_KEY, JSON.stringify([updated, ...remaining]));
  return updated;
}

export async function deleteEditorDraft(id: string): Promise<void> {
  const drafts = await readIndex();
  const target = drafts.find((d) => d.id === id);

  await AsyncStorage.setItem(
    MANIFEST_KEY,
    JSON.stringify(drafts.filter((d) => d.id !== id))
  );

  if (target) {
    for (const clip of target.clips) {
      if (clip.uri.startsWith(DIRECTORY)) {
        try {
          await FileSystem.deleteAsync(clip.uri, { idempotent: true });
        } catch {
          // Ignore deletion error
        }
      }
    }
  }
}
