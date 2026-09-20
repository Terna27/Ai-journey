import { authApi } from "./client";

import type {
  Playlist,
  PlaylistDetails,
  PlaylistInput,
} from "../types/playlist";

export function getMyPlaylists() {
  return authApi.get<Playlist[]>("/api/v1/me/playlists");
}

export function getPlaylist(playlistID: number) {
  return authApi.get<PlaylistDetails>(`/api/v1/playlists/${playlistID}`);
}

export function createPlaylist(input: PlaylistInput) {
  return authApi.post<Playlist>("/api/v1/playlists", input);
}

export function updatePlaylist(playlistID: number, input: PlaylistInput) {
  return authApi.put<Playlist>(`/api/v1/playlists/${playlistID}`, input);
}

export function deletePlaylist(playlistID: number) {
  return authApi.delete<void>(`/api/v1/playlists/${playlistID}`);
}

export function addTrackToPlaylist(playlistID: number, musicID: number) {
  return authApi.post<{ message: string }>(
    `/api/v1/playlists/${playlistID}/tracks/${musicID}`,
  );
}

export function removeTrackFromPlaylist(playlistID: number, musicID: number) {
  return authApi.delete<void>(
    `/api/v1/playlists/${playlistID}/tracks/${musicID}`,
  );
}
