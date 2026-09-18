import { env } from '../config/env'
import {
  APIError,
  type APIErrorPayload,
} from './errors'
import {
  invalidateSession,
  readAccessToken,
  refreshAccessTokenOnce,
} from '../auth/sessionManager'

type RequestOptions = Omit<
  RequestInit,
  'body'
> & {
  body?: unknown
  token?: string | null
  authenticated?: boolean
  retryOnAuthFailure?: boolean
}

function buildHeaders(
  options: RequestOptions,
) {
  const headers = new Headers(
    options.headers,
  )

  headers.set(
    'Accept',
    'application/json',
  )

  if (
    options.body !== undefined &&
    !(options.body instanceof FormData)
  ) {
    headers.set(
      'Content-Type',
      'application/json',
    )
  }

  if (options.token) {
    headers.set(
      'Authorization',
      `Bearer ${options.token}`,
    )
  }

  return headers
}

async function parseResponseBody(
  response: Response,
): Promise<unknown> {
  if (response.status === 204) {
    return null
  }

  const contentType =
    response.headers.get(
      'content-type',
    ) ?? ''

  if (
    contentType.includes(
      'application/json',
    )
  ) {
    return response.json()
  }

  const text =
    await response.text()

  return text || null
}

function resolveErrorMessage(
  payload: unknown,
  status: number,
) {
  if (
    payload &&
    typeof payload === 'object'
  ) {
    const candidate =
      payload as APIErrorPayload

    if (
      candidate.error?.message
    ) {
      return candidate.error.message
    }

    if (candidate.message) {
      return candidate.message
    }
  }

  return `Request failed with status ${status}`
}

function resolveErrorCode(
  payload: unknown,
) {
  if (
    payload &&
    typeof payload === 'object'
  ) {
    const candidate =
      payload as APIErrorPayload

    return (
      candidate.error?.code ??
      null
    )
  }

  return null
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const normalizedPath =
    path.startsWith('/')
      ? path
      : `/${path}`

  const url =
    `${env.apiUrl}${normalizedPath}`

  const authenticated =
    options.authenticated ?? false

  const retryOnAuthFailure =
    options.retryOnAuthFailure ?? true

  const requestToken =
    authenticated
      ? readAccessToken()
      : options.token

  let response: Response

  try {
    response = await fetch(
      url,
      {
        ...options,

        headers:
          buildHeaders({
            ...options,
            token: requestToken,
          }),

        body:
          options.body === undefined
            ? undefined
            : options.body instanceof
                FormData
              ? options.body
              : JSON.stringify(
                  options.body,
                ),
      },
    )
  } catch (error) {
    if (
      error instanceof Error &&
      error.name === 'AbortError'
    ) {
      throw error
    }

    const message =
      error instanceof Error
        ? error.message
        : 'Network request failed'

    throw new APIError({
      status: 0,
      code: 'NETWORK_ERROR',
      message,
      payload: error,
    })
  }

  const payload =
    await parseResponseBody(
      response,
    )

  if (!response.ok) {
    const code =
      resolveErrorCode(payload)

    const shouldRefresh =
      authenticated &&
      retryOnAuthFailure &&
      response.status === 401 &&
      code === 'INVALID_TOKEN'

    if (shouldRefresh) {
      let refreshedToken:
        string | null = null

      try {
        refreshedToken =
          await refreshAccessTokenOnce()
      } catch {
        await invalidateSession()

        throw new APIError({
          status: 401,
          code: 'SESSION_EXPIRED',
          message:
            'Your session has expired. Please sign in again.',
          payload,
        })
      }

      if (!refreshedToken) {
        await invalidateSession()

        throw new APIError({
          status: 401,
          code: 'SESSION_EXPIRED',
          message:
            'Your session has expired. Please sign in again.',
          payload,
        })
      }

      return apiRequest<T>(
        path,
        {
          ...options,
          token: refreshedToken,
          authenticated: false,
          retryOnAuthFailure: false,
        },
      )
    }

    throw new APIError({
      status: response.status,
      code,
      message:
        resolveErrorMessage(
          payload,
          response.status,
        ),
      payload,
    })
  }

  return payload as T
}

export const authApi = {
  get<T>(path: string) {
    return apiRequest<T>(
      path,
      {
        method: 'GET',
        authenticated: true,
      },
    )
  },

  post<T>(
    path: string,
    body?: unknown,
  ) {
    return apiRequest<T>(
      path,
      {
        method: 'POST',
        body,
        authenticated: true,
      },
    )
  },

  patch<T>(
    path: string,
    body?: unknown,
  ) {
    return apiRequest<T>(
      path,
      {
        method: 'PATCH',
        body,
        authenticated: true,
      },
    )
  },

  put<T>(
    path: string,
    body?: unknown,
  ) {
    return apiRequest<T>(
      path,
      {
        method: 'PUT',
        body,
        authenticated: true,
      },
    )
  },

  delete<T>(path: string) {
    return apiRequest<T>(
      path,
      {
        method: 'DELETE',
        authenticated: true,
      },
    )
  },
} as const

export const api = {
  get<T>(
    path: string,
    token?: string | null,
    options: RequestOptions = {},
  ) {
    return apiRequest<T>(
      path,
      {
        ...options,
        method: 'GET',
        token,
      },
    )
  },

  post<T>(
    path: string,
    body?: unknown,
    token?: string | null,
  ) {
    return apiRequest<T>(
      path,
      {
        method: 'POST',
        body,
        token,
      },
    )
  },

  patch<T>(
    path: string,
    body?: unknown,
    token?: string | null,
  ) {
    return apiRequest<T>(
      path,
      {
        method: 'PATCH',
        body,
        token,
      },
    )
  },

  put<T>(
    path: string,
    body?: unknown,
    token?: string | null,
  ) {
    return apiRequest<T>(
      path,
      {
        method: 'PUT',
        body,
        token,
      },
    )
  },

  delete<T>(
    path: string,
    token?: string | null,
  ) {
    return apiRequest<T>(
      path,
      {
        method: 'DELETE',
        token,
      },
    )
  },
} as const
