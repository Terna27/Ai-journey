import { api, authApi } from './client'

import type {
  ArtistFollowStatus,
  ArtistProfile,
} from '../types/artist'

export function getArtistProfile(
  artistID: number,
) {
  return api.get<ArtistProfile>(
    `/api/v1/artists/${artistID}`,
  )
}

export function getArtistFollowerCount(
  artistID: number,
) {
  return api.get<{
    follower_count: number
  }>(
    `/api/v1/artists/${artistID}/followers/count`,
  )
}

export function getArtistFollowStatus(
  artistID: number,
) {
  return authApi.get<ArtistFollowStatus>(
    `/api/v1/artists/${artistID}/follow`,
  )
}

export function followArtist(
  artistID: number,
) {
  return authApi.post<ArtistFollowStatus>(
    `/api/v1/artists/${artistID}/follow`,
  )
}

export function unfollowArtist(
  artistID: number,
) {
  return authApi.delete<ArtistFollowStatus>(
    `/api/v1/artists/${artistID}/follow`,
  )
}

