package models

import "time"

// AdminOverview holds the platform counters shown on the admin
// dashboard. Every value comes from a real database COUNT — no
// fabricated metrics.
type AdminOverview struct {
	TotalUsers     int64     `json:"total_users"`
	SuspendedUsers int64     `json:"suspended_users"`
	TotalArtists   int64     `json:"total_artists"`
	TotalTracks    int64     `json:"total_tracks"`
	TotalReleases  int64     `json:"total_releases"`
	TotalPodcasts  int64     `json:"total_podcasts"`
	TotalEpisodes  int64     `json:"total_episodes"`
	CurrentlyLive  int64     `json:"currently_live"`
	ScheduledLive  int64     `json:"scheduled_live"`
	OpenReports    int64     `json:"open_reports"`
	GeneratedAt    time.Time `json:"generated_at"`
}

// AdminUserListFilters describes the query parameters accepted by
// the admin user list endpoint.
type AdminUserListFilters struct {
	Search string
	Role   string
	Status string // "ACTIVE", "SUSPENDED", or "" for all
	Page   int
	Limit  int
}

// AdminUserSummary is a user row in the admin user list, enriched
// with the existence of an artist profile.
type AdminUserSummary struct {
	User

	HasArtistProfile bool `json:"has_artist_profile"`
}

// AdminUserList is the paginated admin user list response.
type AdminUserList struct {
	Users []AdminUserSummary `json:"users"`
	Total int64              `json:"total"`
	Page  int                `json:"page"`
	Limit int                `json:"limit"`
}

// AdminUserContentCounts breaks down the content owned by one user.
type AdminUserContentCounts struct {
	Tracks   int64 `json:"tracks"`
	Releases int64 `json:"releases"`
	Podcasts int64 `json:"podcasts"`
	Episodes int64 `json:"episodes"`
}

// AdminUserDetail is the inspect-user response: the account, its
// optional artist profile, and owned-content counts.
type AdminUserDetail struct {
	User          User
	Artist        *Artist
	ContentCounts AdminUserContentCounts `json:"content_counts"`
}

// AdminContentListFilters describes the shared query parameters for
// the admin content listings.
type AdminContentListFilters struct {
	Search string
	// Visibility is "ALL" (default), "HIDDEN", or "VISIBLE".
	Visibility string
	Page       int
	Limit      int
}

// AdminTrackSummary is a track row in the admin music listing.
type AdminTrackSummary struct {
	Music

	IsModerated      bool       `json:"is_moderated"`
	ModeratedAt      *time.Time `json:"moderated_at"`
	ModerationReason *string    `json:"moderation_reason,omitempty"`
}

type AdminTrackList struct {
	Tracks []AdminTrackSummary `json:"tracks"`
	Total  int64               `json:"total"`
	Page   int                 `json:"page"`
	Limit  int                 `json:"limit"`
}

// AdminReleaseSummary is a release row in the admin music listing.
type AdminReleaseSummary struct {
	Release

	ArtistName string `json:"artist_name"`

	IsModerated      bool       `json:"is_moderated"`
	ModeratedAt      *time.Time `json:"moderated_at"`
	ModerationReason *string    `json:"moderation_reason,omitempty"`
}

type AdminReleaseList struct {
	Releases []AdminReleaseSummary `json:"releases"`
	Total    int64                 `json:"total"`
	Page     int                   `json:"page"`
	Limit    int                   `json:"limit"`
}

// AdminManagedArtist is an artist row in the admin artist listing,
// joined with the owning account's status.
type AdminManagedArtist struct {
	Artist

	OwnerEmail       string `json:"owner_email"`
	OwnerIsSuspended bool   `json:"owner_is_suspended"`

	IsModerated      bool       `json:"is_moderated"`
	ModeratedAt      *time.Time `json:"moderated_at"`
	ModerationReason *string    `json:"moderation_reason,omitempty"`
}

type AdminArtistList struct {
	Artists []AdminManagedArtist `json:"artists"`
	Total   int64                `json:"total"`
	Page    int                  `json:"page"`
	Limit   int                  `json:"limit"`
}

// AdminManagedPodcast is a podcast row in the admin podcast listing,
// joined with the owning account's status.
type AdminManagedPodcast struct {
	Podcast

	OwnerEmail       string `json:"owner_email"`
	OwnerIsSuspended bool   `json:"owner_is_suspended"`

	IsModerated      bool       `json:"is_moderated"`
	ModeratedAt      *time.Time `json:"moderated_at"`
	ModerationReason *string    `json:"moderation_reason,omitempty"`
}

type AdminPodcastList struct {
	Podcasts []AdminManagedPodcast `json:"podcasts"`
	Total    int64                 `json:"total"`
	Page     int                   `json:"page"`
	Limit    int                   `json:"limit"`
}

// AdminManagedEpisode is an episode row in the admin podcast detail.
type AdminManagedEpisode struct {
	PodcastEpisode

	IsModerated      bool       `json:"is_moderated"`
	ModeratedAt      *time.Time `json:"moderated_at"`
	ModerationReason *string    `json:"moderation_reason,omitempty"`
}

// AdminLiveListFilters describes the query parameters accepted by
// the admin live session listing.
type AdminLiveListFilters struct {
	Search string

	// Status is "SCHEDULED", "LIVE", "ENDED", or "" for every
	// non-cancelled session.
	Status string

	Page  int
	Limit int
}

// AdminLiveSessionSummary is a live session row in the admin live
// listing, joined with its episode, podcast, and host account.
// Provider room identifiers and recording asset IDs stay
// server-side, exactly like every other live-session projection.
type AdminLiveSessionSummary struct {
	ID               string                     `json:"id"`
	EpisodeID        int64                      `json:"episode_id"`
	HostUserID       int                        `json:"host_user_id"`
	Status           PodcastLiveSessionStatus   `json:"status"`
	ScheduledStartAt time.Time                  `json:"scheduled_start_at"`
	StartedAt        *time.Time                 `json:"started_at"`
	EndedAt          *time.Time                 `json:"ended_at"`
	RecordingStatus  PodcastLiveRecordingStatus `json:"recording_status"`
	CreatedAt        time.Time                  `json:"created_at"`
	UpdatedAt        time.Time                  `json:"updated_at"`

	PodcastTitle    string               `json:"podcast_title"`
	EpisodeTitle    string               `json:"episode_title"`
	EpisodeStatus   PodcastEpisodeStatus `json:"episode_status"`
	HostName        string               `json:"host_name"`
	HostEmail       string               `json:"host_email"`
	HostIsSuspended bool                 `json:"host_is_suspended"`
}

// AdminLiveList is the paginated admin live listing response.
type AdminLiveList struct {
	Sessions []AdminLiveSessionSummary `json:"sessions"`
	Total    int64                     `json:"total"`
	Page     int                       `json:"page"`
	Limit    int                       `json:"limit"`
}
