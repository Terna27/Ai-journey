import { api } from './client'

import type {
  DiscoveryHeroResult,
  DiscoveryResult,
} from '../types/discovery'

export function getDiscovery() {
  return api.get<DiscoveryResult>(
    '/api/v1/discover',
  )
}

export function getHeroArtists() {
  return api.get<DiscoveryHeroResult>(
    '/api/v1/discovery/hero-artists',
  )
}
