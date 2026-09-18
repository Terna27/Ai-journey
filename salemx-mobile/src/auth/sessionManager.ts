type AccessTokenGetter =
  () => string | null

type AccessTokenRefresher =
  () => Promise<string | null>

type SessionInvalidHandler =
  () => Promise<void>

let getAccessToken:
  AccessTokenGetter = () => null

let refreshAccessToken:
  AccessTokenRefresher =
    async () => null

let handleInvalidSession:
  SessionInvalidHandler =
    async () => {}

let refreshPromise:
  Promise<string | null> | null =
    null

// Every explicit session invalidation advances this
// generation. A refresh that started under an older
// generation is not allowed to restore authentication.
let sessionGeneration = 0

export function configureSessionManager(
  options: {
    getAccessToken: AccessTokenGetter
    refreshAccessToken:
      AccessTokenRefresher
    handleInvalidSession:
      SessionInvalidHandler
  },
) {
  getAccessToken =
    options.getAccessToken

  refreshAccessToken =
    options.refreshAccessToken

  handleInvalidSession =
    options.handleInvalidSession
}

export function readAccessToken() {
  return getAccessToken()
}

export function invalidateSessionGeneration() {
  sessionGeneration += 1
}

export async function refreshAccessTokenOnce() {
  if (refreshPromise) {
    return refreshPromise
  }

  const generationAtStart =
    sessionGeneration

  refreshPromise = (
    async () => {
      try {
        const token =
          await refreshAccessToken()

        // Logout or another invalidation occurred
        // while refresh was in flight.
        if (
          generationAtStart !==
          sessionGeneration
        ) {
          return null
        }

        return token
      } finally {
        refreshPromise = null
      }
    }
  )()

  return refreshPromise
}

export async function invalidateSession() {
  invalidateSessionGeneration()

  await handleInvalidSession()
}
