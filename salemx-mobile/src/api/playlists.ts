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

export type PlaylistMember = { user_id: number; name: string; is_owner: boolean; joined_at: string };
export type PlaylistCollaboration = { enabled: boolean; is_owner: boolean; members: PlaylistMember[] };
export type PlaylistInvite = { code: string; expires_at: string };
export function getPlaylistCollaboration(id: number) { return authApi.get<PlaylistCollaboration>(`/api/v1/playlists/${id}/collaboration`); }
export function setPlaylistCollaboration(id: number, enabled: boolean) { return authApi.put<{ enabled: boolean }>(`/api/v1/playlists/${id}/collaboration`, { enabled }); }
export function createPlaylistInvite(id: number) { return authApi.post<PlaylistInvite>(`/api/v1/playlists/${id}/invite`); }
export function joinPlaylist(code: string) { return authApi.post<{ playlist_id: number }>('/api/v1/playlists/join', { code: code.trim() }); }
export function removePlaylistMember(id: number, userID: number) { return authApi.delete<void>(`/api/v1/playlists/${id}/members/${userID}`); }
export function leavePlaylist(id: number) { return authApi.delete<void>(`/api/v1/playlists/${id}/membership`); }
