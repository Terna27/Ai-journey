import { useEffect, useRef, useState, useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { loginWithGoogle, APIError } from "../../lib/api";

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string; select_by?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
            context?: "signin" | "signup" | "use";
            ux_mode?: "popup" | "redirect";
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              type?: "standard" | "icon";
              theme?: "outline" | "filled_black" | "filled_blue";
              size?: "large" | "medium" | "small";
              text?: "signin_with" | "signup_with" | "continue_with" | "signin";
              shape?: "rectangular" | "pill" | "circle" | "square";
              logo_alignment?: "left" | "center";
              width?: number | string;
              locale?: string;
            },
          ) => void;
          prompt?: (momentListener?: (notification: unknown) => void) => void;
          cancel?: () => void;
        };
      };
    };
  }
}

type GoogleAuthButtonProps = {
  text?: "continue_with" | "signup_with" | "signin_with";
  allowSignup?: boolean;
  onError?: (message: string) => void;
  onSuccess?: () => void;
  disabled?: boolean;
};

const DEFAULT_CLIENT_ID =
  "1004785634358-psei30f2bs60313r943ol3gd318mk6q4.apps.googleusercontent.com";

export default function GoogleAuthButton({
  text = "continue_with",
  allowSignup,
  onError,
  onSuccess,
  disabled = false,
}: GoogleAuthButtonProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();

  const [isVerifying, setIsVerifying] = useState(false);
  const [sdkReady, setSdkReady] = useState(
    () => typeof window !== "undefined" && Boolean(window.google?.accounts?.id),
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  const clientId =
    (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ||
    DEFAULT_CLIENT_ID;

  const isSignup = allowSignup ?? (text === "signup_with");

  const handleCredentialResponse = useCallback(
    async (response: { credential: string }) => {
      if (!response.credential) {
        onError?.("Google did not return credentials.");
        return;
      }

      setIsVerifying(true);
      try {
        const result = await loginWithGoogle({
          id_token: response.credential,
          allow_signup: isSignup,
        });

        await login(result.access_token, result.refresh_token);

        if (onSuccess) {
          onSuccess();
        } else {
          const from = (location.state as { from?: string } | null)?.from ?? "/";
          navigate(from, { replace: true });
        }
      } catch (err) {
        if (
          err instanceof APIError &&
          (err.code === "ACCOUNT_NOT_FOUND" ||
            err.code === "GOOGLE_ACCOUNT_NOT_FOUND" ||
            err.code === "GOOGLE_ACCOUNT_LINK_REQUIRED" ||
            err.status === 404)
        ) {
          if (location.pathname === "/register" || isSignup) {
            onError?.(
              "No Salem-X account found for this Google email. Please complete the form below to register.",
            );
          } else {
            navigate("/register", {
              replace: true,
              state: {
                message:
                  "No Salem-X account found for this Google email. Please create an account to continue.",
              },
            });
          }
          return;
        }

        const message =
          err instanceof Error
            ? err.message
            : "Google authentication failed. Please try again.";
        onError?.(message);
      } finally {
        setIsVerifying(false);
      }
    },
    [login, navigate, location.state, location.pathname, onSuccess, onError, isSignup],
  );

  useEffect(() => {
    if (sdkReady) {
      return;
    }

    let attempts = 0;
    const maxAttempts = 50; // 5 seconds total

    const timerId = setInterval(() => {
      if (window.google?.accounts?.id) {
        setSdkReady(true);
        clearInterval(timerId);
      } else {
        attempts++;
        if (attempts >= maxAttempts) {
          clearInterval(timerId);
          setLoadError(
            "Google Identity Services could not be loaded. Check your ad blocker or connection.",
          );
        }
      }
    }, 100);

    return () => {
      clearInterval(timerId);
    };
  }, [sdkReady]);

  useEffect(() => {
    if (!sdkReady || !containerRef.current || !window.google?.accounts?.id) {
      return;
    }

    try {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleCredentialResponse,
        auto_select: false,
        cancel_on_tap_outside: true,
        context: isSignup ? "signup" : "signin",
      });

      // Clear existing button node before re-rendering
      containerRef.current.innerHTML = "";

      window.google.accounts.id.renderButton(containerRef.current, {
        type: "standard",
        theme: "outline",
        size: "large",
        text,
        shape: "rectangular",
        logo_alignment: "left",
        width: 380,
      });
    } catch (err) {
      console.error("Failed to render Google button:", err);
      setLoadError("Unable to initialize Google Sign-In.");
    }
  }, [sdkReady, clientId, text, isSignup, handleCredentialResponse]);

  return (
    <div className="google-auth-wrapper">
      {isVerifying && (
        <div className="google-auth-verifying" role="status">
          <div className="google-auth-spinner" aria-hidden="true" />
          <span>Verifying with Google...</span>
        </div>
      )}

      <div
        ref={containerRef}
        className={`google-auth-container ${disabled || isVerifying ? "is-disabled" : ""}`}
        style={{ display: isVerifying ? "none" : "flex" }}
      />

      {loadError && (
        <p className="google-auth-error-notice" role="alert">
          {loadError}
        </p>
      )}
    </div>
  );
}
