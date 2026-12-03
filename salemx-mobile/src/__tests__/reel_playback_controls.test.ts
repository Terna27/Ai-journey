import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  computeReelSeekTargetSeconds,
  REEL_SEEK_SECONDS,
  resolveReelDurationSeconds,
  seekReelPlayer,
} from "../utils/reelPlaybackControls.ts";

test("clamps backward seeks at 0 near the start of the Reel", () => {
  assert.equal(
    computeReelSeekTargetSeconds({
      currentSeconds: 2.3,
      durationSeconds: 30,
      deltaSeconds: -REEL_SEEK_SECONDS,
    }),
    0,
  );

  assert.equal(
    computeReelSeekTargetSeconds({
      currentSeconds: 0,
      durationSeconds: 30,
      deltaSeconds: -REEL_SEEK_SECONDS,
    }),
    0,
  );

  assert.equal(
    computeReelSeekTargetSeconds({
      currentSeconds: 12.5,
      durationSeconds: 30,
      deltaSeconds: -REEL_SEEK_SECONDS,
    }),
    7.5,
  );
});

test("clamps forward seeks within the Reel duration near the end", () => {
  assert.equal(
    computeReelSeekTargetSeconds({
      currentSeconds: 11.4,
      durationSeconds: 14,
      deltaSeconds: REEL_SEEK_SECONDS,
    }),
    14,
  );

  assert.equal(
    computeReelSeekTargetSeconds({
      currentSeconds: 14,
      durationSeconds: 14,
      deltaSeconds: REEL_SEEK_SECONDS,
    }),
    14,
  );

  assert.equal(
    computeReelSeekTargetSeconds({
      currentSeconds: 4.5,
      durationSeconds: 14,
      deltaSeconds: REEL_SEEK_SECONDS,
    }),
    9.5,
  );
});

test("resolves Reel duration from player, tracked duration, or reel metadata", () => {
  assert.equal(
    resolveReelDurationSeconds({
      playerDurationSeconds: 18.2,
      trackedDurationMS: 15000,
      reelDurationMS: 12000,
    }),
    18.2,
  );

  assert.equal(
    resolveReelDurationSeconds({
      playerDurationSeconds: 0,
      trackedDurationMS: 15000,
      reelDurationMS: 12000,
    }),
    15,
  );

  assert.equal(
    resolveReelDurationSeconds({
      playerDurationSeconds: Number.NaN,
      trackedDurationMS: 0,
      reelDurationMS: 12500,
    }),
    12.5,
  );
});

test("seeking affects only the active, focused Reel and preserves playing/paused state", () => {
  let activePlayCalls = 0;
  let activePauseCalls = 0;
  const activePlayer = {
    currentTime: 8,
    duration: 20,
    playing: true,
    play: () => {
      activePlayCalls += 1;
      activePlayer.playing = true;
    },
    pause: () => {
      activePauseCalls += 1;
      activePlayer.playing = false;
    },
  };

  let inactivePlayCalls = 0;
  let inactivePauseCalls = 0;
  const inactivePlayer = {
    currentTime: 3,
    duration: 20,
    playing: false,
    play: () => {
      inactivePlayCalls += 1;
    },
    pause: () => {
      inactivePauseCalls += 1;
    },
  };

  // Inactive Reel must ignore seek
  const inactiveResult = seekReelPlayer({
    active: false,
    screenFocused: true,
    player: inactivePlayer,
    deltaSeconds: REEL_SEEK_SECONDS,
  });
  assert.deepEqual(inactiveResult, { sought: false, targetSeconds: null });
  assert.equal(inactivePlayer.currentTime, 3);
  assert.equal(inactivePlayCalls, 0);
  assert.equal(inactivePauseCalls, 0);

  // Unfocused screen must ignore seek
  const unfocusedResult = seekReelPlayer({
    active: true,
    screenFocused: false,
    player: activePlayer,
    deltaSeconds: REEL_SEEK_SECONDS,
  });
  assert.deepEqual(unfocusedResult, { sought: false, targetSeconds: null });
  assert.equal(activePlayer.currentTime, 8);

  // Active playing Reel seeks forward and stays playing
  const playingSeek = seekReelPlayer({
    active: true,
    screenFocused: true,
    player: activePlayer,
    deltaSeconds: REEL_SEEK_SECONDS,
  });
  assert.deepEqual(playingSeek, { sought: true, targetSeconds: 13 });
  assert.equal(activePlayer.currentTime, 13);
  assert.equal(activePlayer.playing, true);
  assert.equal(activePlayCalls, 0);
  assert.equal(activePauseCalls, 0);

  // Active paused Reel seeks backward and stays paused
  activePlayer.playing = false;
  const pausedSeek = seekReelPlayer({
    active: true,
    screenFocused: true,
    player: activePlayer,
    deltaSeconds: -REEL_SEEK_SECONDS,
  });
  assert.deepEqual(pausedSeek, { sought: true, targetSeconds: 8 });
  assert.equal(activePlayer.currentTime, 8);
  assert.equal(activePlayer.playing, false);
  assert.equal(activePlayCalls, 0);
  assert.equal(activePauseCalls, 0);
});

