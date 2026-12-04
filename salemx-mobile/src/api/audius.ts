import { env } from "../config/env";
import type { MusicTrack } from "../types/music";
import { api } from "./client";

const discoveryPath = "/api/v1/discovery/audius";

type AudiusDiscoveryTrack = {
  id: string;
  title: string;
  artist: string;
  artwork_url: string;
  track_url: string;
  copyright_notice: string;
};

export async function getAudiusDiscovery(signal: AbortSignal): Promise<MusicTrack[]> {
  const { tracks } = await api.get<{ tracks: AudiusDiscoveryTrack[] }>(
    discoveryPath,
    undefined,
    { signal },
  );

  return tracks.map((track, index) => ({
    // The existing queue uses numeric IDs. Reserve negative IDs for this
    // session-only queue and keep the actual provider ID on the attribution.
    id: -(index + 1),
    audius: {
      trackID: track.id,
      trackURL: track.track_url,
      copyrightNotice: track.copyright_notice,
    },
    artist_id: null,
    release_id: null,
    track_number: null,
    artist_name: track.artist,
    song_title: track.title,
    genre: "",
    image_url: track.artwork_url,
    image_public_id: "",
    audio_url: `${env.apiUrl}${discoveryPath}/${encodeURIComponent(track.id)}/stream`,
    audio_public_id: "",
    audio_key: "",
    likes: 0,
    loves: 0,
    rating: 0,
    date_posted: "",
  }));
}
