import { excludedRecommendationIDs } from '../utils/recommendationPreferences';
import { api } from './client';
import type { MusicTrack } from '../types/music';
export type RadioResult = { anchor: MusicTrack; tracks: MusicTrack[] };
export async function getSongRadio(musicID: number, exclude: number[], signal: AbortSignal) {
  const preferences = await excludedRecommendationIDs();
  const ids = [...new Set([...exclude,...preferences])].filter(id => Number.isSafeInteger(id) && id > 0).slice(-200);
  const result = await api.get<RadioResult>(`/api/v1/music/${musicID}/radio?exclude=${ids.join(',')}`, null, { signal });
  return {...result,tracks:result.tracks.filter(track=>!preferences.includes(track.id))};
}
