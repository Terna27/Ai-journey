export type APIErrorPayload = {
  error?: {
    code?: string;
    message?: string;
  };
  message?: string;
};

export class APIError extends Error {
  readonly status: number;
  readonly code: string | null;
  readonly payload: unknown;

  constructor(options: {
    status: number;
    code?: string | null;
    message: string;
    payload?: unknown;
  }) {
    super(options.message);

    this.name = "APIError";
    this.status = options.status;
    this.code = options.code ?? null;
    this.payload = options.payload;
  }
}

/**
 * Determines whether an error explicitly confirms that credentials
 * (refresh token or session) are invalid, unrefreshable, or revoked.
 *
 * Returns false for network failures (status 0), server errors (5xx),
 * and unrelated HTTP 403 permission failures.
 */
export function isExplicitAuthRevocation(error: unknown): boolean {
  if (error instanceof APIError) {
    if (error.status === 401) {
      return (
        error.code === "INVALID_REFRESH_TOKEN" ||
        error.code === "SESSION_EXPIRED" ||
        error.code === "TOKEN_REVOKED" ||
        error.code === "INVALID_TOKEN"
      );
    }
  }
  return false;
}
