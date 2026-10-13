import { api } from './client';
import type { MusicTrack } from '../types/music';
export type RadioResult = { anchor: MusicTrack; tracks: MusicTrack[] };
export function getSongRadio(musicID: number, exclude: number[], signal: AbortSignal) {
  const ids = [...new Set(exclude)].filter(id => Number.isSafeInteger(id) && id > 0).slice(-200);
  return api.get<RadioResult>(`/api/v1/music/${musicID}/radio?exclude=${ids.join(',')}`, null, { signal });
}
