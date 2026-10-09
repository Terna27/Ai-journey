export type User = {
  id: number
  name: string
  email: string
  email_verified: boolean
  email_verified_at: string | null
  platform_role: string
  is_suspended: boolean
  suspended_at: string | null
  suspended_reason?: string | null
  created_at?: string
  updated_at?: string
}

export type Artist = {
  id: number
  user_id: number
  name: string
  email: string

  bio?: string
  profile_image_url?: string
  hero_video_url?: string
  hero_video_poster_url?: string

  created_at?: string
  updated_at?: string
}

export type RegisterRequest = {
  name: string
  email: string
  password: string
}

export type RegisterResponse = {
  user: User
  verification_email_sent: boolean
  message: string
}

export type LoginRequest = {
  email: string
  password: string
}

export type GoogleLoginRequest = {
  id_token: string
  allow_signup?: boolean
  mode?: string
}

export type LoginResponse = {
  // Compatibility alias returned by the backend.
  token: string

  access_token: string
  refresh_token: string
  token_type: string

  access_expires_at: string
  refresh_expires_at: string

  user: User
}

export type RefreshSessionResponse = {
  access_token: string
  refresh_token: string
  token_type: string

  access_expires_at: string
  refresh_expires_at: string
}

export type MeResponse = {
  user: User
  artist: Artist | null
}

export type VerifyEmailRequest = {
  token: string
}

export type VerifyEmailResponse = {
  message: string
}

export type ResendVerificationRequest = {
  email: string
}

export type ResendVerificationResponse = {
  message: string
}

export type ForgotPasswordRequest = {
  email: string
}

export type ForgotPasswordResponse = {
  message: string
}

export type ResetPasswordRequest = {
  token: string
  new_password: string
}

export type ResetPasswordResponse = {
  message: string
}

export type APIErrorResponse = {
  error?: {
    code?: string
    message?: string
  }
}