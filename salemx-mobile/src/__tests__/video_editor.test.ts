import test from "node:test";
import assert from "node:assert/strict";

import type {
  EditorClip,
  EditorFilterType,
  EditorProjectManifest,
  EditorSticker,
  EditorTextOverlay,
} from "../types/editor";

function calculateTotalDurationMS(clips: EditorClip[]): number {
  return clips.reduce((acc, clip) => {
    const effective = (clip.trimEndMS - clip.trimStartMS) / (clip.speed || 1);
    return acc + Math.max(0, effective);
  }, 0);
}

function resolveActiveClipAtMS(
  clips: EditorClip[],
  playheadMS: number
): { clip: EditorClip | null; localMS: number; clipIndex: number } {
  let accumulatedMS = 0;
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const speed = clip.speed || 1;
    const effectiveDuration = Math.max(0, (clip.trimEndMS - clip.trimStartMS) / speed);
    const clipEndGlobal = accumulatedMS + effectiveDuration;

    if (playheadMS >= accumulatedMS && (playheadMS < clipEndGlobal || i === clips.length - 1)) {
      const offsetIntoClip = (playheadMS - accumulatedMS) * speed;
      const localMS = clip.trimStartMS + offsetIntoClip;
      return {
        clip,
        clipIndex: i,
        localMS: Math.min(clip.trimEndMS, Math.max(clip.trimStartMS, localMS)),
      };
    }
    accumulatedMS = clipEndGlobal;
  }

  return { clip: clips[0] ?? null, localMS: 0, clipIndex: 0 };
}

function splitClipAtMS(
  clip: EditorClip,
  splitLocalMS: number
): [EditorClip, EditorClip] | null {
  if (splitLocalMS <= clip.trimStartMS + 500 || splitLocalMS >= clip.trimEndMS - 500) {
    return null; // Must have at least 500ms on each segment
  }

  const clipA: EditorClip = {
    ...clip,
    id: `${clip.id}-a`,
    trimEndMS: splitLocalMS,
  };

  const clipB: EditorClip = {
    ...clip,
    id: `${clip.id}-b`,
    trimStartMS: splitLocalMS,
  };

  return [clipA, clipB];
}

function filterActiveOverlays<T extends { startMS: number; endMS: number }>(
  items: T[],
  currentMS: number
): T[] {
  return items.filter((item) => currentMS >= item.startMS && currentMS <= item.endMS);
}

test("Multi-clip timeline duration calculation with trims and speeds", () => {
  const clips: EditorClip[] = [
    {
      id: "c1",
      uri: "file:///v1.mp4",
      name: "Clip 1",
      durationMS: 10000,
      trimStartMS: 1000,
      trimEndMS: 9000, // 8000ms at 1.0x = 8000ms
      speed: 1.0,
      volume: 1.0,
      isMuted: false,
    },
    {
      id: "c2",
      uri: "file:///v2.mp4",
      name: "Clip 2",
      durationMS: 6000,
      trimStartMS: 0,
      trimEndMS: 6000, // 6000ms at 2.0x = 3000ms
      speed: 2.0,
      volume: 0.8,
      isMuted: false,
    },
    {
      id: "c3",
      uri: "file:///v3.mp4",
      name: "Clip 3",
      durationMS: 4000,
      trimStartMS: 0,
      trimEndMS: 4000, // 4000ms at 0.5x = 8000ms
      speed: 0.5,
      volume: 1.0,
      isMuted: true,
    },
  ];

  // 8000 + 3000 + 8000 = 19000ms
  const total = calculateTotalDurationMS(clips);
  assert.equal(total, 19000);
});

test("Resolves correct active clip and local clip offset across multi-clip timeline", () => {
  const clips: EditorClip[] = [
    {
      id: "c1",
      uri: "file:///v1.mp4",
      name: "Clip 1",
      durationMS: 10000,
      trimStartMS: 2000,
      trimEndMS: 7000, // 5000ms effective duration [0..5000ms global]
      speed: 1.0,
      volume: 1.0,
      isMuted: false,
    },
    {
      id: "c2",
      uri: "file:///v2.mp4",
      name: "Clip 2",
      durationMS: 8000,
      trimStartMS: 0,
      trimEndMS: 8000, // 8000ms at 2x = 4000ms effective [5000..9000ms global]
      speed: 2.0,
      volume: 1.0,
      isMuted: false,
    },
  ];

  // Point at 3000ms global -> should be Clip 1 at 2000 + 3000 = 5000ms local
  const res1 = resolveActiveClipAtMS(clips, 3000);
  assert.equal(res1.clip?.id, "c1");
  assert.equal(res1.clipIndex, 0);
  assert.equal(res1.localMS, 5000);

  // Point at 6000ms global -> should be Clip 2 at (6000 - 5000) * 2.0 = 2000ms local
  const res2 = resolveActiveClipAtMS(clips, 6000);
  assert.equal(res2.clip?.id, "c2");
  assert.equal(res2.clipIndex, 1);
  assert.equal(res2.localMS, 2000);
});

