import type {
  APIErrorResponse,
  Artist,
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  GoogleLoginRequest,
  LoginRequest,
  LoginResponse,
  MeResponse,
  RegisterRequest,
  RegisterResponse,
  ResendVerificationRequest,
  ResendVerificationResponse,
  ResetPasswordRequest,
  ResetPasswordResponse,
  User,
  VerifyEmailRequest,
  VerifyEmailResponse,
  RefreshSessionResponse,
} from "../types/auth";

import type { HomeRecommendation } from "../types/recommendation";

import type { SearchOptions, SearchResponse } from "../types/search";

import type {
  DiscoveryHeroResponse,
  DiscoveryResponse,
} from "../types/discovery";

import type { Music, UploadMusicInput } from "../types/music";
import type { MoodListResponse, MoodTracksResponse } from "../types/mood";

import type {
  CreatePlaylistInput,
  Playlist,
  PlaylistDetails,
  UpdatePlaylistInput,
} from "../types/playlist";

import type { ArtistProfileResponse } from "../types/artist";

import type {
  AddReleaseTrackInput,
  CreateReleaseInput,
  Release,
  ReleaseDetails,
  UpdateReleaseInput,
} from "../types/release";

import type {
  CreatePlaybackSessionInput,
  ListeningHistoryItem,
  PlaybackSession,
  UpdatePlaybackProgressInput,
} from "../types/playback";

import type {
  CreatePodcastEpisodeInput,
  CreatePodcastInput,
  Podcast,
  PodcastDetails,
  PodcastEpisode,
  UpdatePodcastEpisodeInput,
  UpdatePodcastEpisodeMediaInput,
  UpdatePodcastArtworkInput,
  UpdatePodcastInput,
} from "../types/podcast";

import type {
  CreatePodcastPlaybackSessionInput,
  PodcastContinueListeningItem,
  PodcastListeningHistoryItem,
  PodcastPlaybackSession,
  UpdatePodcastPlaybackProgressInput,
} from "../types/podcastPlayback";

import type {
  LiveAccessToken,
  PodcastLiveBroadcast,
  PodcastLiveDetails,
} from "../types/podcastLive";

import type {
  AnalyticsRange,
  CreatorAnalyticsOverview,
  CreatorAudienceAnalytics,
  CreatorLiveAnalytics,
  CreatorMusicAnalytics,
  CreatorPodcastAnalytics,
  CreatorTrackAnalytics,
} from "../types/creatorAnalytics";

import type {
  AdminArtistList,
  AdminAuditList,
  AdminLiveList,
  AdminOverview,
  AdminPodcastDetail,
  AdminPodcastList,
  AdminReleaseList,
  AdminReportList,
  AdminReportSummary,
  AdminTrackList,
  AdminUserDetail,
  AdminUserList,
  Report,
} from "../types/admin";

import type {
  AdminCatalogArtist,
  AdminCatalogArtistList,
  AdminCatalogRelease,
  CreateAdminCatalogReleaseInput,
  AdminCatalogArtistMediaResponse,
  UpdateAdminCatalogArtistMediaInput,
} from "../types/adminCatalog";

import type {
  AdminCatalogPublishResult,
  CatalogReleaseValidation,
} from "../types/adminCatalog";

import type {
  AdminCatalogTrack,
  CreateAdminCatalogTrackInput,
} from "../types/adminCatalog";

import type {
  AdminPromotionList,
  HomePromotion,
  PublicHomePromotions,
} from "../types/adminPromotion";
type AdminCatalogCreateReleaseResponse = {
  artist: AdminCatalogArtist;
  release: AdminCatalogRelease;
};

type AdminCatalogArtworkResponse = {
  release: AdminCatalogRelease;
};

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:8080/api/v1";

export const APP_DOWNLOAD_URL =
  (import.meta.env.VITE_APP_DOWNLOAD_URL as string | undefined)?.trim() ||
  (API_BASE_URL.startsWith("http://localhost") || API_BASE_URL.startsWith("http://127.0.0.1")
    ? `${API_BASE_URL.replace(/\/api\/v1\/?$/, "")}/salemx.apk?v=1.0.3`
    : "https://salemx.onrender.com/salemx.apk?v=1.0.3");

export const APP_UNIVERSAL_DOWNLOAD_URL =
  "https://media.salemx.com.ng/SalemX%20Public/mobile/salemx-mobile-v1.0.2-release.apk";

export type PublicPlatformSettings = {
  platform_name: string;
  logo_url: string | null;
  favicon_url: string | null;
};

export type PlatformMoodMedia = {
  video_url: string | null;
  updated_at: string;
};

export type PlatformGenreMedia = {
  video_url: string | null;
  updated_at: string;
};

export async function getPlatformSettings(): Promise<PublicPlatformSettings> {
  return request<PublicPlatformSettings>("/platform/settings");
}

export async function getPlatformMoodMedia(): Promise<PlatformMoodMedia> {
  return request<PlatformMoodMedia>("/platform/mood-media");
}

export async function updateAdminMoodVideo(
  video: File,
  token: string,
): Promise<PlatformMoodMedia> {
  const formData = new FormData();

  formData.append("video", video);

  return request<PlatformMoodMedia>("/admin/platform/mood-media/video", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
}

export async function getPlatformGenreMedia(): Promise<PlatformGenreMedia> {
  return request<PlatformGenreMedia>("/platform/genre-media");
}

export async function getHomePromotions(): Promise<PublicHomePromotions> {
  return request<PublicHomePromotions>("/home/promotions");
}

export async function updateAdminGenreVideo(
  video: File,
  token: string,
): Promise<PlatformGenreMedia> {
  const formData = new FormData();

  formData.append("video", video);

  return request<PlatformGenreMedia>("/admin/platform/genre-media/video", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
}

export async function updateAdminPlatformName(
  platformName: string,
  token: string,
): Promise<PublicPlatformSettings> {
  return request<PublicPlatformSettings>("/admin/platform/settings", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      platform_name: platformName,
    }),
  });
}

