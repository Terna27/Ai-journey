import { describe, it } from "node:test";
import assert from "node:assert/strict";

import {
  extractLocalMicrophoneLevelFromStats,
  getHostLiveMicState,
  normalizeMicrophoneAudioLevel,
  resetHostLiveMicState,
  selectHostLiveMicStateForSession,
  smoothMicrophoneLevel,
  updateHostLiveMicState,
} from "../live/micLevelCore.ts";

describe("Live microphone level indicator logic", () => {
  it("keeps quiet room noise calm at zero while distinguishing soft and loud speech", () => {
    assert.equal(normalizeMicrophoneAudioLevel(0), 0);
    assert.equal(normalizeMicrophoneAudioLevel(0.01), 0);
    assert.equal(normalizeMicrophoneAudioLevel(0.018), 0);

    const soft = normalizeMicrophoneAudioLevel(0.06);
    const loud = normalizeMicrophoneAudioLevel(0.5);

    assert.ok(soft > 0.1 && soft < 0.4, `expected soft speech in (0.1, 0.4), got ${soft}`);
    assert.ok(loud > 0.7 && loud <= 1, `expected loud speech in (0.7, 1], got ${loud}`);
    assert.ok(loud > soft);
  });

  it("smooths speech onset and decay without flickering and settles back to 0 in silence", () => {
    let level = smoothMicrophoneLevel(0, 0.8);
    assert.ok(level > 0.3 && level < 0.5);

    // Brief micro-dip between syllables decays gently instead of snapping to 0.
    const afterDip = smoothMicrophoneLevel(level, 0);
    assert.ok(afterDip > 0.25 && afterDip < level);

    // Sustained silence settles cleanly to 0.
    level = afterDip;
    for (let i = 0; i < 30; i += 1) {
      level = smoothMicrophoneLevel(level, 0);
    }
    assert.equal(level, 0);
  });

  it("extracts audioLevel directly or via delta energy from WebRTC media-source stats", () => {
    const directReport = new Map([
      ["audio-source", { type: "media-source", kind: "audio", audioLevel: 0.34 }],
    ]);
    const direct = extractLocalMicrophoneLevelFromStats(directReport);
    assert.equal(direct.level, 0.34);

    const firstSampleReport = [
      {
        type: "media-source",
        kind: "audio",
        totalAudioEnergy: 0.1,
        totalSamplesDuration: 1.0,
      },
    ];
    const first = extractLocalMicrophoneLevelFromStats(firstSampleReport);
    assert.equal(first.level, null);
    assert.ok(first.energySample);

    const secondSampleReport = [
      {
        type: "media-source",
        kind: "audio",
        totalAudioEnergy: 0.19,
        totalSamplesDuration: 2.0,
      },
    ];
    const second = extractLocalMicrophoneLevelFromStats(
      secondSampleReport,
      first.energySample,
    );
    assert.ok(
      second.level !== null && Math.abs(second.level - 0.3) < 0.001,
      `expected RMS ~0.3, got ${second.level}`,
    );
  });

  it("mirrors active, muted, and disconnected mic state per session ID", () => {
    resetHostLiveMicState();
    assert.equal(getHostLiveMicState().status, "disconnected");

    updateHostLiveMicState({
      sessionId: "sess-live",
      status: "connected",
      muted: false,
      level: 0.62,
    });

    const activeView = selectHostLiveMicStateForSession(
      getHostLiveMicState(),
      "sess-live",
    );
    assert.equal(activeView.status, "connected");
    assert.equal(activeView.muted, false);
    assert.equal(activeView.level, 0.62);

    const otherSessionView = selectHostLiveMicStateForSession(
      getHostLiveMicState(),
      "sess-other",
    );
    assert.equal(otherSessionView.status, "disconnected");
    assert.equal(otherSessionView.level, 0);

    updateHostLiveMicState({
      sessionId: "sess-live",
      status: "connected",
      muted: true,
      level: 0.62,
    });
    assert.equal(getHostLiveMicState().muted, true);
    assert.equal(getHostLiveMicState().level, 0);

    resetHostLiveMicState("sess-live");
    assert.equal(getHostLiveMicState().status, "disconnected");
    assert.equal(getHostLiveMicState().level, 0);
  });
});
