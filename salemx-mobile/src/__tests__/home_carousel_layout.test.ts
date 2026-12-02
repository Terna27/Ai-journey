import test from "node:test";
import assert from "node:assert/strict";

import { spacing } from "../theme/spacing.ts";
import {
  ARTIST_CARD_DEFAULT_WIDTH,
  ARTIST_CARD_HORIZONTAL_PADDING,
  ARTIST_CARD_RING_DEFAULT_SIZE,
  CAROUSEL_CARD_GAP,
  CAROUSEL_LEFT_INSET,
  CAROUSEL_RIGHT_INSET,
  CAROUSEL_VISIBLE_CARDS_AT_REST,
  TRACK_CARD_DEFAULT_WIDTH,
  TRACK_CARD_PADDING,
  computeArtistRingSize,
  computeCarouselCardWidth,
  computeCarouselMetrics,
  computeTrackArtworkSize,
} from "../utils/carouselLayout.ts";

test("carousel layout constants stay aligned with Home theme spacing", () => {
  assert.equal(CAROUSEL_LEFT_INSET, spacing.lg);
  assert.equal(CAROUSEL_RIGHT_INSET, spacing.lg);
  assert.equal(CAROUSEL_CARD_GAP, spacing.md);
  assert.equal(CAROUSEL_VISIBLE_CARDS_AT_REST, 2.3);
});

test("calculates card width from visible width across Android screen widths (360dp and 412dp)", () => {
  // Compact Android phone (e.g. 360dp width): (360 - 16 - 24) / 2.3 = 139.13 -> 139
  const compactWidth = computeCarouselCardWidth({ visibleWidth: 360 });
  assert.equal(compactWidth, 139);

  // Standard/large Android phone (e.g. 412dp width): (412 - 16 - 24) / 2.3 = 161.73 -> 161
  const largeWidth = computeCarouselCardWidth({ visibleWidth: 412 });
  assert.equal(largeWidth, 161);

  // Mid-size Android phone (e.g. 393dp Pixel): (393 - 16 - 24) / 2.3 = 153.47 -> 153
  const midWidth = computeCarouselCardWidth({ visibleWidth: 393 });
  assert.equal(midWidth, 153);
});

test("shows two full cards and ~30% of the third card at rest when row has 3+ items on 360dp and 412dp Android widths", () => {
  for (const visibleWidth of [360, 412]) {
    const metrics = computeCarouselMetrics({
      visibleWidth,
      itemCount: 8,
    });

    // First two cards + gaps must fit completely inside visibleWidth
    assert.ok(metrics.thirdCardStartOffset < visibleWidth);

    // At rest, visible part of 3rd card should be ~30% (between 28% and 33%)
    assert.ok(
      metrics.thirdCardVisibleRatioAtRest >= 0.28 &&
        metrics.thirdCardVisibleRatioAtRest <= 0.33,
      `Expected ~30% third card visibility on ${visibleWidth}dp, got ${(
        metrics.thirdCardVisibleRatioAtRest * 100
      ).toFixed(2)}%`,
    );

    // Last card scrolls completely into view with right inset breathing room
    assert.equal(metrics.lastCardFullyVisibleAtMaxScroll, true);
    assert.ok(metrics.maxScrollOffset > 0);
    assert.equal(
      metrics.lastCardEndOffset - metrics.maxScrollOffset,
      visibleWidth - CAROUSEL_RIGHT_INSET,
    );
  }
});

test("keeps the same card size for 1 or 2 items and displays all available cards without clipping", () => {
  for (const visibleWidth of [360, 412]) {
    const threeItemMetrics = computeCarouselMetrics({
      visibleWidth,
      itemCount: 3,
    });

    for (const itemCount of [1, 2]) {
      const shortMetrics = computeCarouselMetrics({
        visibleWidth,
        itemCount,
      });

      assert.equal(shortMetrics.cardWidth, threeItemMetrics.cardWidth);
      assert.equal(shortMetrics.maxScrollOffset, 0);
      assert.equal(shortMetrics.thirdCardVisibleWidthAtRest, 0);
      assert.equal(shortMetrics.lastCardFullyVisibleAtMaxScroll, true);
      assert.ok(shortMetrics.contentWidth <= visibleWidth);
    }
  }
});

test("preserves artwork proportions across default and adaptive carousel card widths", () => {
  assert.equal(
    computeTrackArtworkSize(TRACK_CARD_DEFAULT_WIDTH, TRACK_CARD_PADDING),
    136,
  );
  assert.equal(computeTrackArtworkSize(139, TRACK_CARD_PADDING), 119);
  assert.equal(computeTrackArtworkSize(161, TRACK_CARD_PADDING), 141);

  assert.equal(
    computeArtistRingSize(ARTIST_CARD_DEFAULT_WIDTH),
    ARTIST_CARD_RING_DEFAULT_SIZE,
  );

  for (const cardWidth of [139, 161]) {
    const ringSize = computeArtistRingSize(cardWidth);
    assert.ok(ringSize > ARTIST_CARD_RING_DEFAULT_SIZE);
    assert.ok(ringSize <= cardWidth - ARTIST_CARD_HORIZONTAL_PADDING * 2);
  }
});

test("handles invalid or zero widths gracefully", () => {
  assert.equal(computeCarouselCardWidth({ visibleWidth: 0 }), 0);
  assert.equal(computeCarouselCardWidth({ visibleWidth: -100 }), 0);
  assert.equal(computeCarouselCardWidth({ visibleWidth: Number.NaN }), 0);
  assert.equal(computeTrackArtworkSize(0), 0);
  assert.equal(computeArtistRingSize(0), 0);

  const emptyMetrics = computeCarouselMetrics({
    visibleWidth: 360,
    itemCount: 0,
  });
  assert.equal(emptyMetrics.maxScrollOffset, 0);
  assert.equal(emptyMetrics.lastCardFullyVisibleAtMaxScroll, true);
});
