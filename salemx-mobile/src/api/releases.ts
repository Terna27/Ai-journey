import { api } from './client'

import type {
  ReleaseDetails,
  SearchRelease,
} from '../types/release'

export function getRelease(
  id: number,
) {
  return api.get<ReleaseDetails>(
    `/api/v1/releases/${id}`,
  )
}

export function getArtistReleases(
  artistID: number,
) {
  return api.get<SearchRelease[]>(
    `/api/v1/artists/${artistID}/releases`,
  )
}
