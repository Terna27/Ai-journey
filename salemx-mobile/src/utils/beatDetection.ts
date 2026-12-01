import type { BeatAnalysisResult, BeatMarker } from "../types/editor";

export type BeatDetectionOptions = {
  minBpm?: number;        // default 60
  maxBpm?: number;        // default 200
  sensitivity?: number;   // 0.5 to 1.5, default 1.0 (threshold multiplier)
  hopSizeMS?: number;     // frame hop in ms, default 10ms
};

const MIN_ENERGY_THRESHOLD = 0.0001;
const SILENCE_RMS_THRESHOLD = 0.005;

/**
 * Computes root-mean-square energy over audio frames.
 */
export function computeRMSFrames(
  samples: Float32Array | Int16Array,
  frameSize: number,
  hopSize: number
): number[] {
  const isInt16 = samples instanceof Int16Array;
  const numFrames = Math.max(0, Math.floor((samples.length - frameSize) / hopSize) + 1);
  const frames: number[] = new Array(numFrames);

  for (let i = 0; i < numFrames; i++) {
    const offset = i * hopSize;
    let sumSquares = 0;
    for (let j = 0; j < frameSize; j++) {
      let val = samples[offset + j];
      if (isInt16) {
        val = val / 32768.0;
      }
      sumSquares += val * val;
    }
    frames[i] = Math.sqrt(sumSquares / frameSize);
  }

  return frames;
}

/**
 * Analyzes audio PCM samples or energy envelopes to identify rhythmic beats,
 * tempo (BPM), and downbeats.
 */
