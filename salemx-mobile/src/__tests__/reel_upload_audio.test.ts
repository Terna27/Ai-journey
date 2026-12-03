import test from "node:test";
import assert from "node:assert/strict";

import type { EditorAudioTrack, EditorClip } from "../types/editor.ts";
import { buildReelUploadManifestAndClips } from "../utils/reelUploadManifest.ts";

function makeClip(overrides: Partial<EditorClip> = {}): EditorClip {
  return {
    id: "clip-1",
    uri: "file:///video-1.mp4",
    name: "video-1.mp4",
    durationMS: 12_000,
    trimStartMS: 2_000,
    trimEndMS: 8_000,
    speed: 1,
    volume: 1,
    isMuted: false,
    ...overrides,
  };
}

function makeAudioTrack(overrides: Partial<EditorAudioTrack> = {}): EditorAudioTrack {
  return {
    musicID: 58,
    title: "Merilyn Monroe",
    artistName: "Terna Peter",
    audioURL: "https://media.salemx.com.ng/song.mp3",
    durationMS: 220_000,
    startMS: 0,
    endMS: 6_000,
    offsetMS: 18_500,
    volume: 0.8,
    ...overrides,
  };
}

test("normalizes single natively trimmed clip so server renderer does not double-trim", () => {
  const clip = makeClip({ trimStartMS: 3_000, trimEndMS: 9_000, speed: 1, volume: 0.7 });
  const audioTrack = makeAudioTrack({ endMS: 6_000, offsetMS: 22_000, volume: 0.8 });

  const { manifestPayload, clipFiles } = buildReelUploadManifestAndClips({
    clips: [clip],
    composed: { uri: "file:///trimmed.mp4", name: "salemx-reel.mp4", isComposed: true },
    totalDurationMS: 6_000,
    filter: "normal",
    filterIntensity: 1,
    textOverlays: [],
    stickers: [],
    audioTrack,
    originalAudioMuted: false,
  });

  assert.equal(clipFiles, undefined);
  assert.equal(manifestPayload.clips.length, 1);
  assert.equal(manifestPayload.clips[0].start_ms, 0);
  assert.equal(manifestPayload.clips[0].end_ms, 6_000);
  assert.equal(manifestPayload.clips[0].volume, 0.7);
  assert.deepEqual(manifestPayload.audio_track, {
    music_id: 58,
    start_ms: 0,
    end_ms: 6_000,
    offset_ms: 22_000,
    volume: 0.8,
  });
});

test("preserves multi-clip beat-sync trims, speeds, and audio offset when not natively composed", () => {
  const clips = [
    makeClip({ id: "c1", uri: "file:///c1.mp4", trimStartMS: 500, trimEndMS: 2_500, speed: 1.5 }),
    makeClip({ id: "c2", uri: "file:///c2.mp4", trimStartMS: 1_000, trimEndMS: 4_000, speed: 0.75, isMuted: true }),
  ];
  const audioTrack = makeAudioTrack({ startMS: 500, endMS: 5_500, offsetMS: 30_000, volume: 0.9 });

  const { manifestPayload, clipFiles } = buildReelUploadManifestAndClips({
    clips,
    composed: { uri: clips[0].uri, name: "c1.mp4", isComposed: false },
    totalDurationMS: 5_333,
    filter: "vivid",
    filterIntensity: 0.8,
    textOverlays: [],
    stickers: [],
    audioTrack,
    originalAudioMuted: false,
  });

  assert.equal(clipFiles?.length, 1);
  assert.equal(clipFiles?.[0]?.uri, "file:///c2.mp4");
  assert.equal(manifestPayload.clips.length, 2);
  assert.equal(manifestPayload.clips[0].start_ms, 500);
  assert.equal(manifestPayload.clips[0].speed, 1.5);
  assert.equal(manifestPayload.clips[1].is_muted, true);
  assert.deepEqual(manifestPayload.audio_track, {
    music_id: 58,
    start_ms: 500,
    end_ms: 5_500,
    offset_ms: 30_000,
    volume: 0.9,
  });
});

test("omits audio_track cleanly when uploading original video without a selected song", () => {
  const { manifestPayload, clipFiles } = buildReelUploadManifestAndClips({
    clips: [makeClip({ trimStartMS: 0, trimEndMS: 5_000 })],
    composed: { uri: "file:///raw.mp4", name: "raw.mp4", isComposed: false },
    totalDurationMS: 5_000,
    filter: "normal",
    filterIntensity: 1,
    textOverlays: [],
    stickers: [],
    audioTrack: null,
    originalAudioMuted: false,
  });

  assert.equal(clipFiles, undefined);
  assert.equal(manifestPayload.audio_track, undefined);
});
