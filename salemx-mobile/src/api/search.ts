import { api } from './client'

import type {
  SearchParams,
  SearchResult,
} from '../types/search'

export function searchCatalog(
  {
    q,
    type = 'all',
    sort = 'relevance',
    genre,
    page = 1,
    limit = 20,
  }: SearchParams,
  signal?: AbortSignal,
) {
  const params =
    new URLSearchParams()

  params.set('q', q)
  params.set('type', type)
  params.set('sort', sort)
  params.set(
    'page',
    String(page),
  )
  params.set(
    'limit',
    String(limit),
  )

  if (genre?.trim()) {
    params.set(
      'genre',
      genre.trim(),
    )
  }

  return api.get<SearchResult>(
    `/api/v1/search?${params.toString()}`,
    null,
    {
      signal,
    },
  )
}
