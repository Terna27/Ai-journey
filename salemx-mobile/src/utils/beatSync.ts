import type {
  BeatMarker,
  BeatSyncIntensity,
  EditorAudioTrack,
  EditorClip,
} from "../types/editor";

export const MIN_CLIP_DURATION_MS = 500;

/**
 * Filters detected beats according to the selected synchronization intensity.
 *
 * Intensity profiles:
 * - "subtle": Major musical downbeats (e.g. 1st beat of bar), spaced at least 2000ms apart.
 * - "balanced": Standard half-bar rhythmic cuts, spaced at least 1000ms apart.
 * - "dynamic": High-energy cuts on strong rhythmic pulses, spaced at least 500ms apart.
 */
export function filterBeatsByIntensity(
  beats: BeatMarker[],
  intensity: BeatSyncIntensity,
  minDurationMS: number = MIN_CLIP_DURATION_MS
): BeatMarker[] {
  if (beats.length === 0) return [];

  let minSpacingMS = minDurationMS;
  if (intensity === "subtle") {
    minSpacingMS = Math.max(minDurationMS, 2000);
  } else if (intensity === "balanced") {
    minSpacingMS = Math.max(minDurationMS, 1000);
  } else if (intensity === "dynamic") {
    minSpacingMS = Math.max(minDurationMS, 500);
  }

  const result: BeatMarker[] = [];
  let lastTimestamp = -minSpacingMS;

  for (const b of beats) {
    if (intensity === "subtle" && !b.isDownbeat && b.energy < 0.8) {
      continue;
    }
    if (b.timestampMS - lastTimestamp >= minSpacingMS) {
      result.push(b);
      lastTimestamp = b.timestampMS;
    }
  }

  return result;
}

/**
 * Synchronizes video clips with beat positions.
 *
 * Rules:
 * 1. Never creates clips shorter than MIN_CLIP_DURATION_MS (500ms).
 * 2. If single clip: Slices the single clip into sequential continuous segments matching beat intervals.
 *    Does NOT duplicate or drop frames.
 * 3. If multiple clips: Adjusts clip trim boundaries so cuts coincide with beat timestamps.
 * 4. Preserves clip order and original video sources.
 * 5. Returns a new immutable list of synchronized clips.
 */
