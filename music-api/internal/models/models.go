package models

import "time"

type Music struct {
	ID            int       `json:"id"`
	ArtistID      *int      `json:"artist_id"`
	ReleaseID     *int      `json:"release_id"`
	TrackNumber   *int      `json:"track_number"`
	ArtistName    string    `json:"artist_name"`
	SongTitle     string    `json:"song_title"`
	Genre         string    `json:"genre"`
	ImageURL      string    `json:"image_url"`
	ImagePublicID string    `json:"image_public_id"`
	AudioURL          string    `json:"audio_url"`
	AudioPublicID     string    `json:"audio_public_id"`
	DataSaverAudioURL string    `json:"data_saver_audio_url,omitempty"`
	AudioKey          string    `json:"audio_key"`
	Likes         int       `json:"likes"`
	Loves         int       `json:"loves"`
	Rating        float64   `json:"rating"`
	AllowReelsSync bool     `json:"allow_reels_sync"`
	DatePosted    time.Time `json:"date_posted"`
}

type Artist struct {
	ID     int `json:"id"`
	UserID int `json:"user_id,omitempty"`

	Name  string `json:"name"`
	Email string `json:"email"`

	PasswordHash string `json:"-"`

	Bio *string `json:"bio,omitempty"`

	ProfileImageURL      *string `json:"profile_image_url,omitempty"`
	ProfileImagePublicID *string `json:"-"`

	HeroVideoURL      *string `json:"hero_video_url,omitempty"`
	HeroVideoPublicID *string `json:"-"`

	HeroVideoPosterURL      *string `json:"hero_video_poster_url,omitempty"`
	HeroVideoPosterPublicID *string `json:"-"`

	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

// Platform roles for the admin authorization system.
//
// ARTIST is deliberately NOT a platform role: artist profiles are an
// optional per-user capability stored in the artists table.
const (
	PlatformRoleUser       = "USER"
	PlatformRoleAdmin      = "ADMIN"
	PlatformRoleSuperAdmin = "SUPER_ADMIN"
)

// IsValidPlatformRole reports whether the value is one of the
// recognized platform roles.
func IsValidPlatformRole(
	role string,
) bool {
	return role == PlatformRoleUser ||
		role == PlatformRoleAdmin ||
		role == PlatformRoleSuperAdmin
}

type User struct {
	ID              int        `json:"id"`
	Name            string     `json:"name"`
	Email           string     `json:"email"`
	PasswordHash    string     `json:"-"`
	EmailVerified   bool       `json:"email_verified"`
	EmailVerifiedAt *time.Time `json:"email_verified_at"`
	PlatformRole    string     `json:"platform_role"`
	IsSuspended     bool       `json:"is_suspended"`
	SuspendedAt     *time.Time `json:"suspended_at"`
	SuspendedReason *string    `json:"suspended_reason,omitempty"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
}

type EmailVerificationToken struct {
	ID        int64      `json:"id"`
	UserID    int        `json:"user_id"`
	TokenHash string     `json:"-"`
	ExpiresAt time.Time  `json:"expires_at"`
	UsedAt    *time.Time `json:"used_at"`
	CreatedAt time.Time  `json:"created_at"`
}

type Playlist struct {
	IsCollaborative bool      `json:"is_collaborative"`
	ID              int64     `json:"id"`
	UserID          int       `json:"user_id"`
	Name            string    `json:"name"`
	Description     string    `json:"description"`
	IsPublic        bool      `json:"is_public"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`
}

type PlaylistDetails struct {
	CanAddTracks bool     `json:"can_add_tracks"`
	Playlist     Playlist `json:"playlist"`
	Tracks       []Music  `json:"tracks"`
}
