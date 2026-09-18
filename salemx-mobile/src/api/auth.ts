import {
  api,
  authApi,
} from './client'

import type {
  ForgotPasswordRequest,
  LoginRequest,
  LoginResponse,
  LogoutRequest,
  MeResponse,
  MessageResponse,
  RefreshRequest,
  RefreshResponse,
  RegisterRequest,
  RegisterResponse,
  ResendVerificationRequest,
  ResetPasswordRequest,
  VerifyEmailRequest,
} from '../types/auth'

export function login(
  input: LoginRequest,
) {
  return api.post<LoginResponse>(
    '/api/v1/auth/login',
    input,
  )
}

export function register(
  input: RegisterRequest,
) {
  return api.post<RegisterResponse>(
    '/api/v1/auth/register',
    input,
  )
}

export function refreshSession(
  input: RefreshRequest,
) {
  return api.post<RefreshResponse>(
    '/api/v1/auth/refresh',
    input,
  )
}

export function logout(
  input: LogoutRequest,
) {
  return api.post<MessageResponse>(
    '/api/v1/auth/logout',
    input,
  )
}

export function logoutAll(
  accessToken: string,
) {
  return api.post<MessageResponse>(
    '/api/v1/auth/logout-all',
    undefined,
    accessToken,
  )
}

export function verifyEmail(
  input: VerifyEmailRequest,
) {
  return api.post<MessageResponse>(
    '/api/v1/auth/verify-email',
    input,
  )
}

export function resendVerification(
  input: ResendVerificationRequest,
) {
  return api.post<MessageResponse>(
    '/api/v1/auth/resend-verification',
    input,
  )
}

export function forgotPassword(
  input: ForgotPasswordRequest,
) {
  return api.post<MessageResponse>(
    '/api/v1/auth/forgot-password',
    input,
  )
}

export function resetPassword(
  input: ResetPasswordRequest,
) {
  return api.post<MessageResponse>(
    '/api/v1/auth/reset-password',
    input,
  )
}

export function getMe() {
  return authApi.get<MeResponse>(
    '/api/v1/me',
  )
}
