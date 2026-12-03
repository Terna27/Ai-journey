import { NativeModules, Platform } from "react-native";
import type { EditorClip } from "../types/editor";

type ReelTrimmerNative = {
  trim(uri: string, startMS: number, endMS: number): Promise<string>;
  compose?(clips: Array<{ uri: string; startMs: number; endMs: number }>): Promise<string>;
};

export async function composeVideoClips(clips: EditorClip[]): Promise<{ uri: string; name: string; isComposed: boolean }> {
  if (clips.length === 0) {
    throw new Error("Cannot compose empty clips sequence.");
  }

  const trimmer = NativeModules.SalemxReelTrimmer as ReelTrimmerNative | undefined;

  // Single clip optimization
  if (clips.length === 1) {
    const clip = clips[0];
    const requiresTrim = clip.trimStartMS > 0 || clip.trimEndMS < clip.durationMS;

    if (requiresTrim && Platform.OS === "android" && trimmer?.trim) {
      try {
        const trimmedURI = await trimmer.trim(clip.uri, clip.trimStartMS, clip.trimEndMS);
        return {
          uri: trimmedURI,
          name: `salemx-reel-${Date.now()}.mp4`,
          isComposed: true,
        };
      } catch (err) {
        console.warn("Native trim failed, delegating trim to backend renderer:", err);
      }
    }

    return {
      uri: clip.uri,
      name: clip.name || `salemx-reel-${Date.now()}.mp4`,
      isComposed: false,
    };
  }

  // Multi-clip composition: skip native concat when per-clip speed/volume/mute requires FFmpeg rendering
  const requiresPerClipAudioOrSpeedRender = clips.some(
    (c) =>
      Math.abs((c.speed || 1) - 1) > 0.01 ||
      c.isMuted ||
      Math.abs((c.volume ?? 1) - 1) > 0.01,
  );
  if (!requiresPerClipAudioOrSpeedRender && Platform.OS === "android" && trimmer?.compose) {
    const nativeClips = clips.map((c) => ({
      uri: c.uri,
      startMs: c.trimStartMS,
      endMs: c.trimEndMS,
    }));

    try {
      const composedURI = await trimmer.compose(nativeClips);
      return {
        uri: composedURI,
        name: `salemx-composed-${Date.now()}.mp4`,
        isComposed: true,
      };
    } catch (composeErr) {
      console.warn("Native composition failed, falling back to multi-clip upload with backend render:", composeErr);
    }
  }

  // Fallback: Use primary clip + pass all clips for server-side FFmpeg rendering
  return {
    uri: clips[0].uri,
    name: clips[0].name || `salemx-reel-${Date.now()}.mp4`,
    isComposed: false,
  };
}
