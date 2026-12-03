import type {
  EditorAudioTrack,
  EditorClip,
  EditorFilterType,
  EditorSticker,
  EditorTextOverlay,
} from "../types/editor";

export function buildReelUploadManifestAndClips(params: {
  clips: EditorClip[];
  composed: { uri: string; name: string; isComposed: boolean };
  totalDurationMS: number;
  filter: EditorFilterType;
  filterIntensity: number;
  textOverlays: EditorTextOverlay[];
  stickers: EditorSticker[];
  audioTrack: EditorAudioTrack | null;
  originalAudioMuted: boolean;
}) {
  const {
    clips,
    composed,
    totalDurationMS,
    filter,
    filterIntensity,
    textOverlays,
    stickers,
    audioTrack,
    originalAudioMuted,
  } = params;

  let manifestClips;
  let clipFiles:
    | Array<{ uri: string; name: string; type: string }>
    | undefined;

  if (composed.isComposed && clips.length === 1) {
    const onlyClip = clips[0];
    const trimmedDurationMS = Math.max(
      1,
      Math.round(onlyClip.trimEndMS - onlyClip.trimStartMS),
    );
    manifestClips = [
      {
        name: composed.name,
        start_ms: 0,
        end_ms: trimmedDurationMS,
        speed: onlyClip.speed,
        volume: onlyClip.volume,
        is_muted: onlyClip.isMuted,
      },
    ];
  } else if (composed.isComposed && clips.length > 1) {
    manifestClips = [
      {
        name: composed.name,
        start_ms: 0,
        end_ms: Math.max(1, Math.round(totalDurationMS)),
        speed: 1,
        volume: 1,
        is_muted: originalAudioMuted,
      },
    ];
  } else {
    manifestClips = clips.map((c) => ({
      name: c.name,
      start_ms: c.trimStartMS,
      end_ms: c.trimEndMS,
      speed: c.speed,
      volume: c.volume,
      is_muted: c.isMuted,
    }));

    if (clips.length > 1) {
      clipFiles = clips.slice(1).map((c, i) => ({
        uri: c.uri,
        name: c.name || `salemx-clip-${i + 2}.mp4`,
        type: "video/mp4",
      }));
    }
  }

  const manifestPayload = {
    clips: manifestClips,
    filter: filter !== "normal" ? filter : undefined,
    filter_intensity: filter !== "normal" ? filterIntensity : undefined,
    text_overlays: textOverlays.length > 0 ? textOverlays : undefined,
    stickers: stickers.length > 0 ? stickers : undefined,
    audio_track: audioTrack
      ? {
          music_id: audioTrack.musicID,
          start_ms: audioTrack.startMS,
          end_ms: audioTrack.endMS,
          offset_ms: audioTrack.offsetMS || 0,
          volume: audioTrack.volume,
        }
      : undefined,
  };

  return {
    manifestPayload,
    clipFiles,
  };
}
