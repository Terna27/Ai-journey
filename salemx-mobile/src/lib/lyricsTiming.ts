import type { LyricLine } from '../api/lyrics';

export function activeLyricIndex(lines: LyricLine[], timeMS: number): number {
  if (!Number.isFinite(timeMS) || timeMS < 0) return -1;
  let low = 0, high = lines.length - 1, found = -1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    if (lines[middle].time_ms <= timeMS) { found = middle; low = middle + 1; }
    else high = middle - 1;
  }
  if (found >= 0 && (lines[found].end_ms ?? 0) > 0 && timeMS >= lines[found].end_ms!) return -1;
  return found;
}

export function wordTimingState(startMS: number, endMS: number, timeMS: number): 'upcoming' | 'active' | 'past' {
  if (timeMS < startMS) return 'upcoming';
  if (timeMS < endMS) return 'active';
  return 'past';
}
