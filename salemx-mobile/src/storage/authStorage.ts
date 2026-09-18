import * as SecureStore from 'expo-secure-store'

const REFRESH_TOKEN_KEY =
  'salemx.auth.refresh_token'

export async function getStoredRefreshToken() {
  return SecureStore.getItemAsync(
    REFRESH_TOKEN_KEY,
  )
}

export async function storeRefreshToken(
  refreshToken: string,
) {
  const normalized =
    refreshToken.trim()

  if (!normalized) {
    throw new Error(
      'Cannot store an empty refresh token',
    )
  }

  await SecureStore.setItemAsync(
    REFRESH_TOKEN_KEY,
    normalized,
  )
}

export async function clearStoredRefreshToken() {
  await SecureStore.deleteItemAsync(
    REFRESH_TOKEN_KEY,
  )
}
