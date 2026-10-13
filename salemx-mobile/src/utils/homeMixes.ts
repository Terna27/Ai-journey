import { excludedRecommendationIDs } from './recommendationPreferences';
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getDiscovery } from "../api/discovery";
import { getMusic } from "../api/music";
import { getMoods, getMoodTracks } from "../api/moods";
import { getListeningHistory } from "../api/playback";
import type { MusicTrack } from "../types/music";
import type { ListeningHistoryItem, PlaybackSource } from "../types/playback";

export const mixes = {
  afromix: { title: "Afromix", description: "Afrobeat sounds for you" },
  partyjam: { title: "PartyJam", description: "Turn up the party" },
};
export type MixID = keyof typeof mixes;
export type LastMix = { source: PlaybackSource; track: MusicTrack };
export const personalKey = (userID: number, name: string) => `salemx:home:v1:${userID}:${name}`;
export const mixKey = (id: MixID) => `salemx:mix:v1:${id}`;

export async function readCache<T>(key: string): Promise<T | null> {
  try { const raw = await AsyncStorage.getItem(key); const value=raw?JSON.parse(raw):null; if(key.startsWith('salemx:mix:v1:')&&Array.isArray(value)){const excluded=await excludedRecommendationIDs();return value.filter(track=>!excluded.includes(track.id)) as T}return value as T|null; }
  catch { return null; }
}
export async function writeCache(key: string, value: unknown) {
  try { await AsyncStorage.setItem(key, JSON.stringify(value)); } catch { /* Cache is optional. */ }
}

export async function loadMix(id: MixID): Promise<MusicTrack[]> {
  let groups: MusicTrack[][];
  if (id === "afromix") {
    const discovery = await getDiscovery();
    const genres = discovery.genres.filter(genre => /afro[ -]?beats?/i.test(genre.name));
    groups = await Promise.all(genres.map(genre => getMusic({ genre: genre.name, limit: 50, page: 1 })));
  } else {
    const { moods } = await getMoods();
    const partyMoods = moods.filter(mood => mood.is_active && /party/i.test(`${mood.slug} ${mood.name}`));
    groups = await Promise.all(partyMoods.map(async mood => (await getMoodTracks(mood.slug)).tracks));
  }
  const excluded = await excludedRecommendationIDs();
  const tracks = [...new Map(groups.flat().filter(track => track.audio_url?.trim()).map(track => [track.id, track])).values()].slice(0, 100);
  await writeCache(mixKey(id), tracks);
  return tracks.filter(track=>!excluded.includes(track.id));
}

// Read every history page: the most recent page alone cannot identify the favourite.
export async function loadMostPlayed(active: () => boolean): Promise<ListeningHistoryItem | null> {
  let best: ListeningHistoryItem | null = null;
  const seen = new Set<number>();
  for (let offset = 0; active();) {
    const page = await getListeningHistory({ limit: 50, offset });
    if (!active()) return null;
    if (!page.length) return best;
    let added = 0;
    for (const item of page) {
      if (!seen.has(item.music.id)) { seen.add(item.music.id); added++; }
      if (item.qualified_play_count > 0 && (!best || item.qualified_play_count > best.qualified_play_count ||
        (item.qualified_play_count === best.qualified_play_count && item.last_played_at > best.last_played_at))) best = item;
    }
    if (!added) throw new Error("History pagination did not advance");
    offset += page.length;
  }
  return null;
}
