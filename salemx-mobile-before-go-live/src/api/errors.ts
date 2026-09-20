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
