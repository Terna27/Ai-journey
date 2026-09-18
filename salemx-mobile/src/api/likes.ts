import {
  authApi,
} from './client'

import type {
  MusicTrack,
} from '../types/music'

export function likeMusic(
  musicID: number,
) {
  return authApi.post<MusicTrack>(
    `/api/v1/music/${musicID}/like`,
  )
}

export function unlikeMusic(
  musicID: number,
) {
  return authApi.delete<MusicTrack>(
    `/api/v1/music/${musicID}/like`,
  )
}

export function getLikedMusic() {
  return authApi.get<MusicTrack[]>(
    '/api/v1/me/liked-music',
  )
}
