import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  getMe,
  login as loginRequest,
  loginWithGoogle as googleLoginRequest,
  logout as logoutRequest,
  refreshSession,
} from "../api/auth";
import { APIError, isExplicitAuthRevocation } from "../api/errors";
import {
  configureSessionManager,
  invalidateSessionGeneration,
} from "../auth/sessionManager";
import {
  clearStoredRefreshToken,
  getStoredRefreshToken,
  storeRefreshToken,
} from "../storage/authStorage";
import type { AuthArtist, AuthUser, LoginRequest } from "../types/auth";

type AuthStatus = "restoring" | "authenticated" | "unauthenticated";

export class EmailVerificationRequiredError extends Error {
  readonly email: string;

  constructor(email: string) {
    super("Email verification is required.");

    this.name = "EmailVerificationRequiredError";
    this.email = email;
  }
}

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  artist: AuthArtist | null;
  accessToken: string | null;
  signIn: (input: LoginRequest) => Promise<void>;
  signInWithGoogle: (idToken: string, allowSignup?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState<AuthStatus>("restoring");

  const [user, setUser] = useState<AuthUser | null>(null);

  const [artist, setArtist] = useState<AuthArtist | null>(null);

  const [accessToken, setAccessToken] = useState<string | null>(null);

  const accessTokenRef = useRef<string | null>(null);

  const updateAccessToken = useCallback((token: string | null) => {
    accessTokenRef.current = token;

    setAccessToken(token);
  }, []);

  const clearSession = useCallback(async () => {
    updateAccessToken(null);
    setUser(null);
    setArtist(null);

    await clearStoredRefreshToken();

    setStatus("unauthenticated");
  }, [updateAccessToken]);

  const establishSession = useCallback(
    async (token: string) => {
      updateAccessToken(token);

      let me;

      try {
        me = await getMe();
      } catch (error) {
        updateAccessToken(null);
        throw error;
      }

      setUser(me.user);
      setArtist(me.artist ?? null);
      setStatus("authenticated");
    },
    [updateAccessToken],
  );

  const restoreSession = useCallback(async () => {
    try {
      const storedRefreshToken = await getStoredRefreshToken();

      if (!storedRefreshToken) {
        setStatus("unauthenticated");
        return;
      }

      const refreshed = await refreshSession({
        refresh_token: storedRefreshToken,
      });

      // Rotation means the old refresh
      // credential must be replaced
      // immediately with the new one.
      await storeRefreshToken(refreshed.refresh_token);

      await establishSession(refreshed.access_token);
    } catch (error) {
      // Preserve credentials on network failures and HTTP 5xx responses.
      // Do not clear credentials for an unrelated HTTP 403 or permission failure.
      // Clear them only when the authentication flow explicitly confirms
      // invalid, expired-unrefreshable or revoked credentials.
      if (isExplicitAuthRevocation(error)) {
        await clearSession();
      } else {
        updateAccessToken(null);
        setUser(null);
        setArtist(null);
        setStatus("unauthenticated");
      }
    }
  }, [clearSession, establishSession, updateAccessToken]);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  const signIn = useCallback(
    async (input: LoginRequest) => {
      const response = await loginRequest(input);

      // Persist the refresh credential before
      // exposing the authenticated app state.
      await storeRefreshToken(response.refresh_token);

      try {
        await establishSession(response.access_token);
      } catch (error) {
        // Do not retain a refresh credential if
        // the authenticated profile cannot be
        // established.
        await clearStoredRefreshToken();

        updateAccessToken(null);
        setUser(null);
        setArtist(null);
        setStatus("unauthenticated");

        if (
          error instanceof APIError &&
          error.code === "EMAIL_VERIFICATION_REQUIRED"
        ) {
          throw new EmailVerificationRequiredError(input.email);
        }

        throw error;
      }
    },
    [establishSession, updateAccessToken],
  );

  const signInWithGoogle = useCallback(
    async (idToken: string, allowSignup: boolean = false) => {
      const response = await googleLoginRequest({
        id_token: idToken,
        allow_signup: allowSignup,
      });

      await storeRefreshToken(response.refresh_token);

      try {
        await establishSession(response.access_token);
      } catch (error) {
        await clearStoredRefreshToken();

        updateAccessToken(null);
        setUser(null);
        setArtist(null);
        setStatus("unauthenticated");

        throw error;
      }
    },
    [establishSession, updateAccessToken],
  );

  const signOut = useCallback(async () => {
    // Invalidate the current client-side session
    // before any asynchronous network work begins.
    // This prevents an in-flight token refresh from
    // restoring authentication after logout.
    invalidateSessionGeneration();
    updateAccessToken(null);

    const refreshToken = await getStoredRefreshToken();

    try {
      if (refreshToken) {
        await logoutRequest({
          refresh_token: refreshToken,
        });
      }
    } finally {
      // Local logout must always succeed even
      // when the API is unreachable.
      await clearSession();
    }
  }, [clearSession, updateAccessToken]);

  const refreshProfile = useCallback(async () => {
    if (!accessToken) {
      return;
    }

    const me = await getMe();

    setUser(me.user);
    setArtist(me.artist ?? null);
  }, [accessToken]);

  useEffect(() => {
    configureSessionManager({
      getAccessToken: () => accessTokenRef.current,

      refreshAccessToken: async () => {
        const storedRefreshToken = await getStoredRefreshToken();

        if (!storedRefreshToken) {
          return null;
        }

        const refreshed = await refreshSession({
          refresh_token: storedRefreshToken,
        });

        // Refresh tokens rotate. Persist the
        // replacement before exposing the new
        // access token to waiting requests.
        await storeRefreshToken(refreshed.refresh_token);

        updateAccessToken(refreshed.access_token);

        return refreshed.access_token;
      },

      handleInvalidSession: clearSession,
    });
  }, [clearSession, updateAccessToken]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      artist,
      accessToken,
      signIn,
      signInWithGoogle,
      signOut,
      refreshProfile,
    }),
    [
      status,
      user,
      artist,
      accessToken,
      signIn,
      signInWithGoogle,
      signOut,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }

  return context;
}
