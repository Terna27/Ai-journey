import test from "node:test";
import assert from "node:assert/strict";

import {
  computeDampedPullOffset,
  computePullProgress,
  HOME_PULL_MAX_OFFSET,
  HOME_PULL_THRESHOLD,
  shouldCapturePullGesture,
  shouldTriggerPullRefresh,
} from "../utils/homePullToRefresh.ts";

test("computeDampedPullOffset applies gentle resistance and caps below max offset", () => {
  assert.equal(computeDampedPullOffset(0), 0);
  assert.equal(computeDampedPullOffset(-30), 0);

  const smallPull = computeDampedPullOffset(20);
  const mediumPull = computeDampedPullOffset(95);
  const hugePull = computeDampedPullOffset(2000);

  assert.ok(smallPull > 0 && smallPull < 20);
  assert.ok(mediumPull >= HOME_PULL_THRESHOLD);
  assert.ok(hugePull <= HOME_PULL_MAX_OFFSET);
});

test("computePullProgress normalizes pull offset between 0 and 1 at threshold", () => {
  assert.equal(computePullProgress(0), 0);
  assert.equal(computePullProgress(-10), 0);
  assert.equal(computePullProgress(HOME_PULL_THRESHOLD / 2), 0.5);
  assert.equal(computePullProgress(HOME_PULL_THRESHOLD), 1);
  assert.equal(computePullProgress(HOME_PULL_MAX_OFFSET), 1);
});

test("shouldCapturePullGesture captures only downward pulls at top when idle", () => {
  assert.equal(
    shouldCapturePullGesture({
      scrollOffsetY: 0,
      dx: 2,
      dy: 24,
      isRefreshing: false,
    }),
    true,
  );

  // Scrolled down: normal scroll back to top owns the gesture
  assert.equal(
    shouldCapturePullGesture({
      scrollOffsetY: 18,
      dx: 0,
      dy: 30,
      isRefreshing: false,
    }),
    false,
  );

  // Upward scroll from top
  assert.equal(
    shouldCapturePullGesture({
      scrollOffsetY: 0,
      dx: 0,
      dy: -25,
      isRefreshing: false,
    }),
    false,
  );

  // Horizontal carousel / Reels swipe
  assert.equal(
    shouldCapturePullGesture({
      scrollOffsetY: 0,
      dx: -40,
      dy: 14,
      isRefreshing: false,
    }),
    false,
  );

  // Repeat pull while refresh already in progress
  assert.equal(
    shouldCapturePullGesture({
      scrollOffsetY: 0,
      dx: 0,
      dy: 30,
      isRefreshing: true,
    }),
    false,
  );
});

test("shouldTriggerPullRefresh stays synced to threshold and ignores repeat triggers", () => {
  assert.equal(
    shouldTriggerPullRefresh({
      pullOffset: HOME_PULL_THRESHOLD - 0.1,
      isRefreshing: false,
    }),
    false,
  );

  assert.equal(
    shouldTriggerPullRefresh({
      pullOffset: HOME_PULL_THRESHOLD,
      isRefreshing: false,
    }),
    true,
  );

  assert.equal(
    shouldTriggerPullRefresh({
      pullOffset: HOME_PULL_MAX_OFFSET,
      isRefreshing: true,
    }),
    false,
  );
});
