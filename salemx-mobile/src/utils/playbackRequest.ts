import type { MusicTrack } from "../types/music";
import type { PlaybackRequest, PlaybackSource } from "../types/playback";

type BuildPlaybackRequestOptions = {
  track: MusicTrack;
  queue: MusicTrack[];
  source: PlaybackSource;
};

export function buildPlaybackRequest({
  track,
  queue,
  source,
}: BuildPlaybackRequestOptions): PlaybackRequest {
  queue=Array.isArray(queue)?queue.filter(candidate=>candidate&&typeof candidate.id==='number'):[];
  if(!track)return {track,queue:[],startIndex:0,source};
  const startIndex = queue.findIndex((candidate) => candidate.id === track.id);

  if (startIndex < 0) {
    return {
      track,
      queue: [track],
      startIndex: 0,
      source,
    };
  }

  return {
    track,
    queue,
    startIndex,
    source,
  };
}
