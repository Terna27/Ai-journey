import {
  APIError,
} from './errors'

type ErrorMessageOptions = {
  network?: string
  fallback?: string
}

export function getAPIErrorMessage(
  error: unknown,
  options: ErrorMessageOptions = {},
) {
  const {
    network =
      'Cannot reach the service. Check your connection and try again.',
    fallback =
      'Something went wrong. Please try again.',
  } = options

  if (error instanceof APIError) {
    if (
      error.code === 'NETWORK_ERROR' ||
      error.status === 0
    ) {
      return network
    }

    if (
      error.status >= 500
    ) {
      return (
        'The service is temporarily unavailable. ' +
        'Please try again.'
      )
    }

    if (
      error.status === 401
    ) {
      return 'Your session has expired. Please sign in again.'
    }

    if (
      error.status === 403
    ) {
      return 'You do not have permission to perform this action.'
    }

    if (
      error.status === 404
    ) {
      return 'The requested content could not be found.'
    }

    if (
      error.status === 429
    ) {
      return (
        'Too many requests. Please wait a moment ' +
        'and try again.'
      )
    }

    if (error.message.trim()) {
      return error.message
    }
  }

  if (
    error instanceof Error &&
    error.message.trim()
  ) {
    return error.message
  }

  return fallback
}