test("supports rapid consecutive seeks via overrideCurrentSeconds and handles unknown duration safely", () => {
  const player = {
    currentTime: 16,
    duration: 0,
    playing: false,
  };

  const first = seekReelPlayer({
    active: true,
    screenFocused: true,
    player,
    reelDurationMS: 20000,
    deltaSeconds: -REEL_SEEK_SECONDS,
  });
  assert.deepEqual(first, { sought: true, targetSeconds: 11 });

  // Simulate rapid second tap before native player.currentTime updates
  player.currentTime = 16;
  const second = seekReelPlayer({
    active: true,
    screenFocused: true,
    player,
    reelDurationMS: 20000,
    deltaSeconds: -REEL_SEEK_SECONDS,
    overrideCurrentSeconds: first.targetSeconds ?? undefined,
  });
  assert.deepEqual(second, { sought: true, targetSeconds: 6 });

  // Unknown duration clamps back to 0 and avoids advancing forward blindly
  const unknownDurPlayer = {
    currentTime: 2,
    duration: 0,
  };
  const backUnknown = seekReelPlayer({
    active: true,
    screenFocused: true,
    player: unknownDurPlayer,
    deltaSeconds: -REEL_SEEK_SECONDS,
  });
  assert.deepEqual(backUnknown, { sought: true, targetSeconds: 0 });

  unknownDurPlayer.currentTime = 2;
  const fwdUnknown = seekReelPlayer({
    active: true,
    screenFocused: true,
    player: unknownDurPlayer,
    deltaSeconds: REEL_SEEK_SECONDS,
  });
  assert.deepEqual(fwdUnknown, { sought: true, targetSeconds: 2 });
});

test("ReelCard renders circular Play/Pause and 5s seek controls together without darkening the video", () => {
  const reelCardPath = path.resolve(
    import.meta.dirname,
    "../components/reels/ReelCard.tsx",
  );
  const source = fs.readFileSync(reelCardPath, "utf8");

  // True circle behind Play/Pause (width === height === 58, borderRadius === 29)
  assert.match(
    source,
    /playCircle:\s*\{[^}]*width:\s*58,[^}]*height:\s*58,[^}]*borderRadius:\s*29,/s,
  );
  // True circles for seek buttons (width === height === 48, borderRadius === 24)
  assert.match(
    source,
    /seekCircle:\s*\{[^}]*width:\s*48,[^}]*height:\s*48,[^}]*borderRadius:\s*24,/s,
  );

  // Overlay wrapper stays transparent so only buttons have dark backgrounds
  const overlayMatch = source.match(/centerControlsOverlay:\s*\{[^}]*\}/s);
  assert.ok(overlayMatch, "centerControlsOverlay style should exist");
  assert.equal(/backgroundColor/i.test(overlayMatch[0]), false);

  // Visible "5" seek icons and required accessibility labels
  assert.ok(source.includes('name="replay-5"'));
  assert.ok(source.includes('name="forward-5"'));
  assert.ok(source.includes('accessibilityLabel="Back 5 seconds"'));
  assert.ok(source.includes('accessibilityLabel="Forward 5 seconds"'));
  assert.ok(source.includes('accessibilityLabel={manuallyPaused ? "Play Reel" : "Pause Reel"}'));

  // All three buttons appear together inside the single showCenterControls block
  assert.ok(source.includes("showCenterControls ?"));
  assert.ok(source.includes("active && screenFocused && (manuallyPaused || controlsVisible)"));
});
