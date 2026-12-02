/**
 * Consistent top padding between the safe-area or header boundary and the first visible content.
 * Matches `spacing.md` (12) from `src/theme/spacing.ts`.
 */
export const SCREEN_TOP_PADDING = 12;

export function resolveScreenTopPadding(params: {
  insetTop: number;
  headerShown: boolean;
  includeSafeArea?: boolean;
}): number {
  const { insetTop, headerShown, includeSafeArea = true } = params;
  const appliedInset =
    includeSafeArea && !headerShown ? Math.max(0, insetTop) : 0;

  return appliedInset + SCREEN_TOP_PADDING;
}

export function resolveAvailableViewportHeight(params: {
  measuredHeight: number;
  windowHeight: number;
  topOffset: number;
  bottomOffset?: number;
}): number {
  const { measuredHeight, windowHeight, topOffset, bottomOffset = 0 } = params;
  if (measuredHeight > 0) {
    return measuredHeight;
  }

  return Math.max(
    1,
    windowHeight - Math.max(0, topOffset) - Math.max(0, bottomOffset),
  );
}