export function detectBeatsFromEnergyEnvelope(
  energies: number[],
  frameDurationMS: number,
  startMS: number = 0,
  durationMS?: number,
  options: BeatDetectionOptions = {}
): BeatAnalysisResult {
  const minBpm = options.minBpm ?? 60;
  const maxBpm = options.maxBpm ?? 200;
  const sensitivity = options.sensitivity ?? 1.0;

  const totalAudioDurationMS = energies.length * frameDurationMS;
  const effectiveDurationMS = durationMS ? Math.min(durationMS, totalAudioDurationMS - startMS) : totalAudioDurationMS;

  if (energies.length === 0 || effectiveDurationMS <= 500) {
    return {
      bpm: 0,
      beats: [],
      confidence: 0,
      durationMS: effectiveDurationMS,
      status: "failed",
      errorMessage: "Audio segment too short for rhythm analysis (minimum 500ms required)",
    };
  }

  // Slice energies for the requested startMS and durationMS
  const startFrame = Math.max(0, Math.floor(startMS / frameDurationMS));
  const endFrame = Math.min(energies.length, startFrame + Math.ceil(effectiveDurationMS / frameDurationMS));
  const slice = energies.slice(startFrame, endFrame);

  if (slice.length < 10) {
    return {
      bpm: 0,
      beats: [],
      confidence: 0,
      durationMS: effectiveDurationMS,
      status: "failed",
      errorMessage: "Insufficient audio samples in selected segment",
    };
  }

  // Check for silence or low energy
  let maxEnergy = 0;
  let sumEnergy = 0;
  for (const e of slice) {
    if (e > maxEnergy) maxEnergy = e;
    sumEnergy += e;
  }
  const meanEnergy = sumEnergy / slice.length;

  if (maxEnergy < SILENCE_RMS_THRESHOLD || meanEnergy < MIN_ENERGY_THRESHOLD) {
    return {
      bpm: 0,
      beats: [],
      confidence: 0,
      durationMS: effectiveDurationMS,
      status: "low_energy",
      errorMessage: "Selected audio segment is silent or has insufficient energy for beat tracking",
    };
  }

  // 1. Spectral flux / Novelty curve (half-wave rectified energy differences)
  const novelty: number[] = new Array(slice.length).fill(0);
  for (let i = 1; i < slice.length; i++) {
    const diff = slice[i] - slice[i - 1];
    novelty[i] = diff > 0 ? diff : 0;
  }

  // 2. Adaptive local thresholding
  // Window size of ~400ms (windowRadius = ~20 frames at 10ms hop)
  const windowRadius = Math.max(5, Math.round(200 / frameDurationMS));
  const threshold: number[] = new Array(slice.length).fill(0);

  for (let i = 0; i < slice.length; i++) {
    const wStart = Math.max(0, i - windowRadius);
    const wEnd = Math.min(slice.length, i + windowRadius + 1);
    let localSum = 0;
    for (let k = wStart; k < wEnd; k++) {
      localSum += novelty[k];
    }
    const localMean = localSum / (wEnd - wStart);
    threshold[i] = localMean * (1.2 / sensitivity) + meanEnergy * 0.05;
  }

  // 3. Peak Picking
  const minIntervalMS = Math.floor(60000 / maxBpm); // minimum time between beats (e.g. 300ms at 200 BPM)
  const minIntervalFrames = Math.max(2, Math.floor(minIntervalMS / frameDurationMS));

  type Peak = { frame: number; energy: number; timestampMS: number };
  const rawPeaks: Peak[] = [];
  let lastPeakFrame = -minIntervalFrames;

  for (let i = 1; i < slice.length - 1; i++) {
    const val = novelty[i];
    if (val > threshold[i] && val > novelty[i - 1] && val >= novelty[i + 1]) {
      if (i - lastPeakFrame >= minIntervalFrames) {
        rawPeaks.push({
          frame: i,
          energy: slice[i],
          timestampMS: Math.round(i * frameDurationMS),
        });
        lastPeakFrame = i;
      } else if (rawPeaks.length > 0 && val > novelty[rawPeaks[rawPeaks.length - 1].frame]) {
        // Higher peak within interval, replace previous
        rawPeaks[rawPeaks.length - 1] = {
          frame: i,
          energy: slice[i],
          timestampMS: Math.round(i * frameDurationMS),
        };
        lastPeakFrame = i;
      }
    }
  }

  if (rawPeaks.length < 2) {
    return {
      bpm: 0,
      beats: [],
      confidence: 0.1,
      durationMS: effectiveDurationMS,
      status: "ambiguous",
      errorMessage: "No distinct rhythmic pulses detected in this segment",
    };
  }

  // 4. Estimate Tempo (BPM) from Inter-Onset Intervals (IOIs)
  const minBeatPeriodMS = 60000 / maxBpm; // ~300ms
  const maxBeatPeriodMS = 60000 / minBpm; // ~1000ms

  // Build interval histogram
  const intervals: number[] = [];
  for (let i = 1; i < rawPeaks.length; i++) {
    const delta = rawPeaks[i].timestampMS - rawPeaks[i - 1].timestampMS;
    if (delta >= minBeatPeriodMS && delta <= maxBeatPeriodMS) {
      intervals.push(delta);
    } else if (delta > maxBeatPeriodMS && delta <= maxBeatPeriodMS * 2) {
      // Possible 2-beat skip (half-time)
      intervals.push(delta / 2);
    }
  }

  let estimatedBPM = 120;
  let confidence = 0.5;

  if (intervals.length > 0) {
    // Cluster intervals into 25ms bins
    const bins: { [bin: number]: number } = {};
    for (const interval of intervals) {
      const bin = Math.round(interval / 25) * 25;
      bins[bin] = (bins[bin] || 0) + 1;
    }

    let topBin = 500;
    let maxCount = 0;
    let totalCount = 0;
    for (const [binStr, count] of Object.entries(bins)) {
      const b = Number(binStr);
      totalCount += count;
      if (count > maxCount) {
        maxCount = count;
        topBin = b;
      }
    }

    if (topBin > 0) {
      estimatedBPM = Math.round(60000 / topBin);
      confidence = Math.min(1.0, Number((maxCount / Math.max(1, totalCount) * 1.2).toFixed(2)));
    }
  } else {
    confidence = 0.2;
  }

  // If confidence is extremely low and intervals are highly dispersed
  if (confidence < 0.25 && rawPeaks.length < 4) {
    return {
      bpm: estimatedBPM,
      beats: [],
      confidence,
      durationMS: effectiveDurationMS,
      status: "ambiguous",
      errorMessage: "Rhythm is ambiguous or non-periodic",
    };
  }

  // 5. Construct Normalized Beat Markers and Downbeats
  const maxPeakEnergy = Math.max(...rawPeaks.map((p) => p.energy), 0.001);
  const beatPeriodMS = Math.round(60000 / Math.max(60, estimatedBPM));

  // Identify downbeats (standard 4/4 time signature: 1st beat of each 4-beat bar)
  const markers: BeatMarker[] = rawPeaks.map((p, idx) => {
    const normalizedEnergy = Math.min(1.0, Number((p.energy / maxPeakEnergy).toFixed(2)));
    const isDownbeat = idx % 4 === 0;
    return {
      timestampMS: p.timestampMS,
      energy: normalizedEnergy,
      isDownbeat,
    };
  });

  return {
    bpm: estimatedBPM,
    beats: markers,
    confidence: Math.max(0.3, Math.min(1.0, confidence)),
    durationMS: effectiveDurationMS,
    status: "success",
  };
}

/**
 * High-level beat detection entry point for raw PCM audio data.
 */
export function detectBeatsFromPCM(
  samples: Float32Array | Int16Array,
  sampleRate: number,
  startMS: number = 0,
  durationMS?: number,
  options: BeatDetectionOptions = {}
): BeatAnalysisResult {
  const hopSize = Math.max(128, Math.round(sampleRate * 0.01)); // 10ms hop
  const frameSize = Math.max(256, Math.round(sampleRate * 0.025)); // 25ms window
  const frameDurationMS = (hopSize / sampleRate) * 1000;

  const energies = computeRMSFrames(samples, frameSize, hopSize);
  return detectBeatsFromEnergyEnvelope(energies, frameDurationMS, startMS, durationMS, options);
}