export async function updateAdminPlatformLogo(
  logo: File,
  token: string,
): Promise<PublicPlatformSettings> {
  const formData = new FormData();

  formData.append("logo", logo);

  return request<PublicPlatformSettings>("/admin/platform/settings/logo", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
}

export async function updateAdminPlatformFavicon(
  favicon: File,
  token: string,
): Promise<PublicPlatformSettings> {
  const formData = new FormData();

  formData.append("favicon", favicon);

  return request<PublicPlatformSettings>("/admin/platform/settings/favicon", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
}

export async function resetAdminPlatformFavicon(
  token: string,
): Promise<PublicPlatformSettings> {
  return request<PublicPlatformSettings>("/admin/platform/settings/favicon", {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export const ACCESS_TOKEN_KEY = "music_access_token";

export const REFRESH_TOKEN_KEY = "music_refresh_token";

const AUTH_SESSION_EVENT = "music-auth-session-changed";

export function readStoredAccessToken(): string | null {
  return sessionStorage.getItem(ACCESS_TOKEN_KEY);
}

export function readStoredRefreshToken(): string | null {
  return sessionStorage.getItem(REFRESH_TOKEN_KEY);
}

export function saveStoredAuthSession(
  accessToken: string,
  refreshToken: string,
): void {
  sessionStorage.setItem(ACCESS_TOKEN_KEY, accessToken);

  sessionStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);

  window.dispatchEvent(new Event(AUTH_SESSION_EVENT));
}

export function clearStoredAuthSession(): void {
  sessionStorage.removeItem(ACCESS_TOKEN_KEY);

  sessionStorage.removeItem(REFRESH_TOKEN_KEY);

  window.dispatchEvent(new Event(AUTH_SESSION_EVENT));
}

export function subscribeAuthSession(listener: () => void): () => void {
  window.addEventListener(AUTH_SESSION_EVENT, listener);

  return () => {
    window.removeEventListener(AUTH_SESSION_EVENT, listener);
  };
}

let refreshPromise: Promise<RefreshSessionResponse> | null = null;

async function performSessionRefresh(): Promise<RefreshSessionResponse> {
  const refreshToken = readStoredRefreshToken();

  if (!refreshToken) {
    throw new APIError(
      "Your session has expired. Please sign in again.",
      401,
      "SESSION_EXPIRED",
    );
  }

  const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      refresh_token: refreshToken,
    }),
  });

  if (!response.ok) {
    clearStoredAuthSession();

    let message = "Your session has expired. Please sign in again.";

    let code = "SESSION_EXPIRED";

    try {
      const body = (await response.json()) as APIErrorResponse;

      if (body.error?.message) {
        message = body.error.message;
      }

      if (body.error?.code) {
        code = body.error.code;
      }
    } catch {
      // Non-JSON refresh failure.
    }

    throw new APIError(message, response.status, code);
  }

  const session = (await response.json()) as RefreshSessionResponse;

  if (!session.access_token || !session.refresh_token) {
    clearStoredAuthSession();

    throw new APIError(
      "The server returned an invalid session.",
      401,
      "INVALID_SESSION_RESPONSE",
    );
  }

  saveStoredAuthSession(session.access_token, session.refresh_token);

  return session;
}

async function refreshSessionSingleFlight(): Promise<RefreshSessionResponse> {
  if (!refreshPromise) {
    refreshPromise = performSessionRefresh().finally(() => {
      refreshPromise = null;
    });
  }

  return refreshPromise;
}

function hasBearerAuthorization(headers?: HeadersInit): boolean {
  if (!headers) {
    return false;
  }

  const normalized = new Headers(headers);

  return Boolean(normalized.get("Authorization")?.startsWith("Bearer "));
}

export class APIError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);

    this.name = "APIError";
    this.status = status;
    this.code = code;
  }
}

function requirePositiveIntegerID(value: number, resourceName: string): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new APIError(
      `${resourceName} ID must be a positive integer`,
      0,
      "INVALID_RESOURCE_ID",
    );
  }

  return value;
}

