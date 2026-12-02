export const HOME_PULL_MAX_OFFSET = 56;
export const HOME_PULL_THRESHOLD = 34;
export const HOME_PULL_CAPTURE_SLOP = 8;
export const HOME_PULL_MAX_SCROLL_TOP = 2;
export const HOME_REFRESH_SUCCESS_FADE_FROM = 0.84;

/**
 * Converts raw downward drag distance into a gently resisted visual offset
 * capped at `maxOffset` so the Home surface only shifts slightly.
 */
export function computeDampedPullOffset(
  rawDy: number,
  maxOffset: number = HOME_PULL_MAX_OFFSET,
): number {
  if (!Number.isFinite(rawDy) || rawDy <= 0 || maxOffset <= 0) {
    return 0;
  }

  const damped = maxOffset * (1 - Math.exp(-rawDy / (maxOffset * 1.7)));
  return Math.min(maxOffset, Math.max(0, Math.round(damped * 10) / 10));
}

export function computePullProgress(
  pullOffset: number,
  threshold: number = HOME_PULL_THRESHOLD,
): number {
  if (!Number.isFinite(pullOffset) || pullOffset <= 0 || threshold <= 0) {
    return 0;
  }

  return Math.min(1, Math.max(0, pullOffset / threshold));
}

export function shouldCapturePullGesture(params: {
  scrollOffsetY: number;
  dx: number;
  dy: number;
  isRefreshing: boolean;
}): boolean {
  const { scrollOffsetY, dx, dy, isRefreshing } = params;
  if (isRefreshing || scrollOffsetY > HOME_PULL_MAX_SCROLL_TOP) {
    return false;
  }

  return (
    dy > HOME_PULL_CAPTURE_SLOP &&
    dy > Math.abs(dx) * 1.35
  );
}

export function shouldTriggerPullRefresh(params: {
  pullOffset: number;
  isRefreshing: boolean;
  threshold?: number;
}): boolean {
  const {
    pullOffset,
    isRefreshing,
    threshold = HOME_PULL_THRESHOLD,
  } = params;

  return !isRefreshing && pullOffset >= threshold;
}
