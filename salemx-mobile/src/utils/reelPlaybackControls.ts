export const REEL_SEEK_SECONDS = 5;
export const REEL_CONTROLS_AUTO_HIDE_MS = 3000;

export type ReelSeekPlayerLike = {
  currentTime: number;
  duration: number;
  playing?: boolean;
};

export function resolveReelDurationSeconds(params: {
  playerDurationSeconds?: number;
  trackedDurationMS?: number;
  reelDurationMS?: number;
}): number {
  const { playerDurationSeconds, trackedDurationMS, reelDurationMS } = params;

  if (
    typeof playerDurationSeconds === "number" &&
    Number.isFinite(playerDurationSeconds) &&
    playerDurationSeconds > 0
  ) {
    return playerDurationSeconds;
  }

  if (
    typeof trackedDurationMS === "number" &&
    Number.isFinite(trackedDurationMS) &&
    trackedDurationMS > 0
  ) {
    return trackedDurationMS / 1000;
  }

  if (
    typeof reelDurationMS === "number" &&
    Number.isFinite(reelDurationMS) &&
    reelDurationMS > 0
  ) {
    return reelDurationMS / 1000;
  }

  return 0;
}

export function computeReelSeekTargetSeconds(params: {
  currentSeconds: number;
  durationSeconds: number;
  deltaSeconds: number;
}): number {
  const current =
    Number.isFinite(params.currentSeconds) && params.currentSeconds > 0
      ? params.currentSeconds
      : 0;
  const duration =
    Number.isFinite(params.durationSeconds) && params.durationSeconds > 0
      ? params.durationSeconds
      : 0;
  const delta = Number.isFinite(params.deltaSeconds) ? params.deltaSeconds : 0;

  if (duration <= 0) {
    return delta < 0 ? Math.max(0, current + delta) : current;
  }

  return Math.min(duration, Math.max(0, current + delta));
}

export function seekReelPlayer(params: {
  active: boolean;
  screenFocused: boolean;
  player: ReelSeekPlayerLike;
  trackedPositionMS?: number;
  trackedDurationMS?: number;
  reelDurationMS?: number;
  deltaSeconds: number;
  overrideCurrentSeconds?: number;
}): { sought: boolean; targetSeconds: number | null } {
  const {
    active,
    screenFocused,
    player,
    trackedPositionMS = 0,
    trackedDurationMS = 0,
    reelDurationMS = 0,
    deltaSeconds,
    overrideCurrentSeconds,
  } = params;

  if (!active || !screenFocused) {
    return { sought: false, targetSeconds: null };
  }

  let currentSeconds = 0;
  if (
    typeof overrideCurrentSeconds === "number" &&
    Number.isFinite(overrideCurrentSeconds) &&
    overrideCurrentSeconds >= 0
  ) {
    currentSeconds = overrideCurrentSeconds;
  } else {
    const rawCurrent = Number(player.currentTime);
    if (Number.isFinite(rawCurrent) && rawCurrent >= 0) {
      currentSeconds = rawCurrent;
    } else if (Number.isFinite(trackedPositionMS) && trackedPositionMS > 0) {
      currentSeconds = trackedPositionMS / 1000;
    }
  }

  const durationSeconds = resolveReelDurationSeconds({
    playerDurationSeconds: Number(player.duration),
    trackedDurationMS,
    reelDurationMS,
  });

  const targetSeconds = computeReelSeekTargetSeconds({
    currentSeconds,
    durationSeconds,
    deltaSeconds,
  });

  player.currentTime = targetSeconds;

  return { sought: true, targetSeconds };
}