export async function request<T>(
  path: string,
  options: RequestInit = {},
  allowRefresh = true,
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: new Headers(options.headers),
  });

  const shouldRefresh =
    response.status === 401 &&
    allowRefresh &&
    path !== "/auth/login" &&
    path !== "/auth/refresh" &&
    hasBearerAuthorization(options.headers) &&
    Boolean(readStoredRefreshToken());

  if (shouldRefresh) {
    const session = await refreshSessionSingleFlight();

    const retryHeaders = new Headers(options.headers);

    retryHeaders.set("Authorization", `Bearer ${session.access_token}`);

    return request<T>(
      path,
      {
        ...options,
        headers: retryHeaders,
      },
      false,
    );
  }

  if (!response.ok) {
    let message = "Something went wrong";

    let code = "";

    try {
      const body = (await response.json()) as APIErrorResponse;

      if (body.error?.message) {
        message = body.error.message;
      }

      if (body.error?.code) {
        code = body.error.code;
      }
    } catch {
      // Response did not contain JSON.
    }

    throw new APIError(message, response.status, code);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export async function registerUser(
  payload: RegisterRequest,
): Promise<RegisterResponse> {
  return request<RegisterResponse>("/auth/register", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function loginUser(payload: LoginRequest): Promise<LoginResponse> {
  return request<LoginResponse>("/auth/login", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function loginWithGoogle(
  payload: GoogleLoginRequest,
): Promise<LoginResponse> {
  return request<LoginResponse>("/auth/google", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function verifyEmail(
  payload: VerifyEmailRequest,
): Promise<VerifyEmailResponse> {
  return request<VerifyEmailResponse>("/auth/verify-email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function resendVerification(
  payload: ResendVerificationRequest,
): Promise<ResendVerificationResponse> {
  return request<ResendVerificationResponse>("/auth/resend-verification", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function forgotPassword(
  payload: ForgotPasswordRequest,
): Promise<ForgotPasswordResponse> {
  return request<ForgotPasswordResponse>("/auth/forgot-password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function resetPassword(
  payload: ResetPasswordRequest,
): Promise<ResetPasswordResponse> {
  return request<ResetPasswordResponse>("/auth/reset-password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function getMe(token: string): Promise<MeResponse> {
  return request<MeResponse>("/me", {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function createArtistProfile(token: string): Promise<Artist> {
  return request<Artist>("/artists/profile", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function getMusic(): Promise<Music[]> {
  return request<Music[]>("/music");
}

export async function getHomeRecommendations(
  token?: string | null,
): Promise<HomeRecommendation> {
  if (token) {
    return request<HomeRecommendation>("/me/recommendations", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  }

  return request<HomeRecommendation>("/recommendations");
}

export async function getMoods(): Promise<MoodListResponse> {
  return request<MoodListResponse>("/moods");
}

export async function getMyTrackMoods(
  musicID: number,
  token: string,
): Promise<MoodListResponse> {
  return request<MoodListResponse>(`/me/music/${musicID}/moods`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function updateMyTrackMoods(
  musicID: number,
  moodIDs: number[],
  token: string,
): Promise<MoodListResponse> {
  return request<MoodListResponse>(`/me/music/${musicID}/moods`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      mood_ids: moodIDs,
    }),
  });
}

export async function getMoodTracks(slug: string): Promise<MoodTracksResponse> {
  return request<MoodTracksResponse>(`/moods/${encodeURIComponent(slug)}`);
}

export async function uploadMusic(
  payload: UploadMusicInput,
  token: string,
): Promise<Music> {
  const formData = new FormData();

  formData.append("artist_name", payload.artistName);

  formData.append("song_title", payload.songTitle);

  formData.append("genre", payload.genre);

  for (const moodID of payload.moodIds) {
    formData.append("mood_ids", String(moodID));
  }

  formData.append("audio_key", `${Date.now()}-${payload.audio.name}`);

  formData.append("image", payload.image);

  formData.append("audio", payload.audio);

  return request<Music>("/music", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
}

export async function uploadMusicBatch(
  items: import("../types/music").BulkUploadMusicItem[],
  token: string,
  options: import("../types/music").BulkUploadMusicOptions = {},
): Promise<import("../types/music").BulkUploadMusicResult[]> {
  if (items.length === 0) {
    return [];
  }

  const requestedConcurrency = options.concurrency ?? 3;

  const concurrency = Math.max(1, Math.min(requestedConcurrency, items.length));

  const results: Array<
    import("../types/music").BulkUploadMusicResult | undefined
  > = new Array(items.length);

  let nextIndex = 0;

  async function worker() {
    while (true) {
      const index = nextIndex;

      if (index >= items.length) {
        return;
      }

      nextIndex += 1;

      const item = items[index];

      options.onProgress?.({
        clientId: item.clientId,
        status: "uploading",
      });

      try {
        const music = await uploadMusic(item.payload, token);

        const result: import("../types/music").BulkUploadMusicResult = {
          clientId: item.clientId,
          status: "success",
          music,
        };

        results[index] = result;

        options.onProgress?.({
          clientId: item.clientId,
          status: "success",
          music,
        });
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Unable to upload this track.";

        const result: import("../types/music").BulkUploadMusicResult = {
          clientId: item.clientId,
          status: "failed",
          error: message,
        };

        results[index] = result;

        options.onProgress?.({
          clientId: item.clientId,
          status: "failed",
          error: message,
        });
      }
    }
  }

  const workers = Array.from(
    {
      length: concurrency,
    },
    () => worker(),
  );

  await Promise.all(workers);

  return results.filter(
    (result): result is import("../types/music").BulkUploadMusicResult =>
      result !== undefined,
  );
}

export async function getLikedMusic(token: string): Promise<Music[]> {
  return request<Music[]>("/me/liked-music", {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function likeMusic(
  musicID: number,
  token: string,
): Promise<Music> {
  return request<Music>(`/music/${musicID}/like`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function unlikeMusic(
  musicID: number,
  token: string,
): Promise<Music> {
  return request<Music>(`/music/${musicID}/like`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function createPlaylist(
  payload: CreatePlaylistInput,
  token: string,
): Promise<Playlist> {
  return request<Playlist>("/playlists", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function getMyPlaylists(token: string): Promise<Playlist[]> {
  return request<Playlist[]>("/me/playlists", {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function getPlaylist(
  playlistID: number,
  token: string,
): Promise<PlaylistDetails> {
  return request<PlaylistDetails>(`/playlists/${playlistID}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function updatePlaylist(
  playlistID: number,
  payload: UpdatePlaylistInput,
  token: string,
): Promise<Playlist> {
  return request<Playlist>(`/playlists/${playlistID}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function deletePlaylist(
  playlistID: number,
  token: string,
): Promise<void> {
  await request<void>(`/playlists/${playlistID}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function addTrackToPlaylist(
  playlistID: number,
  musicID: number,
  token: string,
): Promise<{ message: string }> {
  return request<{ message: string }>(
    `/playlists/${playlistID}/tracks/${musicID}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

export async function removeTrackFromPlaylist(
  playlistID: number,
  musicID: number,
  token: string,
): Promise<void> {
  await request<void>(`/playlists/${playlistID}/tracks/${musicID}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function getArtistProfile(
  artistID: number,
): Promise<ArtistProfileResponse> {
  return request<ArtistProfileResponse>(`/artists/${artistID}`);
}

export async function getArtistReleases(artistID: number): Promise<Release[]> {
  return request<Release[]>(`/artists/${artistID}/releases`);
}

export async function getRelease(releaseID: number): Promise<ReleaseDetails> {
  return request<ReleaseDetails>(`/releases/${releaseID}`);
}

export async function getMyReleases(token: string): Promise<Release[]> {
  return request<Release[]>("/me/releases", {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function getMyRelease(
  releaseID: number,
  token: string,
): Promise<ReleaseDetails> {
  return request<ReleaseDetails>(`/me/releases/${releaseID}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function createRelease(
  payload: CreateReleaseInput,
  token: string,
): Promise<Release> {
  return request<Release>("/releases", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function updateRelease(
  releaseID: number,
  payload: UpdateReleaseInput,
  token: string,
): Promise<Release> {
  return request<Release>(`/releases/${releaseID}`, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function deleteRelease(
  releaseID: number,
  token: string,
): Promise<void> {
  await request<void>(`/releases/${releaseID}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function addTrackToRelease(
  releaseID: number,
  musicID: number,
  payload: AddReleaseTrackInput,
  token: string,
): Promise<ReleaseDetails> {
  return request<ReleaseDetails>(`/releases/${releaseID}/tracks/${musicID}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function removeTrackFromRelease(
  releaseID: number,
  musicID: number,
  token: string,
): Promise<void> {
  await request<void>(`/releases/${releaseID}/tracks/${musicID}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function searchMusic(
  options: SearchOptions,
): Promise<SearchResponse> {
  const params = new URLSearchParams();

  params.set("q", options.query);

  if (options.type) {
    params.set("type", options.type);
  }

  if (options.sort) {
    params.set("sort", options.sort);
  }

  if (options.genre?.trim()) {
    params.set("genre", options.genre.trim());
  }

  if (options.page) {
    params.set("page", String(options.page));
  }

  if (options.limit) {
    params.set("limit", String(options.limit));
  }

  return request<SearchResponse>(`/search?${params.toString()}`);
}

export async function getDiscovery(): Promise<DiscoveryResponse> {
  return request<DiscoveryResponse>("/discover");
}

export async function getHeroArtists(): Promise<DiscoveryHeroResponse> {
  return request<DiscoveryHeroResponse>("/discovery/hero-artists");
}

export async function updateArtistProfile(
  formData: FormData,
  token: string,
): Promise<import("../types/auth").Artist> {
  return request<import("../types/auth").Artist>("/me/artist-profile", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
}

export { API_BASE_URL };

export async function getTrackLyrics(
  musicID: number,
): Promise<import("../types/lyrics").TrackLyrics> {
  return request<import("../types/lyrics").TrackLyrics>(
    `/music/${musicID}/lyrics`,
  );
}

export type SaveTrackLyricsInput = {
  lyrics_type: import("../types/lyrics").LyricsType;
  language_code: string;
  plain_lyrics: string;
  synced_lines: import("../types/lyrics").LyricLine[];
};
export async function saveTrackLyrics(
  musicID: number,
  payload: SaveTrackLyricsInput,
  token: string,
): Promise<import("../types/lyrics").TrackLyrics> {
  return request<import("../types/lyrics").TrackLyrics>(
    `/music/${musicID}/lyrics`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );
}

export async function deleteTrackLyrics(
  musicID: number,
  token: string,
): Promise<void> {
  await request<void>(`/music/${musicID}/lyrics`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

// -----------------------------------------------------------------
// Playback tracking (Phase 3.8)
// -----------------------------------------------------------------

export async function createPlaybackSession(
  payload: CreatePlaybackSessionInput,
  token: string,
): Promise<PlaybackSession> {
  return request<PlaybackSession>("/playback/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function getPlaybackSession(
  sessionID: string,
  token: string,
): Promise<PlaybackSession> {
  return request<PlaybackSession>(`/playback/sessions/${sessionID}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function updatePlaybackProgress(
  sessionID: string,
  payload: UpdatePlaybackProgressInput,
  token: string,
): Promise<PlaybackSession> {
  return request<PlaybackSession>(`/playback/sessions/${sessionID}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function completePlaybackSession(
  sessionID: string,
  payload: UpdatePlaybackProgressInput,
  token: string,
  keepalive = false,
): Promise<PlaybackSession> {
  return request<PlaybackSession>(`/playback/sessions/${sessionID}/complete`, {
    method: "POST",
    keepalive,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function getListeningHistory(
  token: string,
  limit = 20,
  offset = 0,
): Promise<ListeningHistoryItem[]> {
  return request<ListeningHistoryItem[]>(
    `/me/listening-history?limit=${limit}&offset=${offset}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

// -----------------------------------------------------------------
// Podcast playback tracking (Phase 4.1)
//
// Dedicated podcast endpoints. Podcast episode ids must
// never be sent to the music playback session functions
// above.
// -----------------------------------------------------------------

export async function createPodcastPlaybackSession(
  payload: CreatePodcastPlaybackSessionInput,
  token: string,
): Promise<PodcastPlaybackSession> {
  return request<PodcastPlaybackSession>("/podcast-playback/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function getPodcastPlaybackSession(
  sessionID: string,
  token: string,
): Promise<PodcastPlaybackSession> {
  return request<PodcastPlaybackSession>(
    `/podcast-playback/sessions/${sessionID}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

export async function updatePodcastPlaybackProgress(
  sessionID: string,
  payload: UpdatePodcastPlaybackProgressInput,
  token: string,
): Promise<PodcastPlaybackSession> {
  return request<PodcastPlaybackSession>(
    `/podcast-playback/sessions/${sessionID}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );
}

export async function completePodcastPlaybackSession(
  sessionID: string,
  payload: UpdatePodcastPlaybackProgressInput,
  token: string,
  keepalive = false,
): Promise<PodcastPlaybackSession> {
  return request<PodcastPlaybackSession>(
    `/podcast-playback/sessions/${sessionID}/complete`,
    {
      method: "POST",
      keepalive,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );
}

export async function getPodcastListeningHistory(
  token: string,
  limit = 20,
  offset = 0,
): Promise<PodcastListeningHistoryItem[]> {
  return request<PodcastListeningHistoryItem[]>(
    `/me/podcast-listening-history?limit=${limit}&offset=${offset}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

export async function getPodcastContinueListening(
  token: string,
  limit = 20,
  offset = 0,
): Promise<PodcastContinueListeningItem[]> {
  return request<PodcastContinueListeningItem[]>(
    `/me/podcast-continue-listening?limit=${limit}&offset=${offset}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

// -----------------------------------------------------------------
// Artist following (Phase 3.9)
// -----------------------------------------------------------------

export async function getArtistFollowerCount(
  artistID: number,
): Promise<import("../types/follow").ArtistFollowerCount> {
  return request<import("../types/follow").ArtistFollowerCount>(
    `/artists/${artistID}/followers/count`,
  );
}

export async function getArtistFollowStatus(
  artistID: number,
  token: string,
): Promise<import("../types/follow").ArtistFollowStatus> {
  return request<import("../types/follow").ArtistFollowStatus>(
    `/artists/${artistID}/follow`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

export async function followArtist(
  artistID: number,
  token: string,
): Promise<import("../types/follow").ArtistFollowStatus> {
  return request<import("../types/follow").ArtistFollowStatus>(
    `/artists/${artistID}/follow`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

export async function unfollowArtist(
  artistID: number,
  token: string,
): Promise<import("../types/follow").ArtistFollowStatus> {
  return request<import("../types/follow").ArtistFollowStatus>(
    `/artists/${artistID}/follow`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

// -----------------------------------------------------------------
// Podcasts (Phase 4.0)
// -----------------------------------------------------------------

export async function getPublishedPodcasts(
  limit = 20,
  offset = 0,
): Promise<Podcast[]> {
  return request<Podcast[]>(`/podcasts?limit=${limit}&offset=${offset}`);
}

export async function getPublicPodcast(
  podcastID: number,
): Promise<PodcastDetails> {
  return request<PodcastDetails>(`/podcasts/${podcastID}`);
}

export async function getPublicPodcastBySlug(
  slug: string,
): Promise<PodcastDetails> {
  return request<PodcastDetails>(`/podcasts/slug/${encodeURIComponent(slug)}`);
}

export async function getPublicPodcastEpisode(
  episodeID: number,
): Promise<PodcastEpisode> {
  return request<PodcastEpisode>(`/podcast-episodes/${episodeID}`);
}

export async function getMyPodcasts(token: string): Promise<Podcast[]> {
  return request<Podcast[]>("/me/podcasts", {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function getMyPodcast(
  podcastID: number,
  token: string,
): Promise<PodcastDetails> {
  return request<PodcastDetails>(`/me/podcasts/${podcastID}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function createPodcast(
  payload: CreatePodcastInput,
  token: string,
): Promise<Podcast> {
  return request<Podcast>("/podcasts", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function updatePodcast(
  podcastID: number,
  payload: UpdatePodcastInput,
  token: string,
): Promise<Podcast> {
  return request<Podcast>(`/me/podcasts/${podcastID}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function updatePodcastArtwork(
  podcastID: number,
  payload: UpdatePodcastArtworkInput,
  token: string,
): Promise<Podcast> {
  const formData = new FormData();

  formData.append("artwork", payload.artwork);

  return request<Podcast>(`/me/podcasts/${podcastID}/artwork`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
}

export async function deletePodcast(
  podcastID: number,
  token: string,
): Promise<void> {
  return request<void>(`/me/podcasts/${podcastID}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function createPodcastEpisode(
  podcastID: number,
  payload: CreatePodcastEpisodeInput,
  token: string,
): Promise<PodcastEpisode> {
  return request<PodcastEpisode>(`/me/podcasts/${podcastID}/episodes`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function updatePodcastEpisode(
  episodeID: number,
  payload: UpdatePodcastEpisodeInput,
  token: string,
): Promise<PodcastEpisode> {
  return request<PodcastEpisode>(`/me/podcast-episodes/${episodeID}`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

export async function updatePodcastEpisodeMedia(
  episodeID: number,
  payload: UpdatePodcastEpisodeMediaInput,
  token: string,
): Promise<PodcastEpisode> {
  const formData = new FormData();

  if (payload.audio) {
    formData.append("audio", payload.audio);
  }

  if (payload.artwork) {
    formData.append("artwork", payload.artwork);
  }

  return request<PodcastEpisode>(`/me/podcast-episodes/${episodeID}/media`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
}

export async function deletePodcastEpisode(
  episodeID: number,
  token: string,
): Promise<void> {
  return request<void>(`/me/podcast-episodes/${episodeID}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

// -------------------------
// Podcast live sessions
// -------------------------

export async function schedulePodcastLiveEpisode(
  episodeID: number,
  scheduledStartAt: string,
  token: string,
): Promise<PodcastLiveDetails> {
  return request<PodcastLiveDetails>(
    `/me/podcast-episodes/${episodeID}/live/schedule`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        scheduled_start_at: scheduledStartAt,
      }),
    },
  );
}

export async function getOwnedPodcastLive(
  episodeID: number,
  token: string,
): Promise<PodcastLiveDetails> {
  return request<PodcastLiveDetails>(`/me/podcast-episodes/${episodeID}/live`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

export async function goLiveNowPodcastEpisode(
  episodeID: number,
  token: string,
): Promise<PodcastLiveDetails> {
  return request<PodcastLiveDetails>(
    `/me/podcast-episodes/${episodeID}/live/go-live-now`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

export async function startPodcastLive(
  episodeID: number,
  token: string,
): Promise<PodcastLiveDetails> {
  return request<PodcastLiveDetails>(
    `/me/podcast-episodes/${episodeID}/live/start`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

export async function endPodcastLive(
  episodeID: number,
  token: string,
): Promise<PodcastLiveDetails> {
  return request<PodcastLiveDetails>(
    `/me/podcast-episodes/${episodeID}/live/end`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

export async function cancelPodcastLive(
  episodeID: number,
  token: string,
): Promise<PodcastLiveDetails> {
  return request<PodcastLiveDetails>(
    `/me/podcast-episodes/${episodeID}/live/cancel`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

// Publishes the finished recording of an ENDED live session
// as the episode's regular audio (ENDED -> PUBLISHED).
export async function publishPodcastLiveRecording(
  sessionID: string,
  token: string,
): Promise<PodcastLiveDetails> {
  return request<PodcastLiveDetails>(
    `/me/podcast-live-sessions/${sessionID}/publish-recording`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

export async function getPodcastLiveHostToken(
  sessionID: string,
  token: string,
): Promise<LiveAccessToken> {
  return request<LiveAccessToken>(
    `/podcast-live-sessions/${sessionID}/host-token`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  );
}

// Anonymous listening: token is optional. When present it
// only stabilizes the listener identity server-side.
export async function getPodcastLiveListenerToken(
  sessionID: string,
  token?: string,
): Promise<LiveAccessToken> {
  const headers: Record<string, string> = {};

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return request<LiveAccessToken>(
    `/podcast-live-sessions/${sessionID}/listener-token`,
    {
      method: "POST",
      headers,
    },
  );
}

export async function getUpcomingPodcastLive(
  limit = 20,
  offset = 0,
): Promise<PodcastLiveBroadcast[]> {
  return request<PodcastLiveBroadcast[]>(
    `/podcast-live/upcoming?limit=${limit}&offset=${offset}`,
  );
}

export async function getCurrentPodcastLive(
  limit = 20,
  offset = 0,
): Promise<PodcastLiveBroadcast[]> {
  return request<PodcastLiveBroadcast[]>(
    `/podcast-live/current?limit=${limit}&offset=${offset}`,
  );
}

export async function getPodcastLive(
  sessionID: string,
): Promise<PodcastLiveBroadcast> {
  return request<PodcastLiveBroadcast>(`/podcast-live/${sessionID}`);
}

// =========================
// ADMIN
// =========================

export type AdminContentQuery = {
  search?: string;
  visibility?: string;
  page?: number;
  limit?: number;
};

function buildAdminContentParams(query: AdminContentQuery): URLSearchParams {
  const params = new URLSearchParams();

  if (query.search?.trim()) {
    params.set("search", query.search.trim());
  }

  if (query.visibility) {
    params.set("visibility", query.visibility);
  }

  if (query.page) {
    params.set("page", String(query.page));
  }

  if (query.limit) {
    params.set("limit", String(query.limit));
  }

  return params;
}

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
  };
}

export async function getAdminOverview(token: string): Promise<AdminOverview> {
  return request<AdminOverview>("/admin/overview", {
    headers: authHeaders(token),
  });
}

export type AdminUserQuery = {
  search?: string;
  role?: string;
  status?: string;
  page?: number;
  limit?: number;
};

export async function getAdminUsers(
  token: string,
  query: AdminUserQuery,
): Promise<AdminUserList> {
  const params = new URLSearchParams();

  if (query.search?.trim()) {
    params.set("search", query.search.trim());
  }

  if (query.role) {
    params.set("role", query.role);
  }

  if (query.status) {
    params.set("status", query.status);
  }

  if (query.page) {
    params.set("page", String(query.page));
  }

  if (query.limit) {
    params.set("limit", String(query.limit));
  }

  return request<AdminUserList>(`/admin/users?${params.toString()}`, {
    headers: authHeaders(token),
  });
}

export async function getAdminUser(
  token: string,
  userID: number,
): Promise<AdminUserDetail> {
  return request<AdminUserDetail>(`/admin/users/${userID}`, {
    headers: authHeaders(token),
  });
}

export async function suspendAdminUser(
  token: string,
  userID: number,
  reason: string,
): Promise<User> {
  return request<User>(`/admin/users/${userID}/suspend`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      reason,
    }),
  });
}

export async function restoreAdminUser(
  token: string,
  userID: number,
): Promise<User> {
  return request<User>(`/admin/users/${userID}/restore`, {
    method: "POST",
    headers: authHeaders(token),
  });
}

export async function setAdminUserRole(
  token: string,
  userID: number,
  platformRole: string,
): Promise<User> {
  return request<User>(`/admin/users/${userID}/role`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      platform_role: platformRole,
    }),
  });
}

export async function deleteAdminUser(
  token: string,
  userID: number,
  reason?: string,
): Promise<{ message: string; user_id: number }> {
  return request<{ message: string; user_id: number }>(`/admin/users/${userID}`, {
    method: "DELETE",
    headers: {
      ...authHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      reason: reason || "",
    }),
  });
}

export async function getAdminTracks(
  token: string,
  query: AdminContentQuery,
): Promise<AdminTrackList> {
  return request<AdminTrackList>(
    `/admin/music?${buildAdminContentParams(query).toString()}`,
    {
      headers: authHeaders(token),
    },
  );
}

export async function hideAdminTrack(
  token: string,
  trackID: number,
  reason: string,
): Promise<void> {
  return request<void>(`/admin/music/${trackID}/hide`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      reason,
    }),
  });
}

export async function restoreAdminTrack(
  token: string,
  trackID: number,
): Promise<void> {
  return request<void>(`/admin/music/${trackID}/restore`, {
    method: "POST",
    headers: authHeaders(token),
  });
}

export async function getAdminReleases(
  token: string,
  query: AdminContentQuery,
): Promise<AdminReleaseList> {
  return request<AdminReleaseList>(
    `/admin/releases?${buildAdminContentParams(query).toString()}`,
    {
      headers: authHeaders(token),
    },
  );
}

export async function hideAdminRelease(
  token: string,
  releaseID: number,
  reason: string,
): Promise<void> {
  return request<void>(`/admin/releases/${releaseID}/hide`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      reason,
    }),
  });
}

export async function restoreAdminRelease(
  token: string,
  releaseID: number,
): Promise<void> {
  return request<void>(`/admin/releases/${releaseID}/restore`, {
    method: "POST",
    headers: authHeaders(token),
  });
}

export async function getAdminArtists(
  token: string,
  query: AdminContentQuery,
): Promise<AdminArtistList> {
  return request<AdminArtistList>(
    `/admin/artists?${buildAdminContentParams(query).toString()}`,
    {
      headers: authHeaders(token),
    },
  );
}

export async function hideAdminArtist(
  token: string,
  artistID: number,
  reason: string,
): Promise<void> {
  return request<void>(`/admin/artists/${artistID}/hide`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      reason,
    }),
  });
}

export async function restoreAdminArtist(
  token: string,
  artistID: number,
): Promise<void> {
  return request<void>(`/admin/artists/${artistID}/restore`, {
    method: "POST",
    headers: authHeaders(token),
  });
}

export async function getAdminPodcasts(
  token: string,
  query: AdminContentQuery,
): Promise<AdminPodcastList> {
  return request<AdminPodcastList>(
    `/admin/podcasts?${buildAdminContentParams(query).toString()}`,
    {
      headers: authHeaders(token),
    },
  );
}

export async function getAdminPodcast(
  token: string,
  podcastID: number,
): Promise<AdminPodcastDetail> {
  return request<AdminPodcastDetail>(`/admin/podcasts/${podcastID}`, {
    headers: authHeaders(token),
  });
}

export async function hideAdminPodcast(
  token: string,
  podcastID: number,
  reason: string,
): Promise<void> {
  return request<void>(`/admin/podcasts/${podcastID}/hide`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      reason,
    }),
  });
}

export async function restoreAdminPodcast(
  token: string,
  podcastID: number,
): Promise<void> {
  return request<void>(`/admin/podcasts/${podcastID}/restore`, {
    method: "POST",
    headers: authHeaders(token),
  });
}

export async function hideAdminEpisode(
  token: string,
  episodeID: number,
  reason: string,
): Promise<void> {
  return request<void>(`/admin/podcast-episodes/${episodeID}/hide`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      reason,
    }),
  });
}

export async function restoreAdminEpisode(
  token: string,
  episodeID: number,
): Promise<void> {
  return request<void>(`/admin/podcast-episodes/${episodeID}/restore`, {
    method: "POST",
    headers: authHeaders(token),
  });
}

export type AdminLiveQuery = {
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
};

export async function getAdminLiveSessions(
  token: string,
  query: AdminLiveQuery,
): Promise<AdminLiveList> {
  const params = new URLSearchParams();

  if (query.search?.trim()) {
    params.set("search", query.search.trim());
  }

  if (query.status) {
    params.set("status", query.status);
  }

  if (query.page) {
    params.set("page", String(query.page));
  }

  if (query.limit) {
    params.set("limit", String(query.limit));
  }

  return request<AdminLiveList>(`/admin/live?${params.toString()}`, {
    headers: authHeaders(token),
  });
}

export async function forceEndAdminLiveSession(
  token: string,
  sessionID: string,
): Promise<void> {
  return request<void>(`/admin/live/${sessionID}/force-end`, {
    method: "POST",
    headers: authHeaders(token),
  });
}

export type AdminReportQuery = {
  status?: string;
  targetType?: string;
  page?: number;
  limit?: number;
};

export async function getAdminReports(
  token: string,
  query: AdminReportQuery,
): Promise<AdminReportList> {
  const params = new URLSearchParams();

  if (query.status) {
    params.set("status", query.status);
  }

  if (query.targetType) {
    params.set("target_type", query.targetType);
  }

  if (query.page) {
    params.set("page", String(query.page));
  }

  if (query.limit) {
    params.set("limit", String(query.limit));
  }

  return request<AdminReportList>(`/admin/reports?${params.toString()}`, {
    headers: authHeaders(token),
  });
}

export async function getAdminReport(
  token: string,
  reportID: number,
): Promise<AdminReportSummary> {
  return request<AdminReportSummary>(`/admin/reports/${reportID}`, {
    headers: authHeaders(token),
  });
}

export async function reviewAdminReport(
  token: string,
  reportID: number,
): Promise<Report> {
  return request<Report>(`/admin/reports/${reportID}/review`, {
    method: "POST",
    headers: authHeaders(token),
  });
}

export async function resolveAdminReport(
  token: string,
  reportID: number,
  resolutionNote: string,
): Promise<Report> {
  return request<Report>(`/admin/reports/${reportID}/resolve`, {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      resolution_note: resolutionNote,
    }),
  });
}

export async function dismissAdminReport(
  token: string,
  reportID: number,
): Promise<Report> {
  return request<Report>(`/admin/reports/${reportID}/dismiss`, {
    method: "POST",
    headers: authHeaders(token),
  });
}

export type AdminAuditQuery = {
  action?: string;
  targetType?: string;
  page?: number;
  limit?: number;
};

export async function getAdminAuditLog(
  token: string,
  query: AdminAuditQuery,
): Promise<AdminAuditList> {
  const params = new URLSearchParams();

  if (query.action?.trim()) {
    params.set("action", query.action.trim());
  }

  if (query.targetType?.trim()) {
    params.set("target_type", query.targetType.trim());
  }

  if (query.page) {
    params.set("page", String(query.page));
  }

  if (query.limit) {
    params.set("limit", String(query.limit));
  }

  return request<AdminAuditList>(`/admin/audit-log?${params.toString()}`, {
    headers: authHeaders(token),
  });
}

// =========================
// ADMIN CATALOG
// =========================

export type AdminCatalogArtistQuery = {
  search?: string;
  page?: number;
  limit?: number;
};

export async function getAdminCatalogArtists(
  token: string,
  query: AdminCatalogArtistQuery = {},
): Promise<AdminCatalogArtistList> {
  const params = new URLSearchParams();

  if (query.search?.trim()) {
    params.set("search", query.search.trim());
  }

  if (query.page) {
    params.set("page", String(query.page));
  }

  if (query.limit) {
    params.set("limit", String(query.limit));
  }

  const queryString = params.toString();

  return request<AdminCatalogArtistList>(
    `/admin/artists${queryString ? `?${queryString}` : ""}`,
    {
      headers: authHeaders(token),
    },
  );
}

export async function updateAdminCatalogArtistMedia(
  token: string,
  artistID: number,
  input: UpdateAdminCatalogArtistMediaInput,
): Promise<AdminCatalogArtist> {
  const safeArtistID = requirePositiveIntegerID(artistID, "Artist");

  if (!input.profile_image && !input.hero_video && !input.hero_video_poster) {
    throw new APIError(
      "Choose at least one artist media file to upload",
      0,
      "ARTIST_MEDIA_REQUIRED",
    );
  }

  const form = new FormData();

  if (input.profile_image) {
    form.append("profile_image", input.profile_image);
  }

  if (input.hero_video) {
    form.append("hero_video", input.hero_video);
  }

  if (input.hero_video_poster) {
    form.append("hero_video_poster", input.hero_video_poster);
  }

  const response = await request<AdminCatalogArtistMediaResponse>(
    `/admin/catalog/artists/${safeArtistID}/media`,
    {
      method: "PATCH",
      headers: authHeaders(token),
      body: form,
    },
  );

  if (
    !response.artist ||
    !Number.isInteger(response.artist.id) ||
    response.artist.id <= 0
  ) {
    throw new APIError(
      "Artist media update returned an invalid artist object",
      0,
      "INVALID_API_RESPONSE",
    );
  }

  if (response.artist.id !== safeArtistID) {
    throw new APIError(
      "Artist media response does not match the requested artist",
      0,
      "INVALID_API_RESPONSE",
    );
  }

  return response.artist;
}

export async function createAdminCatalogRelease(
  token: string,
  payload: CreateAdminCatalogReleaseInput,
): Promise<AdminCatalogRelease> {
  const response = await request<AdminCatalogCreateReleaseResponse>(
    "/admin/catalog/releases",
    {
      method: "POST",
      headers: {
        ...authHeaders(token),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    },
  );

  if (
    !response.release ||
    !Number.isInteger(response.release.id) ||
    response.release.id <= 0
  ) {
    throw new APIError(
      "Catalog release creation returned an invalid release object",
      0,
      "INVALID_API_RESPONSE",
    );
  }

  return response.release;
}

export async function uploadAdminCatalogArtwork(
  token: string,
  releaseID: number,
  artwork: File,
): Promise<AdminCatalogRelease> {
  const safeReleaseID = requirePositiveIntegerID(releaseID, "Release");

  const form = new FormData();
  form.append("artwork", artwork);

  const response = await request<AdminCatalogArtworkResponse>(
    `/admin/catalog/releases/${safeReleaseID}/artwork`,
    {
      method: "PUT",
      headers: authHeaders(token),
      body: form,
    },
  );

  if (
    !response.release ||
    !Number.isInteger(response.release.id) ||
    response.release.id <= 0
  ) {
    throw new APIError(
      "Catalog artwork upload returned an invalid release object",
      0,
      "INVALID_API_RESPONSE",
    );
  }

  if (response.release.id !== safeReleaseID) {
    throw new APIError(
      "Catalog artwork response does not match the requested release",
      0,
      "INVALID_API_RESPONSE",
    );
  }

  return response.release;
}

export type CreateReportInput = {
  target_type: string;
  target_id: string;
  category: string;
  description: string;
};

export async function createReport(
  token: string,
  payload: CreateReportInput,
): Promise<Report> {
  return request<Report>("/me/reports", {
    method: "POST",
    headers: {
      ...authHeaders(token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
}

// =========================
// CREATOR ANALYTICS
// =========================

export async function getCreatorAnalyticsOverview(
  token: string,
  range: AnalyticsRange = "30d",
): Promise<CreatorAnalyticsOverview> {
  return request<CreatorAnalyticsOverview>(
    `/me/analytics/overview?range=${encodeURIComponent(range)}`,
    {
      headers: authHeaders(token),
    },
  );
}

export async function getCreatorMusicAnalytics(
  token: string,
  range: AnalyticsRange = "30d",
): Promise<CreatorMusicAnalytics> {
  return request<CreatorMusicAnalytics>(
    `/me/analytics/music?range=${encodeURIComponent(range)}`,
    {
      headers: authHeaders(token),
    },
  );
}

export async function getCreatorPodcastAnalytics(
  token: string,
  range: AnalyticsRange = "30d",
): Promise<CreatorPodcastAnalytics> {
  return request<CreatorPodcastAnalytics>(
    `/me/analytics/podcasts?range=${encodeURIComponent(range)}`,
    {
      headers: authHeaders(token),
    },
  );
}

export async function getCreatorLiveAnalytics(
  token: string,
  range: AnalyticsRange = "30d",
): Promise<CreatorLiveAnalytics> {
  return request<CreatorLiveAnalytics>(
    `/me/analytics/live?range=${encodeURIComponent(range)}`,
    {
      headers: authHeaders(token),
    },
  );
}

export async function getCreatorAudienceAnalytics(
  token: string,
  range: AnalyticsRange = "30d",
): Promise<CreatorAudienceAnalytics> {
  return request<CreatorAudienceAnalytics>(
    `/me/analytics/audience?range=${encodeURIComponent(range)}`,
    {
      headers: authHeaders(token),
    },
  );
}

export async function getCreatorTrackAnalytics(
  token: string,
  trackID: number,
  range: AnalyticsRange = "30d",
): Promise<CreatorTrackAnalytics> {
  return request<CreatorTrackAnalytics>(
    `/me/analytics/tracks/${trackID}?range=${encodeURIComponent(range)}`,
    {
      headers: authHeaders(token),
    },
  );
}

export async function validateAdminCatalogRelease(
  token: string,
  releaseID: number,
): Promise<CatalogReleaseValidation> {
  const safeReleaseID = requirePositiveIntegerID(releaseID, "Release");

  return request<CatalogReleaseValidation>(
    `/admin/catalog/releases/${safeReleaseID}/validation`,
    {
      method: "GET",
      headers: authHeaders(token),
    },
  );
}

export async function publishAdminCatalogRelease(
  token: string,
  releaseID: number,
): Promise<AdminCatalogPublishResult> {
  const safeReleaseID = requirePositiveIntegerID(releaseID, "Release");

  return request<AdminCatalogPublishResult>(
    `/admin/catalog/releases/${safeReleaseID}/publish`,
    {
      method: "POST",
      headers: authHeaders(token),
    },
  );
}

export async function createAdminCatalogTrack(
  token: string,
  releaseID: number,
  input: CreateAdminCatalogTrackInput,
): Promise<AdminCatalogTrack> {
  const safeReleaseID = requirePositiveIntegerID(releaseID, "Release");

  const form = new FormData();

  form.append("song_title", input.song_title);
  form.append("genre", input.genre);

  for (const moodID of input.mood_ids) {
    form.append("mood_ids", String(moodID));
  }
  form.append("track_number", String(input.track_number));
  form.append("audio", input.audio);

  if (input.audio_key?.trim()) {
    form.append("audio_key", input.audio_key.trim());
  }

  return request<AdminCatalogTrack>(
    `/admin/catalog/releases/${safeReleaseID}/tracks`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: form,
    },
  );
}

// =========================
// ADMIN HOME PROMOTIONS
// =========================

export async function getAdminHomePromotions(
  token: string,
): Promise<AdminPromotionList> {
  return request<AdminPromotionList>("/admin/home-promotions", {
    headers: authHeaders(token),
  });
}

export async function createAdminHomePromotionWithMedia(
  token: string,
  formData: FormData,
): Promise<HomePromotion> {
  return request<HomePromotion>("/admin/home-promotions/media", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
}

export async function setAdminHomePromotionActive(
  token: string,
  promotionID: number,
  isActive: boolean,
): Promise<HomePromotion> {
  return request<HomePromotion>(
    `/admin/home-promotions/${promotionID}/active`,
    {
      method: "PATCH",
      headers: {
        ...authHeaders(token),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        is_active: isActive,
      }),
    },
  );
}

export async function deleteAdminHomePromotion(
  token: string,
  promotionID: number,
): Promise<void> {
  return request<void>(`/admin/home-promotions/${promotionID}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
}

export async function getMyMusic(token: string): Promise<Music[]> {
  return request<Music[]>("/me/music", { headers: { Authorization: `Bearer ${token}` } });
}
export async function deleteMusic(token: string, id: number): Promise<void> {
  return request<void>(`/music/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
}
export async function deleteAdminMusic(token: string, id: number): Promise<void> {
  return request<void>(`/admin/music/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
}
