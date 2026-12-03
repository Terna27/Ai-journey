export const MIC_NOISE_FLOOR = 0.018;
export const MIC_PEAK_LEVEL = 0.65;
export const MIC_ATTACK_ALPHA = 0.42;
export const MIC_RELEASE_ALPHA = 0.16;

export type HostLiveMicConnectionStatus =
  | "disconnected"
  | "connecting"
  | "connected";

export type HostLiveMicState = {
  sessionId: string | null;
  status: HostLiveMicConnectionStatus;
  muted: boolean;
  level: number;
};

export type AudioEnergySample = {
  totalAudioEnergy: number;
  totalSamplesDuration: number;
};

export type MicStatsReadResult = {
  level: number | null;
  energySample: AudioEnergySample | null;
};

/**
 * Maps a raw linear WebRTC / LiveKit microphone level in [0, 1] into a calm,
 * perceptually balanced speech level in [0, 1]. Quiet room noise below
 * MIC_NOISE_FLOOR settles to 0 while soft and loud speech remain distinct.
 */
export function normalizeMicrophoneAudioLevel(rawLevel: number): number {
  if (!Number.isFinite(rawLevel) || rawLevel <= MIC_NOISE_FLOOR) {
    return 0;
  }

  const clamped = Math.min(1, Math.max(0, rawLevel));
  const normalized = Math.min(
    1,
    (clamped - MIC_NOISE_FLOOR) / (MIC_PEAK_LEVEL - MIC_NOISE_FLOOR),
  );

  return Math.min(1, Math.max(0, Math.pow(normalized, 0.55)));
}

/**
 * Applies asymmetric attack/release exponential smoothing so speech onset
 * responds quickly without flickering between syllables or in silence.
 */
export function smoothMicrophoneLevel(
  previousLevel: number,
  nextTarget: number,
): number {
  const prev = Number.isFinite(previousLevel)
    ? Math.min(1, Math.max(0, previousLevel))
    : 0;
  const target = Number.isFinite(nextTarget)
    ? Math.min(1, Math.max(0, nextTarget))
    : 0;

  const alpha = target >= prev ? MIC_ATTACK_ALPHA : MIC_RELEASE_ALPHA;
  const smoothed = prev + alpha * (target - prev);

  if (target === 0 && smoothed < 0.01) {
    return 0;
  }

  return Math.min(1, Math.max(0, smoothed));
}

/**
 * Extracts local audio capture level from a WebRTC RTCStatsReport (from the
 * already-published local microphone RTCRtpSender) without opening a second
 * microphone track.
 */
export function extractLocalMicrophoneLevelFromStats(
  statsReport: unknown,
  previousSample?: AudioEnergySample | null,
): MicStatsReadResult {
  if (!statsReport || typeof statsReport !== "object") {
    return { level: null, energySample: previousSample ?? null };
  }

  const entries: Record<string, unknown>[] = [];
  if (typeof (statsReport as { forEach?: unknown }).forEach === "function") {
    (statsReport as { forEach: (cb: (value: unknown) => void) => void }).forEach(
      (value) => {
        if (value && typeof value === "object") {
          entries.push(value as Record<string, unknown>);
        }
      },
    );
  } else if (Array.isArray(statsReport)) {
    for (const item of statsReport) {
      if (item && typeof item === "object") {
        entries.push(item as Record<string, unknown>);
      }
    }
  }

  let fallbackLevel: number | null = null;
  let nextEnergySample: AudioEnergySample | null = previousSample ?? null;

  for (const stat of entries) {
    if (stat.type !== "media-source") {
      continue;
    }

    const kind = stat.kind;
    if (kind !== undefined && kind !== "audio") {
      continue;
    }

    const audioLevel = stat.audioLevel;
    const totalEnergy = stat.totalAudioEnergy;
    const totalDuration = stat.totalSamplesDuration;

    if (
      typeof totalEnergy === "number" &&
      Number.isFinite(totalEnergy) &&
      typeof totalDuration === "number" &&
      Number.isFinite(totalDuration)
    ) {
      nextEnergySample = {
        totalAudioEnergy: totalEnergy,
        totalSamplesDuration: totalDuration,
      };

      if (
        previousSample &&
        totalDuration > previousSample.totalSamplesDuration &&
        totalEnergy >= previousSample.totalAudioEnergy
      ) {
        const dEnergy = totalEnergy - previousSample.totalAudioEnergy;
        const dDuration = totalDuration - previousSample.totalSamplesDuration;
        fallbackLevel = Math.min(1, Math.sqrt(Math.max(0, dEnergy / dDuration)));
      }
    }

    if (typeof audioLevel === "number" && Number.isFinite(audioLevel)) {
      return {
        level: Math.min(1, Math.max(0, audioLevel)),
        energySample: nextEnergySample,
      };
    }
  }

  return {
    level: fallbackLevel,
    energySample: nextEnergySample,
  };
}

const initialMicState: HostLiveMicState = {
  sessionId: null,
  status: "disconnected",
  muted: false,
  level: 0,
};

let currentHostMicState: HostLiveMicState = initialMicState;
const listeners = new Set<(state: HostLiveMicState) => void>();

function emitHostMicState() {
  for (const listener of listeners) {
    listener(currentHostMicState);
  }
}

/** Returns the current host microphone state snapshot. */
export function getHostLiveMicState(): HostLiveMicState {
  return currentHostMicState;
}

/** Resolves the effective mic state for a specific session ID. */
export function selectHostLiveMicStateForSession(
  snapshot: HostLiveMicState,
  sessionId?: string | null,
): HostLiveMicState {
  if (sessionId && snapshot.sessionId !== sessionId) {
    return {
      sessionId,
      status: "disconnected",
      muted: false,
      level: 0,
    };
  }

  return snapshot;
}

/** Updates shared host microphone state for LiveRoom and Go Live cards. */
export function updateHostLiveMicState(next: HostLiveMicState): void {
  const normalizedLevel =
    next.status === "connected" && !next.muted
      ? Math.min(1, Math.max(0, next.level))
      : 0;

  if (
    currentHostMicState.sessionId === next.sessionId &&
    currentHostMicState.status === next.status &&
    currentHostMicState.muted === next.muted &&
    Math.abs(currentHostMicState.level - normalizedLevel) < 0.002
  ) {
    return;
  }

  currentHostMicState = {
    sessionId: next.sessionId,
    status: next.status,
    muted: next.muted,
    level: normalizedLevel,
  };
  emitHostMicState();
}

/** Resets shared host microphone state when disconnecting or leaving a room. */
export function resetHostLiveMicState(sessionId?: string | null): void {
  if (
    sessionId &&
    currentHostMicState.sessionId &&
    currentHostMicState.sessionId !== sessionId
  ) {
    return;
  }

  currentHostMicState = initialMicState;
  emitHostMicState();
}

/** Subscribes to shared host microphone state updates. */
export function subscribeHostLiveMicState(
  listener: (state: HostLiveMicState) => void,
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
