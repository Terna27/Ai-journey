import type { ReelVisibility } from "./reel";
import type { MusicTrack } from "./music";

export type EditorFilterType =
  | "normal"
  | "vivid"
  | "warm"
  | "cool"
  | "vintage"
  | "mono"
  | "dramatic";

export type EditorToolType =
  | "none"
  | "trim"
  | "split"
  | "speed"
  | "volume"
  | "text"
  | "stickers"
  | "filters"
  | "music"
  | "beatsync";

export type BeatSyncIntensity = "subtle" | "balanced" | "dynamic";

export type BeatMarker = {
  timestampMS: number; // millisecond timestamp relative to start of selected music segment
  energy: number;      // normalized 0.0 - 1.0
  isDownbeat: boolean; // major rhythmic beat (e.g. 1st beat of musical bar)
};

export type BeatAnalysisResult = {
  bpm: number;
  beats: BeatMarker[];
  confidence: number; // 0.0 to 1.0
  durationMS: number;
  status: "success" | "low_energy" | "ambiguous" | "failed";
  errorMessage?: string;
};

export type EditorClip = {
  id: string;
  uri: string;
  name: string;
  durationMS: number;
  trimStartMS: number;
  trimEndMS: number;
  speed: number; // 0.5, 0.75, 1, 1.5, 2
  volume: number; // 0 to 1
  isMuted: boolean;
};

export type EditorAudioTrack = {
  musicID: number | null;
  title: string;
  artistName: string;
  audioURL: string;
  imageURL?: string | null;
  durationMS: number;
  startMS: number;
  endMS: number;
  volume: number;
  offsetMS?: number;
};

export type EditorTextOverlay = {
  id: string;
  text: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  backgroundColor?: string;
  positionX: number; // 0 to 1
  positionY: number; // 0 to 1
  startMS: number;
  endMS: number;
};

export type EditorSticker = {
  id: string;
  emoji: string;
  positionX: number; // 0 to 1
  positionY: number; // 0 to 1
  scale: number;
  startMS: number;
  endMS: number;
};

export type EditorProjectManifest = {
  id: string;
  createdAt: number;
  updatedAt: number;
  caption: string;
  visibility: ReelVisibility;
  clips: EditorClip[];
  audioTrack: EditorAudioTrack | null;
  originalAudioVolume: number;
  originalAudioMuted: boolean;
  textOverlays: EditorTextOverlay[];
  stickers: EditorSticker[];
  filter: EditorFilterType;
  filterIntensity?: number;
  beatSync?: {
    intensity: BeatSyncIntensity;
    appliedAt: number;
    bpm: number;
  };
};

export type EditorStateSnapshot = {
  clips: EditorClip[];
  audioTrack: EditorAudioTrack | null;
  originalAudioVolume: number;
  originalAudioMuted: boolean;
  textOverlays: EditorTextOverlay[];
  stickers: EditorSticker[];
  filter: EditorFilterType;
  filterIntensity?: number;
  beatSync?: {
    intensity: BeatSyncIntensity;
    appliedAt: number;
    bpm: number;
  };
};