test("Splitting a clip preserves time continuity between segments", () => {
  const clip: EditorClip = {
    id: "clip-orig",
    uri: "file:///orig.mp4",
    name: "Original",
    durationMS: 10000,
    trimStartMS: 1000,
    trimEndMS: 9000,
    speed: 1.0,
    volume: 1.0,
    isMuted: false,
  };

  // Split at 5000ms
  const splitResult = splitClipAtMS(clip, 5000);
  assert.ok(splitResult);
  const [clipA, clipB] = splitResult;

  assert.equal(clipA.trimStartMS, 1000);
  assert.equal(clipA.trimEndMS, 5000);

  assert.equal(clipB.trimStartMS, 5000);
  assert.equal(clipB.trimEndMS, 9000);

  // Combined duration matches original trimmed duration
  const origDuration = clip.trimEndMS - clip.trimStartMS;
  const splitSum = (clipA.trimEndMS - clipA.trimStartMS) + (clipB.trimEndMS - clipB.trimStartMS);
  assert.equal(splitSum, origDuration);

  // Reject split too close to edges
  const invalidSplit = splitClipAtMS(clip, 1200);
  assert.equal(invalidSplit, null);
});

test("Text overlays and stickers are accurately filtered by active playhead timestamp", () => {
  const textItems: EditorTextOverlay[] = [
    {
      id: "t1",
      text: "Intro Text",
      fontFamily: "System",
      fontSize: 24,
      color: "#FFFFFF",
      positionX: 0.5,
      positionY: 0.2,
      startMS: 0,
      endMS: 3000,
    },
    {
      id: "t2",
      text: "Mid Text",
      fontFamily: "System",
      fontSize: 20,
      color: "#FBBF24",
      positionX: 0.5,
      positionY: 0.8,
      startMS: 2500,
      endMS: 6000,
    },
  ];

  // At 1000ms: only t1 is active
  const active1000 = filterActiveOverlays(textItems, 1000);
  assert.equal(active1000.length, 1);
  assert.equal(active1000[0].id, "t1");

  // At 2800ms: both t1 and t2 are active (overlapping)
  const active2800 = filterActiveOverlays(textItems, 2800);
  assert.equal(active2800.length, 2);

  // At 5000ms: only t2 is active
  const active5000 = filterActiveOverlays(textItems, 5000);
  assert.equal(active5000.length, 1);
  assert.equal(active5000[0].id, "t2");

  // At 8000ms: none are active
  const active8000 = filterActiveOverlays(textItems, 8000);
  assert.equal(active8000.length, 0);
});

test("Project manifest matches EditorProjectManifest schema for export and drafts", () => {
  const manifest: EditorProjectManifest = {
    id: "proj-123",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    caption: "My SalemX Reel",
    visibility: "PUBLIC",
    clips: [
      {
        id: "c1",
        uri: "file:///cache/c1.mp4",
        name: "c1.mp4",
        durationMS: 15000,
        trimStartMS: 0,
        trimEndMS: 15000,
        speed: 1.0,
        volume: 1.0,
        isMuted: false,
      },
    ],
    audioTrack: {
      musicID: 101,
      title: "Afrobeats Anthem",
      artistName: "Salem Artist",
      audioURL: "https://media.salemx.com.ng/audio.mp3",
      durationMS: 15000,
      startMS: 0,
      endMS: 15000,
      volume: 0.8,
    },
    originalAudioVolume: 0.5,
    originalAudioMuted: false,
    textOverlays: [],
    stickers: [
      {
        id: "s1",
        emoji: "🔥",
        positionX: 0.5,
        positionY: 0.5,
        scale: 1.2,
        startMS: 1000,
        endMS: 5000,
      },
    ],
    filter: "vivid",
  };

  const serialized = JSON.stringify(manifest);
  const parsed = JSON.parse(serialized) as EditorProjectManifest;

  assert.equal(parsed.id, "proj-123");
  assert.equal(parsed.filter, "vivid");
  assert.equal(parsed.clips.length, 1);
  assert.equal(parsed.stickers.length, 1);
  assert.equal(parsed.audioTrack?.musicID, 101);
});

