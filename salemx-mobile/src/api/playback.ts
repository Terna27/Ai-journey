import { authApi } from './client'

import type {
  ListeningHistoryItem,
} from '../types/playback'

export type ListeningHistoryParams = {
  limit?: number
  offset?: number
}

export function getListeningHistory(
  params: ListeningHistoryParams = {},
) {
  const query =
    new URLSearchParams()

  if (params.limit !== undefined) {
    query.set(
      'limit',
      String(params.limit),
    )
  }

  if (params.offset !== undefined) {
    query.set(
      'offset',
      String(params.offset),
    )
  }

  const queryString =
    query.toString()

  const path =
    queryString
      ? `/api/v1/me/listening-history?${queryString}`
      : '/api/v1/me/listening-history'

  return authApi.get<
    ListeningHistoryItem[]
  >(
    path,
  )
}
