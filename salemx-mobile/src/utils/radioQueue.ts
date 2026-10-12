import type { MusicTrack } from '../types/music';

export function radioCandidates(tracks: MusicTrack[], excluded: number[]) {
  const seen = new Set(excluded);
  return tracks.filter(track => {
    if (!Number.isSafeInteger(track.id) || track.id <= 0 || seen.has(track.id) || typeof track.audio_url !== 'string' || !track.audio_url.trim()) return false;
    seen.add(track.id);
    return true;
  }).slice(0, 20);
}

// Windowed history keeps long sessions bounded while avoiding recent repeats.
export function rememberRadioTracks(history: number[], ids: number[]) {
  const result = [...history];
  for (const id of ids) {
    const previous = result.indexOf(id);
    if (previous >= 0) result.splice(previous, 1);
    result.push(id);
  }
  return result.slice(-200);
}
