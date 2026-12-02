import test from "node:test";
import assert from "node:assert/strict";

import { spacing } from "../theme/spacing.ts";
import {
  resolveAvailableViewportHeight,
  resolveScreenTopPadding,
  SCREEN_TOP_PADDING,
} from "../components/layout/screenSpacing.ts";

test("SCREEN_TOP_PADDING reuses theme spacing.md", () => {
  assert.equal(SCREEN_TOP_PADDING, spacing.md);
});

test("resolveScreenTopPadding applies safe-area top inset once when no header is shown", () => {
  assert.equal(
    resolveScreenTopPadding({ insetTop: 38, headerShown: false }),
    38 + spacing.md,
  );
  assert.equal(
    resolveScreenTopPadding({ insetTop: 0, headerShown: false }),
    spacing.md,
  );
  assert.equal(
    resolveScreenTopPadding({ insetTop: -4, headerShown: false }),
    spacing.md,
  );
});

test("resolveScreenTopPadding avoids double top inset when navigation header is shown", () => {
  assert.equal(
    resolveScreenTopPadding({ insetTop: 44, headerShown: true }),
    spacing.md,
  );
});

test("resolveScreenTopPadding skips inset when includeSafeArea is false", () => {
  assert.equal(
    resolveScreenTopPadding({
      insetTop: 40,
      headerShown: false,
      includeSafeArea: false,
    }),
    spacing.md,
  );
});

test("resolveAvailableViewportHeight prefers measured container height and falls back to inset-adjusted window height", () => {
  assert.equal(
    resolveAvailableViewportHeight({
      measuredHeight: 742,
      windowHeight: 840,
      topOffset: 50,
      bottomOffset: 48,
    }),
    742,
  );

  assert.equal(
    resolveAvailableViewportHeight({
      measuredHeight: 0,
      windowHeight: 840,
      topOffset: 50,
      bottomOffset: 48,
    }),
    742,
  );

  assert.equal(
    resolveAvailableViewportHeight({
      measuredHeight: 0,
      windowHeight: 60,
      topOffset: 50,
      bottomOffset: 48,
    }),
    1,
  );
});
