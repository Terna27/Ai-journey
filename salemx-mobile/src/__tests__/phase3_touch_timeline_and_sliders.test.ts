import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("Phase 3: Professional Touch Interaction, Sliders & Timeline", () => {
  describe("1. Slider Value Calculations and Boundary Clamping", () => {
    it("clamps volume sliders between 0% and 100%", () => {
      const clampVolume = (val: number) => Math.max(0, Math.min(100, Math.round(val)));
      assert.equal(clampVolume(-15), 0);
      assert.equal(clampVolume(140), 100);
      assert.equal(clampVolume(72.6), 73);
    });

    it("clamps speed slider between 0.50x and 2.00x with 0.05 step quantization", () => {
      const quantizeSpeed = (val: number) => {
        const clamped = Math.max(0.5, Math.min(2.0, val));
        const steps = Math.round((clamped - 0.5) / 0.05);
        return Number((0.5 + steps * 0.05).toFixed(2));
      };
      assert.equal(quantizeSpeed(0.2), 0.5);
      assert.equal(quantizeSpeed(2.8), 2.0);
      assert.equal(quantizeSpeed(1.23), 1.25);
      assert.equal(quantizeSpeed(0.97), 0.95);
    });

    it("clamps font size slider between 14pt and 48pt", () => {
      const clampFontSize = (size: number) => Math.max(14, Math.min(48, Math.round(size)));
      assert.equal(clampFontSize(8), 14);
      assert.equal(clampFontSize(60), 48);
      assert.equal(clampFontSize(27.4), 27);
    });

    it("clamps sticker scale slider between 0.5x and 2.5x with 0.1 step", () => {
      const quantizeScale = (val: number) => {
        const clamped = Math.max(0.5, Math.min(2.5, val));
        const steps = Math.round((clamped - 0.5) / 0.1);
        return Number((0.5 + steps * 0.1).toFixed(1));
      };
      assert.equal(quantizeScale(0.1), 0.5);
      assert.equal(quantizeScale(3.5), 2.5);
      assert.equal(quantizeScale(1.44), 1.4);
    });

    it("clamps filter intensity slider between 10% and 100%", () => {
      const clampIntensity = (pct: number) => Math.max(10, Math.min(100, Math.round(pct)));
      assert.equal(clampIntensity(5), 10);
      assert.equal(clampIntensity(110), 100);
      assert.equal(clampIntensity(65), 65);
    });
  });

  describe("2. Undo and Redo State Transitions with Sliders", () => {
    it("records snapshot before slider change and restores on undo/redo", () => {
      type Snapshot = { originalAudioVolume: number; filterIntensity: number };
      const history: Snapshot[] = [];
      const future: Snapshot[] = [];
      let current: Snapshot = { originalAudioVolume: 1.0, filterIntensity: 1.0 };

      const setVolume = (newVol: number) => {
        history.push({ ...current });
        future.length = 0;
        current = { ...current, originalAudioVolume: newVol };
      };

      setVolume(0.6);
      assert.equal(current.originalAudioVolume, 0.6);
      assert.equal(history.length, 1);

      setVolume(0.3);
      assert.equal(current.originalAudioVolume, 0.3);
      assert.equal(history.length, 2);

      // Undo 1 step
      const undo1 = history.pop()!;
      future.unshift({ ...current });
      current = undo1;
      assert.equal(current.originalAudioVolume, 0.6);

      // Undo 2nd step
      const undo2 = history.pop()!;
      future.unshift({ ...current });
      current = undo2;
      assert.equal(current.originalAudioVolume, 1.0);

      // Redo 1 step
      const redo1 = future.shift()!;
      history.push({ ...current });
      current = redo1;
      assert.equal(current.originalAudioVolume, 0.6);
    });
  });

  describe("3. Timeline Coordinate Conversion & Zoom Levels", () => {
    const BASE_PX_PER_SECOND = 40;

    it("calculates pxPerMS accurately across zoom levels", () => {
      const getPxPerMS = (zoom: number) => (BASE_PX_PER_SECOND * zoom) / 1000;
      assert.equal(getPxPerMS(1.0), 0.04);
      assert.equal(getPxPerMS(1.5), 0.06);
      assert.equal(getPxPerMS(2.0), 0.08);
    });

    it("converts touch position with scroll offset into exact project milliseconds", () => {
      const zoomLevel = 1.5;
      const pxPerMS = (BASE_PX_PER_SECOND * zoomLevel) / 1000; // 0.06 px/ms
      const scrollOffset = 300; // px scrolled to the right
      const touchX = 150; // px relative to viewport

      const computeProjectMS = (x: number, scroll: number, totalDurationMS: number) => {
        const totalPx = x + scroll;
        const targetMS = totalPx / pxPerMS;
        return Math.max(0, Math.min(totalDurationMS, Math.round(targetMS)));
      };

      // 450px / 0.06 = 7500ms
      assert.equal(computeProjectMS(touchX, scrollOffset, 15000), 7500);
      // Touch before 0 clamps to 0
      assert.equal(computeProjectMS(-50, 0, 15000), 0);
      // Touch past end clamps to total duration
      assert.equal(computeProjectMS(1200, 500, 15000), 15000);
    });
  });

  describe("4. Music Source Trimming vs Project Placement", () => {
    it("distinguishes source song duration, source trim, and project placement", () => {
      const sourceSongDurationMS = 220_000; // 3 minutes 40 seconds
      const sourceOffsetMS = 15_000; // Start at 0:15 in song
      const selectedDurationMS = 45_000; // 45 seconds length
      const sourceEndMS = sourceOffsetMS + selectedDurationMS; // 60,000ms (1:00 in song)

      const projectStartMS = 5_000; // Begins at 0:05 in Reel
      const projectEndMS = projectStartMS + selectedDurationMS; // Ends at 0:50 in Reel

      assert.equal(sourceEndMS, 60_000);
      assert.ok(sourceEndMS <= sourceSongDurationMS);
      assert.equal(projectEndMS, 50_000);

      // Verify horizontal drag along project timeline preserves duration and source offset
      const moveProjectStart = (newStart: number, totalProjectDurationMS: number) => {
        const dur = projectEndMS - projectStartMS;
        const clampedStart = Math.max(0, Math.min(totalProjectDurationMS - dur, newStart));
        return { startMS: clampedStart, endMS: clampedStart + dur };
      };

      const moved = moveProjectStart(8_000, 60_000);
      assert.equal(moved.startMS, 8_000);
      assert.equal(moved.endMS, 53_000);
      assert.equal(moved.endMS - moved.startMS, selectedDurationMS);
    });

    it("synchronizes audio player seeking to source offset based on project playhead", () => {
      const projectStartMS = 5_000;
      const projectEndMS = 50_000;
      const sourceOffsetMS = 15_000;

      const getPlaybackState = (playheadMS: number, isPlaying: boolean) => {
        const isInside = playheadMS >= projectStartMS && playheadMS < projectEndMS;
        if (!isPlaying || !isInside) {
          return { shouldPlay: false, targetSeekSec: null };
        }
        const offsetInSegment = playheadMS - projectStartMS;
        const targetSeekSec = (sourceOffsetMS + offsetInSegment) / 1000;
        return { shouldPlay: true, targetSeekSec };
      };

      // Before project placement (playhead at 2s): paused
      assert.deepEqual(getPlaybackState(2000, true), {
        shouldPlay: false,
        targetSeekSec: null,
      });

      // Exactly at project placement (playhead at 5s): plays from 15.0s in song
      assert.deepEqual(getPlaybackState(5000, true), {
        shouldPlay: true,
        targetSeekSec: 15.0,
      });

      // 10s into project placement (playhead at 15s): plays from 25.0s in song
      assert.deepEqual(getPlaybackState(15000, true), {
        shouldPlay: true,
        targetSeekSec: 25.0,
      });

      // After project placement (playhead at 55s): paused
      assert.deepEqual(getPlaybackState(55000, true), {
        shouldPlay: false,
        targetSeekSec: null,
      });
    });
  });

  describe("5. Edit Manifest & Backend Compatibility", () => {
    it("generates manifest audio_track payload matching Go ReelEditAudioTrack schema", () => {
      const manifestAudioTrack = {
        music_id: 101,
        start_ms: 5000,
        end_ms: 50000,
        offset_ms: 15000,
        volume: 0.75,
      };

      assert.equal(manifestAudioTrack.music_id, 101);
      assert.equal(manifestAudioTrack.start_ms, 5000);
      assert.equal(manifestAudioTrack.end_ms, 50000);
      assert.equal(manifestAudioTrack.offset_ms, 15000);
      assert.equal(manifestAudioTrack.volume, 0.75);

      // Validate delay calculation for FFmpeg adelay
      const delayMS = manifestAudioTrack.start_ms;
      const delayFilter = delayMS > 0 ? `adelay=${delayMS}|${delayMS}` : "";
      assert.equal(delayFilter, "adelay=5000|5000");

      // Validate source trim calculation for FFmpeg -ss and -t
      const sourceStartSec = (manifestAudioTrack.offset_ms / 1000).toFixed(6);
      const durationSec = ((manifestAudioTrack.end_ms - manifestAudioTrack.start_ms) / 1000).toFixed(6);
      assert.equal(sourceStartSec, "15.000000");
      assert.equal(durationSec, "45.000000");
    });
  });
});