test("Reordering clips modifies timeline ordering and duration accurately", () => {
  const clips: EditorClip[] = [
    {
      id: "c1",
      uri: "file:///c1.mp4",
      name: "Clip 1",
      durationMS: 5000,
      trimStartMS: 0,
      trimEndMS: 5000,
      speed: 1.0,
      volume: 1.0,
      isMuted: false,
    },
    {
      id: "c2",
      uri: "file:///c2.mp4",
      name: "Clip 2",
      durationMS: 8000,
      trimStartMS: 0,
      trimEndMS: 8000,
      speed: 2.0, // 4000ms effective
      volume: 1.0,
      isMuted: false,
    },
    {
      id: "c3",
      uri: "file:///c3.mp4",
      name: "Clip 3",
      durationMS: 3000,
      trimStartMS: 0,
      trimEndMS: 3000,
      speed: 1.0,
      volume: 1.0,
      isMuted: false,
    },
  ];

  function reorder(list: EditorClip[], from: number, to: number): EditorClip[] {
    const copy = [...list];
    const [item] = copy.splice(from, 1);
    copy.splice(to, 0, item);
    return copy;
  }

  // Move c3 from index 2 to index 0
  const reordered = reorder(clips, 2, 0);
  assert.equal(reordered[0].id, "c3");
  assert.equal(reordered[1].id, "c1");
  assert.equal(reordered[2].id, "c2");

  // Effective duration is preserved across reordering
  assert.equal(calculateTotalDurationMS(reordered), calculateTotalDurationMS(clips));
});

test("Fallback composition vs native composition upload preparation", () => {
  const clips: EditorClip[] = [
    {
      id: "c1",
      uri: "file:///c1.mp4",
      name: "c1.mp4",
      durationMS: 4000,
      trimStartMS: 0,
      trimEndMS: 4000,
      speed: 1.0,
      volume: 1.0,
      isMuted: false,
    },
    {
      id: "c2",
      uri: "file:///c2.mp4",
      name: "c2.mp4",
      durationMS: 6000,
      trimStartMS: 0,
      trimEndMS: 6000,
      speed: 1.0,
      volume: 1.0,
      isMuted: false,
    },
  ];

  // Case 1: Locally composed (e.g. Android native composition)
  const locallyComposed = {
    uri: "file:///cache/salemx-composed-123.mp4",
    name: "salemx-composed-123.mp4",
    isComposed: true,
  };

  const uploadPayloadComposed = {
    video: {
      uri: locallyComposed.uri,
      name: locallyComposed.name,
      type: "video/mp4",
    },
    clipFiles: !locallyComposed.isComposed && clips.length > 1
      ? clips.slice(1).map((c, i) => ({ uri: c.uri, name: c.name, type: "video/mp4" }))
      : undefined,
  };

  assert.equal(uploadPayloadComposed.video.name, "salemx-composed-123.mp4");
  assert.equal(uploadPayloadComposed.clipFiles, undefined);

  // Case 2: Fallback (e.g. iOS or native composition unavailable)
  const fallbackResult = {
    uri: clips[0].uri,
    name: clips[0].name,
    isComposed: false,
  };

  const uploadPayloadFallback = {
    video: {
      uri: fallbackResult.uri,
      name: fallbackResult.name,
      type: "video/mp4",
    },
    clipFiles: !fallbackResult.isComposed && clips.length > 1
      ? clips.slice(1).map((c, i) => ({ uri: c.uri, name: c.name, type: "video/mp4" }))
      : undefined,
  };

  assert.equal(uploadPayloadFallback.video.name, "c1.mp4");
  assert.ok(uploadPayloadFallback.clipFiles);
  assert.equal(uploadPayloadFallback.clipFiles.length, 1);
  assert.equal(uploadPayloadFallback.clipFiles[0].name, "c2.mp4");
});
