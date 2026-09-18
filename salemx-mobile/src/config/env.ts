const rawApiUrl =
  process.env.EXPO_PUBLIC_API_URL?.trim()

if (!rawApiUrl) {
  throw new Error(
    'EXPO_PUBLIC_API_URL is not configured',
  )
}

export const env = {
  apiUrl: rawApiUrl.replace(/\/+$/, ''),
} as const
