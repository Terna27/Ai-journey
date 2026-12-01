import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  computeRMSFrames,
  detectBeatsFromEnergyEnvelope,
} from "../utils/beatDetection.ts";
import {
  filterBeatsByIntensity,
  synchronizeClipsToBeats,
  MIN_CLIP_DURATION_MS,
} from "../utils/beatSync.ts";
import type {
  BeatMarker,
  EditorAudioTrack,
  EditorClip,
  EditorProjectManifest,
} from "../types/editor";

describe("SalemX Automatic Beat Synchronization - Phase 1", () => {
  describe("1. Audio Beat Detection & Mathematical Modeling", () => {
    it("detects known 120 BPM synthetic audio pulses", () => {
      // 120 BPM = 1 beat every 500ms. With 50ms frames, 1 beat every 10 frames.
      const numFrames = 200; // 10 seconds of audio
      const frameDurationMS = 50;
      const energies = new Array(numFrames).fill(0.05);

      for (let f = 0; f < numFrames; f += 10) {
        energies[f] = 0.95; // strong onset pulse
      }

      const result = detectBeatsFromEnergyEnvelope(
        energies,
        frameDurationMS,
        0,
        numFrames * frameDurationMS
      );

      assert.equal(result.status, "success");
      assert.ok(result.beats.length > 15);
      assert.ok(Math.abs(result.bpm - 120) <= 2, `Expected ~120 BPM, got ${result.bpm}`);
      assert.ok(result.confidence >= 0.75);

      // Verify downbeat classification (every 4 beats)
      assert.equal(result.beats[0].isDownbeat, true);
      assert.equal(result.beats[1].isDownbeat, false);
      assert.equal(result.beats[4].isDownbeat, true);
    });

    it("detects known 90 BPM synthetic audio pulses", () => {
      // 90 BPM = 1 beat every 666.7ms. With 50ms frames, ~13.3 frames per beat.
      const numFrames = 200;
      const frameDurationMS = 50;
      const energies = new Array(numFrames).fill(0.05);

      for (let f = 0; f < numFrames; f += 13) {
        energies[f] = 0.90;
      }

      const result = detectBeatsFromEnergyEnvelope(
        energies,
        frameDurationMS,
        0,
        numFrames * frameDurationMS
      );

      assert.equal(result.status, "success");
      assert.ok(result.bpm >= 85 && result.bpm <= 95, `Expected 85-95 BPM, got ${result.bpm}`);
    });

    it("rejects silence and low-energy audio (< -45 dB)", () => {
      const numFrames = 100;
      const frameDurationMS = 50;
      const silentEnergies = new Array(numFrames).fill(0.001);

      const result = detectBeatsFromEnergyEnvelope(
        silentEnergies,
        frameDurationMS,
        0,
        numFrames * frameDurationMS
      );

      assert.equal(result.status, "low_energy");
      assert.equal(result.beats.length, 0);
      assert.equal(result.bpm, 0);
      assert.equal(result.confidence, 0);
      assert.ok(result.errorMessage !== undefined);
    });

    it("handles ambiguous / non-rhythmic audio without fabricating arbitrary beats", () => {
      const numFrames = 100;
      const frameDurationMS = 50;
      const steadyHum = new Array(numFrames).fill(0.4);

      const result = detectBeatsFromEnergyEnvelope(
        steadyHum,
        frameDurationMS,
        0,
        numFrames * frameDurationMS
      );

      assert.equal(result.status, "ambiguous");
      assert.equal(result.beats.length, 0);
      assert.equal(result.bpm, 0);
    });

    it("correctly maps segment offsetMS for selected music sub-ranges", () => {
      const frameDurationMS = 50;
      const energies = [0.1, 0.9, 0.1, 0.1, 0.8, 0.1];
      const offsetMS = 15000;

      const result = detectBeatsFromEnergyEnvelope(
        energies,
        frameDurationMS,
        offsetMS,
        300
      );

      assert.ok(result.beats.every((b) => b.timestampMS >= 0 && b.timestampMS <= 300));
    });
  });

  describe("2. Beat Synchronization Profiles & Clip Timing", () => {
    const mockBeats: BeatMarker[] = [
      { timestampMS: 500, energy: 0.9, isDownbeat: true },
      { timestampMS: 1000, energy: 0.7, isDownbeat: false },
      { timestampMS: 1500, energy: 0.6, isDownbeat: false },
      { timestampMS: 2000, energy: 0.8, isDownbeat: false },
      { timestampMS: 2500, energy: 0.9, isDownbeat: true },
      { timestampMS: 3000, energy: 0.7, isDownbeat: false },
      { timestampMS: 3500, energy: 0.6, isDownbeat: false },
      { timestampMS: 4000, energy: 0.8, isDownbeat: false },
      { timestampMS: 4500, energy: 0.95, isDownbeat: true },
    ];

    it("filters beats for 'subtle' intensity (downbeats / >= 2000ms spacing)", () => {
      const filtered = filterBeatsByIntensity(mockBeats, "subtle", MIN_CLIP_DURATION_MS);

      assert.ok(filtered.length > 0);
      for (let i = 1; i < filtered.length; i++) {
        assert.ok(filtered[i].timestampMS - filtered[i - 1].timestampMS >= 2000);
      }
    });

    it("filters beats for 'balanced' intensity (>= 1000ms spacing)", () => {
      const filtered = filterBeatsByIntensity(mockBeats, "balanced", MIN_CLIP_DURATION_MS);

      assert.ok(filtered.length > 0);
      for (let i = 1; i < filtered.length; i++) {
        assert.ok(filtered[i].timestampMS - filtered[i - 1].timestampMS >= 1000);
      }
    });

    it("filters beats for 'dynamic' intensity (>= 500ms spacing)", () => {
      const filtered = filterBeatsByIntensity(mockBeats, "dynamic", MIN_CLIP_DURATION_MS);

      assert.ok(filtered.length > 0);
      for (let i = 1; i < filtered.length; i++) {
        assert.ok(filtered[i].timestampMS - filtered[i - 1].timestampMS >= 500);
      }
    });

    it("enforces strict minimum clip duration of >= 500ms on all sync operations", () => {
      const veryFastBeats: BeatMarker[] = [
        { timestampMS: 100, energy: 0.9, isDownbeat: true },
        { timestampMS: 200, energy: 0.9, isDownbeat: false },
        { timestampMS: 300, energy: 0.9, isDownbeat: false },
        { timestampMS: 650, energy: 0.9, isDownbeat: true },
        { timestampMS: 800, energy: 0.9, isDownbeat: false },
        { timestampMS: 1200, energy: 0.9, isDownbeat: true },
      ];

      const filtered = filterBeatsByIntensity(veryFastBeats, "dynamic", MIN_CLIP_DURATION_MS);

      for (let i = 1; i < filtered.length; i++) {
        const gap = filtered[i].timestampMS - filtered[i - 1].timestampMS;
        assert.ok(gap >= MIN_CLIP_DURATION_MS);
      }
    });
  });

  describe("3. Single Clip vs Multi-Clip Synchronization", () => {
    const audioTrack: EditorAudioTrack = {
      id: "track-1",
      musicID: 101,
      title: "SalemX Rhythm",
      audioURL: "https://example.com/audio.mp3",
      startMS: 0,
      endMS: 6000,
      offsetMS: 0,
      durationMS: 6000,
      volume: 0.8,
    };

    const mockBeats: BeatMarker[] = [
      { timestampMS: 1000, energy: 0.9, isDownbeat: true },
      { timestampMS: 2000, energy: 0.8, isDownbeat: false },
      { timestampMS: 3000, energy: 0.9, isDownbeat: true },
      { timestampMS: 4000, energy: 0.8, isDownbeat: false },
      { timestampMS: 5000, energy: 0.95, isDownbeat: true },
    ];

    it("slices a single video clip into continuous sequential segments without duplication", () => {
      const singleClip: EditorClip = {
        id: "clip-single",
        uri: "file:///video1.mp4",
        name: "clip1.mp4",
        durationMS: 6000,
        trimStartMS: 0,
        trimEndMS: 6000,
        speed: 1.0,
      };

      const result = synchronizeClipsToBeats(
        [singleClip],
        mockBeats,
        audioTrack,
        "balanced",
        MIN_CLIP_DURATION_MS
      );

      assert.ok(result.length > 1);

      for (const c of result) {
        assert.ok(c.trimEndMS - c.trimStartMS >= MIN_CLIP_DURATION_MS);
        assert.equal(c.uri, singleClip.uri);
      }

      for (let i = 1; i < result.length; i++) {
        assert.equal(result[i].trimStartMS, result[i - 1].trimEndMS);
      }

      assert.equal(result[0].trimStartMS, singleClip.trimStartMS);
      assert.equal(result[result.length - 1].trimEndMS, singleClip.trimEndMS);
    });

    it("merges partial tail segment into previous segment when remainder < 500ms to preserve 100% footage", () => {
      // 3200ms clip with beats at 1000ms, 2000ms, 2800ms
      // If cut at 2800ms, remaining tail is 400ms (< 500ms)
      const singleClip: EditorClip = {
        id: "clip-remainder",
        uri: "file:///video-remainder.mp4",
        name: "rem.mp4",
        durationMS: 3200,
        trimStartMS: 0,
        trimEndMS: 3200,
        speed: 1.0,
      };

      const testBeats: BeatMarker[] = [
        { timestampMS: 1000, energy: 0.9, isDownbeat: true },
        { timestampMS: 2000, energy: 0.9, isDownbeat: true },
        { timestampMS: 2800, energy: 0.9, isDownbeat: true },
      ];

      const result = synchronizeClipsToBeats(
        [singleClip],
        testBeats,
        audioTrack,
        "balanced",
        MIN_CLIP_DURATION_MS
      );

      // Verify each clip is strictly >= 500ms
      for (const c of result) {
        assert.ok(c.trimEndMS - c.trimStartMS >= MIN_CLIP_DURATION_MS);
      }

      // Verify 100% of footage is preserved (0ms to 3200ms)
      assert.equal(result[0].trimStartMS, 0);
      assert.equal(result[result.length - 1].trimEndMS, 3200);

      // Verify no gaps between clips
      for (let i = 1; i < result.length; i++) {
        assert.equal(result[i].trimStartMS, result[i - 1].trimEndMS);
      }
    });

    it("handles very short source video (< 500ms) safely without splitting", () => {
      const shortClip: EditorClip = {
        id: "clip-short",
        uri: "file:///short.mp4",
        name: "short.mp4",
        durationMS: 400,
        trimStartMS: 0,
        trimEndMS: 400,
        speed: 1.0,
      };

      const result = synchronizeClipsToBeats(
        [shortClip],
        mockBeats,
        audioTrack,
        "balanced",
        MIN_CLIP_DURATION_MS
      );

      assert.equal(result.length, 1);
      assert.equal(result[0].trimStartMS, 0);
      assert.equal(result[0].trimEndMS, 400);
    });

    it("slices a single video clip with 2.0x playback speed accurately", () => {
      // 6000ms source at 2x speed = 3000ms playable timeline duration
      // Cuts at beats (e.g. 1000ms, 2000ms timeline) should slice source at 2000ms, 4000ms
      const speedClip: EditorClip = {
        id: "clip-speed-2x",
        uri: "file:///speed2x.mp4",
        name: "speed2x.mp4",
        durationMS: 6000,
        trimStartMS: 0,
        trimEndMS: 6000,
        speed: 2.0,
      };

      const beats: BeatMarker[] = [
        { timestampMS: 1000, energy: 0.9, isDownbeat: true },
        { timestampMS: 2000, energy: 0.9, isDownbeat: true },
      ];

      const result = synchronizeClipsToBeats(
        [speedClip],
        beats,
        audioTrack,
        "balanced",
        MIN_CLIP_DURATION_MS
      );

      assert.equal(result.length, 3);
      // Segment 1: timeline 0..1000ms => source 0..2000ms
      assert.equal(result[0].trimStartMS, 0);
      assert.equal(result[0].trimEndMS, 2000);
      // Segment 2: timeline 1000..2000ms => source 2000..4000ms
      assert.equal(result[1].trimStartMS, 2000);
      assert.equal(result[1].trimEndMS, 4000);
      // Segment 3: timeline 2000..3000ms => source 4000..6000ms
      assert.equal(result[2].trimStartMS, 4000);
      assert.equal(result[2].trimEndMS, 6000);

      // Verify no frame gaps and total source footage preserved
      assert.equal(result[0].trimStartMS, 0);
      assert.equal(result[2].trimEndMS, 6000);
      for (const c of result) {
        assert.equal(c.speed, 2.0);
        const playableMS = (c.trimEndMS - c.trimStartMS) / 2.0;
        assert.ok(playableMS >= MIN_CLIP_DURATION_MS);
      }
    });

    it("clamps multi-clip trim boundaries strictly within source duration", () => {
      const clips: EditorClip[] = [
        {
          id: "c-short-source",
          uri: "file:///c1.mp4",
          name: "c1.mp4",
          durationMS: 1200, // source file is only 1.2s
          trimStartMS: 0,
          trimEndMS: 1000,
          speed: 1.0,
        },
        {
          id: "c-normal",
          uri: "file:///c2.mp4",
          name: "c2.mp4",
          durationMS: 5000,
          trimStartMS: 0,
          trimEndMS: 2000,
          speed: 1.0,
        },
      ];

      const result = synchronizeClipsToBeats(
        clips,
        mockBeats,
        audioTrack,
        "balanced",
        MIN_CLIP_DURATION_MS
      );

      // Clip 1 must never exceed its source durationMS of 1200ms
      assert.ok(result[0].trimEndMS <= 1200);
      assert.ok(result[0].trimStartMS >= 0);
      assert.ok(result[1].trimEndMS <= 5000);
    });

    it("correctly handles clips shorter than 500ms without inventing footage or exceeding boundaries", () => {
      const shortClips: EditorClip[] = [
        {
          id: "tiny-clip",
          uri: "file:///tiny.mp4",
          name: "tiny.mp4",
          durationMS: 200, // Insufficient footage: only 200ms total
          trimStartMS: 0,
          trimEndMS: 200,
          speed: 1.0,
        },
        {
          id: "exact-500",
          uri: "file:///exact.mp4",
          name: "exact.mp4",
          durationMS: 500, // Exactly 500ms
          trimStartMS: 0,
          trimEndMS: 500,
          speed: 1.0,
        },
        {
          id: "long-clip",
          uri: "file:///long.mp4",
          name: "long.mp4",
          durationMS: 4000,
          trimStartMS: 0,
          trimEndMS: 2000,
          speed: 1.0,
        },
      ];

      const result = synchronizeClipsToBeats(
        shortClips,
        mockBeats,
        audioTrack,
        "balanced",
        MIN_CLIP_DURATION_MS
      );

      assert.equal(result.length, 3);
      // For tiny-clip: source is 200ms, cannot exceed 200ms
      assert.equal(result[0].trimStartMS, 0);
      assert.equal(result[0].trimEndMS, 200);
      assert.ok(result[0].trimEndMS <= shortClips[0].durationMS);

      // For exact-500: source is 500ms
      assert.equal(result[1].trimStartMS, 0);
      assert.equal(result[1].trimEndMS, 500);
      assert.ok(result[1].trimEndMS <= shortClips[1].durationMS);

      // For long-clip: within 4000ms
      assert.ok(result[2].trimEndMS <= 4000);
      assert.ok(result[2].trimEndMS - result[2].trimStartMS >= 500);
    });

    it("scales source trim boundaries accurately for different playback speeds (0.5x, 1.5x, 2.0x)", () => {
      const multiSpeedClips: EditorClip[] = [
        {
          id: "slow-clip",
          uri: "file:///slow.mp4",
          name: "slow.mp4",
          durationMS: 5000,
          trimStartMS: 0,
          trimEndMS: 2000,
          speed: 0.5, // 0.5x: 1s timeline = 0.5s source footage
        },
        {
          id: "fast-clip",
          uri: "file:///fast.mp4",
          name: "fast.mp4",
          durationMS: 6000,
          trimStartMS: 0,
          trimEndMS: 2000,
          speed: 2.0, // 2.0x: 1s timeline = 2.0s source footage
        },
      ];

      const result = synchronizeClipsToBeats(
        multiSpeedClips,
        mockBeats,
        audioTrack,
        "balanced",
        MIN_CLIP_DURATION_MS
      );

      assert.equal(result.length, 2);
      // Speed properties preserved
      assert.equal(result[0].speed, 0.5);
      assert.equal(result[1].speed, 2.0);

      // Both clips satisfy durationMS boundaries
      assert.ok(result[0].trimEndMS <= 5000);
      assert.ok(result[1].trimEndMS <= 6000);

      // Verify minimum source requirements with speed scaling
      const slowSourceDur = result[0].trimEndMS - result[0].trimStartMS;
      const slowPlayableDur = slowSourceDur / 0.5;
      assert.ok(slowPlayableDur >= MIN_CLIP_DURATION_MS, `Playable duration ${slowPlayableDur}ms must be >= 500ms`);

      const fastSourceDur = result[1].trimEndMS - result[1].trimStartMS;
      const fastPlayableDur = fastSourceDur / 2.0;
      assert.ok(fastPlayableDur >= MIN_CLIP_DURATION_MS, `Playable duration ${fastPlayableDur}ms must be >= 500ms`);
    });

    it("aligns multi-clip cut points with musical beats", () => {
      const clips: EditorClip[] = [
        {
          id: "c1",
          uri: "file:///v1.mp4",
          name: "v1.mp4",
          durationMS: 5000,
          trimStartMS: 0,
          trimEndMS: 1500,
          speed: 1.0,
        },
        {
          id: "c2",
          uri: "file:///v2.mp4",
          name: "v2.mp4",
          durationMS: 5000,
          trimStartMS: 0,
          trimEndMS: 1500,
          speed: 1.0,
        },
        {
          id: "c3",
          uri: "file:///v3.mp4",
          name: "v3.mp4",
          durationMS: 5000,
          trimStartMS: 0,
          trimEndMS: 2000,
          speed: 1.0,
        },
      ];

      const result = synchronizeClipsToBeats(
        clips,
        mockBeats,
        audioTrack,
        "balanced",
        MIN_CLIP_DURATION_MS
      );

      assert.equal(result.length, 3);
      assert.equal(result[0].id, "c1");
      assert.equal(result[1].id, "c2");
      assert.equal(result[2].id, "c3");

      for (const c of result) {
        assert.ok(c.trimEndMS - c.trimStartMS >= MIN_CLIP_DURATION_MS);
      }
    });

    it("preserves clips untouched if beat list is empty or track missing", () => {
      const clip: EditorClip = {
        id: "c1",
        uri: "file:///v1.mp4",
        name: "v1.mp4",
        durationMS: 3000,
        trimStartMS: 0,
        trimEndMS: 3000,
        speed: 1.0,
      };

      const resultNoTrack = synchronizeClipsToBeats([clip], mockBeats, null, "balanced");
      assert.equal(resultNoTrack[0].trimStartMS, 0);
      assert.equal(resultNoTrack[0].trimEndMS, 3000);

      const resultNoBeats = synchronizeClipsToBeats([clip], [], audioTrack, "balanced");
      assert.equal(resultNoBeats[0].trimStartMS, 0);
      assert.equal(resultNoBeats[0].trimEndMS, 3000);
    });
  });

  describe("4. Manifest & Export Pipeline Compatibility", () => {
    it("produces valid EditorProjectManifest with beatSync metadata", () => {
      const manifest: EditorProjectManifest = {
        version: 1,
        clips: [
          {
            id: "c1",
            uri: "file:///v1.mp4",
            name: "v1.mp4",
            durationMS: 4000,
            trimStartMS: 0,
            trimEndMS: 2000,
            speed: 1.0,
          },
          {
            id: "c2",
            uri: "file:///v1.mp4",
            name: "v1.mp4",
            durationMS: 4000,
            trimStartMS: 2000,
            trimEndMS: 4000,
            speed: 1.0,
          },
        ],
        audioTrack: {
          id: "track-1",
          musicID: 101,
          title: "SalemX Rhythm",
          audioURL: "https://example.com/audio.mp3",
          startMS: 0,
          endMS: 4000,
          offsetMS: 0,
          durationMS: 4000,
          volume: 0.8,
        },
        originalAudioVolume: 1.0,
        originalAudioMuted: false,
        textOverlays: [],
        stickers: [],
        filter: "normal",
        beatSync: {
          intensity: "balanced",
          appliedAt: 1700000000000,
          bpm: 120,
        },
      };

      assert.equal(manifest.beatSync?.intensity, "balanced");
      assert.equal(manifest.beatSync?.bpm, 120);
      assert.equal(manifest.clips.length, 2);
      assert.equal(manifest.clips[0].trimEndMS - manifest.clips[0].trimStartMS, 2000);
    });
  });
});