export function synchronizeClipsToBeats(
  clips: EditorClip[],
  beats: BeatMarker[],
  audioTrack: EditorAudioTrack | null,
  intensity: BeatSyncIntensity,
  minDurationMS: number = MIN_CLIP_DURATION_MS
): EditorClip[] {
  if (clips.length === 0) return [];
  if (beats.length === 0 || !audioTrack) {
    return clips.map((c) => ({ ...c }));
  }

  const effectiveMinMS = Math.max(minDurationMS, MIN_CLIP_DURATION_MS);
  const selectedBeats = filterBeatsByIntensity(beats, intensity, effectiveMinMS);

  if (selectedBeats.length === 0) {
    return clips.map((c) => ({ ...c }));
  }

  // Map beat markers to global project timeline timestamps
  // beat.timestampMS is relative to audioTrack segment start
  const projectBeatTimestamps = selectedBeats
    .map((b) => audioTrack.startMS + b.timestampMS)
    .filter((ts) => ts >= audioTrack.startMS && ts <= audioTrack.endMS)
    .sort((a, b) => a - b);

  if (projectBeatTimestamps.length === 0) {
    return clips.map((c) => ({ ...c }));
  }

  // Total project duration
  const totalDurationMS = clips.reduce((acc, c) => {
    return acc + Math.max(0, (c.trimEndMS - c.trimStartMS) / (c.speed || 1));
  }, 0);

  // Case 1: Single Video Clip
  if (clips.length === 1) {
    const single = clips[0];
    const speed = single.speed || 1;
    const clipPlayableDurationMS = (single.trimEndMS - single.trimStartMS) / speed;

    // Filter cut points that fall inside this single clip with min duration from boundaries
    const validCuts: number[] = [];
    let lastCut = 0;

    for (const beatMS of projectBeatTimestamps) {
      if (
        beatMS - lastCut >= effectiveMinMS &&
        clipPlayableDurationMS - beatMS >= effectiveMinMS
      ) {
        validCuts.push(beatMS);
        lastCut = beatMS;
      }
    }

    if (validCuts.length === 0) {
      return [{ ...single }];
    }

    // Split single clip into continuous sequential segments
    const newClips: EditorClip[] = [];
    let prevLocalTrim = single.trimStartMS;

    for (let i = 0; i < validCuts.length; i++) {
      const cutProjectMS = validCuts[i];
      const localCutTrim = single.trimStartMS + cutProjectMS * speed;

      newClips.push({
        ...single,
        id: `${single.id}-sync-${i}-${Date.now()}`,
        trimStartMS: Math.round(prevLocalTrim),
        trimEndMS: Math.round(localCutTrim),
      });

      prevLocalTrim = localCutTrim;
    }

    // Final segment
    const finalSegmentDurationMS = (single.trimEndMS - prevLocalTrim) / speed;
    if (finalSegmentDurationMS >= effectiveMinMS) {
      newClips.push({
        ...single,
        id: `${single.id}-sync-${validCuts.length}-${Date.now()}`,
        trimStartMS: Math.round(prevLocalTrim),
        trimEndMS: single.trimEndMS,
      });
    } else if (newClips.length > 0) {
      // Merge partial tail into the previous clip to preserve 100% of footage
      // without dropping frames, black frames, or sub-500ms clips
      newClips[newClips.length - 1].trimEndMS = single.trimEndMS;
    }

    return newClips;
  }

  // Case 2: Multiple Video Clips
  // Distribute clips across rhythmic beat intervals
  // Find suitable cut targets for each boundary between clips
  const numTransitions = clips.length - 1;
  const targetCuts: number[] = [];

  // Determine ideal spacing between cuts
  const avgDurationMS = totalDurationMS / clips.length;

  let currentProjectMS = 0;
  for (let i = 0; i < numTransitions; i++) {
    const idealCutMS = currentProjectMS + avgDurationMS;

    // Find closest beat to idealCutMS that preserves minDurationMS from previous cut
    const minAllowed = currentProjectMS + effectiveMinMS;
    const maxAllowed = totalDurationMS - (numTransitions - i) * effectiveMinMS;

    let bestBeat: number | null = null;
    let minDistance = Infinity;

    for (const bMS of projectBeatTimestamps) {
      if (bMS >= minAllowed && bMS <= maxAllowed) {
        const dist = Math.abs(bMS - idealCutMS);
        if (dist < minDistance) {
          minDistance = dist;
          bestBeat = bMS;
        }
      }
    }

    const cutPoint = bestBeat !== null ? bestBeat : Math.max(minAllowed, Math.min(maxAllowed, idealCutMS));
    targetCuts.push(cutPoint);
    currentProjectMS = cutPoint;
  }

  // Adjust each clip's trimEndMS to match the target duration
  const syncedClips: EditorClip[] = [];
  let prevTargetMS = 0;

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const speed = clip.speed || 1;
    const nextTargetMS = i < targetCuts.length ? targetCuts[i] : totalDurationMS;
    const desiredDurationMS = Math.max(effectiveMinMS, nextTargetMS - prevTargetMS);
    const requiredSourceMS = desiredDurationMS * speed;

    const safeTrimStartMS = Math.max(0, Math.min(clip.trimStartMS, clip.durationMS));
    const targetEndMS = safeTrimStartMS + requiredSourceMS;
    const minEndMS = Math.min(clip.durationMS, safeTrimStartMS + effectiveMinMS * speed);
    const safeTrimEndMS = Math.max(minEndMS, Math.min(clip.durationMS, Math.round(targetEndMS)));

    syncedClips.push({
      ...clip,
      id: clip.id,
      trimStartMS: safeTrimStartMS,
      trimEndMS: safeTrimEndMS,
    });

    prevTargetMS = nextTargetMS;
  }

  return syncedClips;
}
