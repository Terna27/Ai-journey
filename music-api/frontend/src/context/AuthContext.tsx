import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'

import {
  clearStoredAuthSession,
  createArtistProfile,
  getMe,
  readStoredAccessToken,
  saveStoredAuthSession,
  subscribeAuthSession,
} from '../lib/api'

import type {
  Artist,
  User,
} from '../types/auth'

type AuthContextValue = {
  user: User | null
  artist: Artist | null
  token: string | null

  isAuthenticated: boolean
  isArtist: boolean
  isAdmin: boolean
  isSuperAdmin: boolean
  isLoadingIdentity: boolean

  login: (
    accessToken: string,
    refreshToken: string,
  ) => Promise<void>
  logout: () => void
  refreshIdentity: () => Promise<void>
  becomeArtist: () => Promise<Artist>
}

const AuthContext =
  createContext<AuthContextValue | undefined>(
    undefined,
  )

export function AuthProvider({
  children,
}: {
  children: ReactNode
}) {
  const [token, setToken] =
    useState<string | null>(() =>
      readStoredAccessToken(),
    )

  const [user, setUser] =
    useState<User | null>(null)

  const [artist, setArtist] =
    useState<Artist | null>(null)

  const [
    isLoadingIdentity,
    setIsLoadingIdentity,
  ] = useState(Boolean(token))

  const clearAuth = useCallback(() => {
    setToken(null)
    setUser(null)
    setArtist(null)

    clearStoredAuthSession()
  }, [])

  const loadIdentity = useCallback(
    async (accessToken: string) => {
      const identity =
        await getMe(accessToken)

      setUser(identity.user)
      setArtist(identity.artist)
    },
    [],
  )

  const refreshIdentity =
    useCallback(async () => {
      if (!token) {
        setUser(null)
        setArtist(null)
        return
      }

      await loadIdentity(token)
    }, [loadIdentity, token])

  const login = useCallback(
    async (
      newAccessToken: string,
      newRefreshToken: string,
    ) => {
      setIsLoadingIdentity(true)

      try {
        /*
         * Store both credentials before /me.
         * If the access token happens to expire
         * during identity loading, request()
         * can already perform a refresh.
         */
        saveStoredAuthSession(
          newAccessToken,
          newRefreshToken,
        )

        setToken(
          newAccessToken,
        )

        await loadIdentity(
          newAccessToken,
        )
      } catch (error) {
        clearAuth()
        throw error
      } finally {
        setIsLoadingIdentity(false)
      }
    },
    [clearAuth, loadIdentity],
  )

  const logout = useCallback(() => {
    clearAuth()
  }, [clearAuth])

  const becomeArtist =
    useCallback(async () => {
      if (!token) {
        throw new Error(
          'You must be logged in first.',
        )
      }

      const createdArtist =
        await createArtistProfile(token)

      await loadIdentity(token)

      return createdArtist
    }, [loadIdentity, token])

  useEffect(() => {
    return subscribeAuthSession(
      () => {
        const nextToken =
          readStoredAccessToken()

        setToken(nextToken)

        if (!nextToken) {
          setUser(null)
          setArtist(null)
        }
      },
    )
  }, [])

  useEffect(() => {
    if (!token) {
      setIsLoadingIdentity(false)
      return
    }

    const accessToken = token
    let cancelled = false

    async function restoreSession() {
      setIsLoadingIdentity(true)

      try {
        const identity =
          await getMe(accessToken)

        if (cancelled) {
          return
        }

        setUser(identity.user)
        setArtist(identity.artist)
      } catch {
        if (!cancelled) {
          clearAuth()
        }
      } finally {
        if (!cancelled) {
          setIsLoadingIdentity(false)
        }
      }
    }

    void restoreSession()

    return () => {
      cancelled = true
    }
  }, [clearAuth, token])

  return (
    <AuthContext.Provider
      value={{
        user,
        artist,
        token,

        isAuthenticated:
          Boolean(token && user),

        isArtist:
          Boolean(token && user && artist),

        // The platform role lives on the account row behind /me —
        // never in the JWT — so it reflects the database at login
        // and identity refresh. The backend enforces it on every
        // /admin request regardless of what the UI shows.
        isAdmin:
          Boolean(
            token &&
              user &&
              (user.platform_role ===
                'ADMIN' ||
                user.platform_role ===
                  'SUPER_ADMIN'),
          ),

        isSuperAdmin:
          Boolean(
            token &&
              user &&
              user.platform_role ===
                'SUPER_ADMIN',
          ),

        isLoadingIdentity,

        login,
        logout,
        refreshIdentity,
        becomeArtist,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context =
    useContext(AuthContext)

  if (!context) {
    throw new Error(
      'useAuth must be used inside AuthProvider',
    )
  }

  return context
}