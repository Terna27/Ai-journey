import { api } from './client'

import type {
  MusicTrack,
} from '../types/music'

export type GetMusicParams = {
  search?: string
  genre?: string
  sort?: string
  page?: number
  limit?: number
}

export function getMusic(
  params: GetMusicParams = {},
) {
  const query =
    new URLSearchParams()

  if (params.search?.trim()) {
    query.set(
      'search',
      params.search.trim(),
    )
  }

  if (params.genre?.trim()) {
    query.set(
      'genre',
      params.genre.trim(),
    )
  }

  if (params.sort?.trim()) {
    query.set(
      'sort',
      params.sort.trim(),
    )
  }

  if (params.page !== undefined) {
    query.set(
      'page',
      String(params.page),
    )
  }

  if (params.limit !== undefined) {
    query.set(
      'limit',
      String(params.limit),
    )
  }

  const queryString =
    query.toString()

  const path =
    queryString
      ? `/api/v1/music?${queryString}`
      : '/api/v1/music'

  return api.get<MusicTrack[]>(
    path,
  )
}

export function getMusicByID(
  id: number,
) {
  return api.get<MusicTrack>(
    `/api/v1/music/${id}`,
  )
}
