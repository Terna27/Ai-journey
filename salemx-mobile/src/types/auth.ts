export type AuthUser = {
  id: number;
  name: string;
  email: string;
  email_verified?: boolean;
  email_verified_at?: string | null;
  platform_role?: string;
  is_suspended?: boolean;
  suspended_at?: string | null;
  suspended_reason?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type AuthArtist = {
  id: number;
  user_id: number;
  name: string;
  email: string;
  bio?: string | null;
  profile_image_url?: string | null;
  hero_video_url?: string | null;
  hero_video_poster_url?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type AuthTokens = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  access_expires_at: string;
  refresh_expires_at: string;
};

export type LoginRequest = {
  email: string;
  password: string;
};

export type GoogleLoginRequest = {
  id_token: string;
  allow_signup?: boolean;
  mode?: string;
};

export type LoginResponse = AuthTokens & {
  // Temporary backend compatibility alias.
  // Native code must use access_token instead.
  token?: string;
  user: AuthUser;
};

export type RegisterRequest = {
  name: string;
  email: string;
  password: string;
};

export type RegisterResponse = {
  message?: string;
  user?: AuthUser;
};

export type RefreshRequest = {
  refresh_token: string;
};

export type RefreshResponse = AuthTokens;

export type LogoutRequest = {
  refresh_token: string;
};

export type MessageResponse = {
  message: string;
};

export type VerifyEmailRequest = {
  token: string;
};

export type ResendVerificationRequest = {
  email: string;
};

export type ForgotPasswordRequest = {
  email: string;
};

export type ResetPasswordRequest = {
  token: string;
  password: string;
};

export type MeResponse = {
  user: AuthUser;
  artist?: AuthArtist | null;
};
