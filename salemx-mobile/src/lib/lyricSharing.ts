import type { LyricLine } from '../api/lyrics';
export const MAX_SHARED_LINES = 4;
export const MAX_SHARED_CHARACTERS = 280;

export function lyricSelection(lines: LyricLine[], indexes: number[]) {
  const sorted = [...new Set(indexes)].sort((a, b) => a - b);
  if (!sorted.length || sorted.length > MAX_SHARED_LINES) throw new Error('Select 1 to 4 lyric lines.');
  if (sorted.some(index => !Number.isInteger(index) || index < 0 || index >= lines.length)) throw new Error('Invalid lyric selection.');
  if (sorted.some((index, i) => i > 0 && index !== sorted[i - 1] + 1)) throw new Error('Choose consecutive lines so your card links to one moment.');
  const selected = sorted.map(index => lines[index]);
  const text = selected.map(line => line.text.trim()).join('\n');
  if (!text.trim() || Array.from(text).length > MAX_SHARED_CHARACTERS) throw new Error('Choose a shorter excerpt (maximum 280 characters).');
  return { lines: selected, text, startMS: selected[0].time_ms };
}

export function buildLyricLink(musicID: number, startMS: number) {
  if (!Number.isSafeInteger(musicID) || musicID <= 0 || !Number.isSafeInteger(startMS) || startMS < 0) throw new Error('Invalid song moment.');
  return `https://salemx.com.ng/share.html?musicID=${musicID}&t=${startMS / 1000}`;
}

export function parseSharedMoment(musicID: unknown, seconds: unknown) {
  const id = Number(musicID);
  const time = seconds === undefined ? 0 : Number(seconds);
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isFinite(time) || time < 0 || time > 86400) throw new Error('This song link is invalid.');
  return { musicID: id, seconds: time };
}

export function formatLyricMoment(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
