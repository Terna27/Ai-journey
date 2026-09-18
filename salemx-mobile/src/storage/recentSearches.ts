import AsyncStorage from '@react-native-async-storage/async-storage'

const RECENT_SEARCHES_KEY =
  'salemx.search.recent_queries'

const MAX_RECENT_SEARCHES = 8

function normalizeSearches(
  value: unknown,
): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  const seen = new Set<string>()
  const searches: string[] = []

  for (const item of value) {
    if (typeof item !== 'string') {
      continue
    }

    const trimmed = item.trim()

    if (!trimmed) {
      continue
    }

    const normalized =
      trimmed.toLocaleLowerCase()

    if (seen.has(normalized)) {
      continue
    }

    seen.add(normalized)
    searches.push(trimmed)

    if (
      searches.length >=
      MAX_RECENT_SEARCHES
    ) {
      break
    }
  }

  return searches
}

export async function getRecentSearches():
  Promise<string[]> {
  try {
    const raw =
      await AsyncStorage.getItem(
        RECENT_SEARCHES_KEY,
      )

    if (!raw) {
      return []
    }

    return normalizeSearches(
      JSON.parse(raw),
    )
  } catch {
    return []
  }
}

export async function addRecentSearch(
  query: string,
): Promise<string[]> {
  const trimmed = query.trim()

  if (!trimmed) {
    return getRecentSearches()
  }

  const current =
    await getRecentSearches()

  const normalized =
    trimmed.toLocaleLowerCase()

  const next = [
    trimmed,
    ...current.filter(
      (item) =>
        item.toLocaleLowerCase() !==
        normalized,
    ),
  ].slice(0, MAX_RECENT_SEARCHES)

  try {
    await AsyncStorage.setItem(
      RECENT_SEARCHES_KEY,
      JSON.stringify(next),
    )
  } catch {
    // Search must remain usable even if
    // local preference storage fails.
  }

  return next
}

export async function removeRecentSearch(
  query: string,
): Promise<string[]> {
  const current =
    await getRecentSearches()

  const normalized =
    query.trim().toLocaleLowerCase()

  const next = current.filter(
    (item) =>
      item.toLocaleLowerCase() !==
      normalized,
  )

  try {
    await AsyncStorage.setItem(
      RECENT_SEARCHES_KEY,
      JSON.stringify(next),
    )
  } catch {
    // Keep the in-memory UI usable.
  }

  return next
}

export async function clearRecentSearches():
  Promise<void> {
  try {
    await AsyncStorage.removeItem(
      RECENT_SEARCHES_KEY,
    )
  } catch {
    // Clearing local search history is
    // non-critical to catalog search.
  }
}
