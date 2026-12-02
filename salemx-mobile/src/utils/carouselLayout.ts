/**
 * Shared layout math for horizontal music discovery carousels.
 *
 * `CAROUSEL_LEFT_INSET` and `CAROUSEL_RIGHT_INSET` match `spacing.lg` (16),
 * and `CAROUSEL_CARD_GAP` matches `spacing.md` (12) from `src/theme/spacing.ts`.
 * Kept as plain numeric constants so Node test runs can import this module
 * directly without Metro resolution.
 */
export const CAROUSEL_LEFT_INSET = 16;
export const CAROUSEL_RIGHT_INSET = 16;
export const CAROUSEL_CARD_GAP = 12;
export const CAROUSEL_VISIBLE_CARDS_AT_REST = 2.3;

export const TRACK_CARD_DEFAULT_WIDTH = 156;
export const TRACK_CARD_PADDING = 10;

export const ARTIST_CARD_DEFAULT_WIDTH = 122;
export const ARTIST_CARD_HORIZONTAL_PADDING = 8;
export const ARTIST_CARD_RING_DEFAULT_SIZE = 90;

export const RELEASE_CARD_DEFAULT_WIDTH = 150;

/**
 * Computes the width of a single carousel card from the carousel's actual
 * visible width so that at rest two full cards and ~30% of a third fit
 * after subtracting the left inset and the two gaps between them.
 */
export function computeCarouselCardWidth(params: {
  visibleWidth: number;
  leftInset?: number;
  gap?: number;
  visibleCardsAtRest?: number;
}): number {
  const {
    visibleWidth,
    leftInset = CAROUSEL_LEFT_INSET,
    gap = CAROUSEL_CARD_GAP,
    visibleCardsAtRest = CAROUSEL_VISIBLE_CARDS_AT_REST,
  } = params;

  if (
    !Number.isFinite(visibleWidth) ||
    !Number.isFinite(leftInset) ||
    !Number.isFinite(gap) ||
    !Number.isFinite(visibleCardsAtRest) ||
    visibleWidth <= 0 ||
    visibleCardsAtRest <= 0
  ) {
    return 0;
  }

  const remainingWidth = Math.max(0, visibleWidth - leftInset - gap * 2);
  return Math.floor(remainingWidth / visibleCardsAtRest);
}

/**
 * Computes square artwork size inside a `TrackCard` while preserving 1:1
 * proportions and the card's internal padding.
 */
export function computeTrackArtworkSize(
  cardWidth: number = TRACK_CARD_DEFAULT_WIDTH,
  cardPadding: number = TRACK_CARD_PADDING,
): number {
  if (!Number.isFinite(cardWidth) || cardWidth <= 0) {
    return 0;
  }

  return Math.max(0, cardWidth - cardPadding * 2);
}

/**
 * Computes the circular avatar ring diameter inside an `ArtistCard`, keeping
 * the default 90px size at default 122px width and scaling proportionally.
 */
export function computeArtistRingSize(
  cardWidth: number = ARTIST_CARD_DEFAULT_WIDTH,
): number {
  if (!Number.isFinite(cardWidth) || cardWidth <= 0) {
    return 0;
  }

  if (cardWidth === ARTIST_CARD_DEFAULT_WIDTH) {
    return ARTIST_CARD_RING_DEFAULT_SIZE;
  }

  const maxInnerWidth = Math.max(
    0,
    cardWidth - ARTIST_CARD_HORIZONTAL_PADDING * 2,
  );
  const proportional = Math.round(
    cardWidth * (ARTIST_CARD_RING_DEFAULT_SIZE / ARTIST_CARD_DEFAULT_WIDTH),
  );
  return Math.min(maxInnerWidth, proportional);
}

export type CarouselMetrics = {
  cardWidth: number;
  gap: number;
  leftInset: number;
  rightInset: number;
  contentWidth: number;
  maxScrollOffset: number;
  thirdCardStartOffset: number;
  thirdCardVisibleWidthAtRest: number;
  thirdCardVisibleRatioAtRest: number;
  lastCardEndOffset: number;
  lastCardFullyVisibleAtMaxScroll: boolean;
};

/**
 * Computes full carousel geometry metrics for a given visible width and item
 * count, useful for layout verification across screen widths.
 */
export function computeCarouselMetrics(params: {
  visibleWidth: number;
  itemCount: number;
  leftInset?: number;
  rightInset?: number;
  gap?: number;
  visibleCardsAtRest?: number;
}): CarouselMetrics {
  const {
    visibleWidth,
    itemCount,
    leftInset = CAROUSEL_LEFT_INSET,
    rightInset = CAROUSEL_RIGHT_INSET,
    gap = CAROUSEL_CARD_GAP,
    visibleCardsAtRest = CAROUSEL_VISIBLE_CARDS_AT_REST,
  } = params;

  const safeCount = Math.max(0, Math.floor(itemCount));
  const cardWidth = computeCarouselCardWidth({
    visibleWidth,
    leftInset,
    gap,
    visibleCardsAtRest,
  });

  const cardsTotalWidth =
    safeCount > 0 ? safeCount * cardWidth + (safeCount - 1) * gap : 0;
  const contentWidth = leftInset + cardsTotalWidth + rightInset;
  const maxScrollOffset = Math.max(0, contentWidth - visibleWidth);

  const thirdCardStartOffset = leftInset + cardWidth * 2 + gap * 2;
  const thirdCardVisibleWidthAtRest =
    safeCount >= 3
      ? Math.max(0, Math.min(cardWidth, visibleWidth - thirdCardStartOffset))
      : 0;
  const thirdCardVisibleRatioAtRest =
    safeCount >= 3 && cardWidth > 0
      ? thirdCardVisibleWidthAtRest / cardWidth
      : 0;

  const lastCardEndOffset =
    safeCount > 0 ? leftInset + cardsTotalWidth : leftInset;
  const lastCardFullyVisibleAtMaxScroll =
    safeCount > 0
      ? lastCardEndOffset - maxScrollOffset <= visibleWidth - rightInset + 0.001
      : true;

  return {
    cardWidth,
    gap,
    leftInset,
    rightInset,
    contentWidth,
    maxScrollOffset,
    thirdCardStartOffset,
    thirdCardVisibleWidthAtRest,
    thirdCardVisibleRatioAtRest,
    lastCardEndOffset,
    lastCardFullyVisibleAtMaxScroll,
  };
}
