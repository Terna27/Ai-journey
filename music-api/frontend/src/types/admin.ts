import type {
  Artist,
  User,
} from './auth'

import type { Music } from './music'

import type {
  Podcast,
  PodcastEpisode,
  PodcastEpisodeStatus,
} from './podcast'

import type { Release } from './release'

// Platform roles assigned to accounts. ADMIN and SUPER_ADMIN unlock
// the /admin surface; only SUPER_ADMIN may change roles.
export type PlatformRole =
  | 'USER'
  | 'ADMIN'
  | 'SUPER_ADMIN'

export type AdminOverview = {
  total_users: number
  suspended_users: number
  total_artists: number
  total_tracks: number
  total_releases: number
  total_podcasts: number
  total_episodes: number
  currently_live: number
  scheduled_live: number
  open_reports: number
  generated_at: string
}

export type AdminUserSummary =
  User & {
    has_artist_profile: boolean
  }

export type AdminUserList = {
  users: AdminUserSummary[]
  total: number
  page: number
  limit: number
}

export type AdminUserContentCounts = {
  tracks: number
  releases: number
  podcasts: number
  episodes: number
}

// The backend flattens the user and optional artist rows into one
// object alongside the content counts.
export type AdminUserDetail =
  User &
    Partial<Artist> & {
      content_counts: AdminUserContentCounts
    }

export type AdminModerationState = {
  is_moderated: boolean
  moderated_at: string | null
  moderation_reason?: string | null
}

export type AdminTrackSummary =
  Music &
    AdminModerationState

export type AdminTrackList = {
  tracks: AdminTrackSummary[]
  total: number
  page: number
  limit: number
}

export type AdminReleaseSummary =
  Release & {
    artist_name: string
  } & AdminModerationState

export type AdminReleaseList = {
  releases: AdminReleaseSummary[]
  total: number
  page: number
  limit: number
}

export type AdminManagedArtist =
  Artist & {
    owner_email: string
    owner_is_suspended: boolean
  } & AdminModerationState

export type AdminArtistList = {
  artists: AdminManagedArtist[]
  total: number
  page: number
  limit: number
}

export type AdminManagedPodcast =
  Podcast & {
    owner_email: string
    owner_is_suspended: boolean
  } & AdminModerationState

export type AdminPodcastList = {
  podcasts: AdminManagedPodcast[]
  total: number
  page: number
  limit: number
}

export type AdminManagedEpisode =
  PodcastEpisode &
    AdminModerationState

export type AdminPodcastDetail = {
  podcast: AdminManagedPodcast
  episodes: AdminManagedEpisode[]
}

export type AdminLiveSessionStatus =
  | 'SCHEDULED'
  | 'LIVE'
  | 'ENDED'

export type AdminLiveSessionSummary = {
  id: string
  episode_id: number
  host_user_id: number
  status: AdminLiveSessionStatus
  scheduled_start_at: string
  started_at: string | null
  ended_at: string | null
  recording_status: string
  created_at: string
  updated_at: string
  podcast_title: string
  episode_title: string
  episode_status: PodcastEpisodeStatus
  host_name: string
  host_email: string
  host_is_suspended: boolean
}

export type AdminLiveList = {
  sessions: AdminLiveSessionSummary[]
  total: number
  page: number
  limit: number
}

export type ReportTargetType =
  | 'USER'
  | 'ARTIST'
  | 'TRACK'
  | 'RELEASE'
  | 'PODCAST'
  | 'PODCAST_EPISODE'
  | 'LIVE_BROADCAST'

export type ReportCategory =
  | 'SPAM'
  | 'HARASSMENT'
  | 'INAPPROPRIATE_CONTENT'
  | 'COPYRIGHT'
  | 'IMPERSONATION'
  | 'OTHER'

export type ReportStatus =
  | 'OPEN'
  | 'UNDER_REVIEW'
  | 'RESOLVED'
  | 'DISMISSED'

export type Report = {
  id: number
  reporter_user_id: number
  target_type: ReportTargetType
  target_id: string
  category: ReportCategory
  description: string
  status: ReportStatus
  reviewed_by?: number | null
  resolution_note?: string | null
  created_at: string
  updated_at: string
}

export type AdminReportSummary =
  Report & {
    reporter_name: string
    reporter_email: string
  }

export type AdminReportList = {
  reports: AdminReportSummary[]
  total: number
  page: number
  limit: number
}

export type AdminAuditEntry = {
  id: number
  actor_user_id: number
  actor_name: string
  actor_email: string
  action: string
  target_type: string
  target_id: string
  metadata: Record<string, unknown>
  created_at: string
}

export type AdminAuditList = {
  entries: AdminAuditEntry[]
  total: number
  page: number
  limit: number
}
