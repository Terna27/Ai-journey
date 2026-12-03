package models

import "time"

type ReelVisibility string

const (
	ReelVisibilityPublic    ReelVisibility = "PUBLIC"
	ReelVisibilityFollowers ReelVisibility = "FOLLOWERS"
	ReelVisibilityPrivate   ReelVisibility = "PRIVATE"
)

type ReelProcessingStatus string

const (
	ReelProcessingPending    ReelProcessingStatus = "PENDING"
	ReelProcessingProcessing ReelProcessingStatus = "PROCESSING"
	ReelProcessingReady      ReelProcessingStatus = "READY"
	ReelProcessingFailed     ReelProcessingStatus = "FAILED"
)

type ReelModerationStatus string

const (
	ReelModerationPending  ReelModerationStatus = "PENDING"
	ReelModerationApproved ReelModerationStatus = "APPROVED"
	ReelModerationRejected ReelModerationStatus = "REJECTED"
	ReelModerationBlocked  ReelModerationStatus = "BLOCKED"
)

type Reel struct {
	ID int64 `json:"id"`

	CreatorUserID int64  `json:"creator_user_id"`
	ArtistID      *int64 `json:"artist_id,omitempty"`

	VideoURL      string  `json:"video_url"`
	VideoPublicID *string `json:"-"`

	PosterURL      *string `json:"poster_url,omitempty"`
	PosterPublicID *string `json:"-"`

	Caption *string `json:"caption,omitempty"`

	MusicID          *int64  `json:"music_id,omitempty"`
	PodcastEpisodeID *int64  `json:"podcast_episode_id,omitempty"`
	LiveSessionID    *string `json:"live_session_id,omitempty"`

	DurationMS int64 `json:"duration_ms"`

	MusicStartMS        *int64  `json:"music_start_ms,omitempty"`
	MusicEndMS          *int64  `json:"music_end_ms,omitempty"`
	MusicVolume         float64 `json:"music_volume"`
	OriginalAudioVolume float64 `json:"original_audio_volume"`
	OriginalAudioMuted  bool    `json:"original_audio_muted"`

	Visibility       ReelVisibility       `json:"visibility"`
	ProcessingStatus ReelProcessingStatus `json:"processing_status"`
	ModerationStatus ReelModerationStatus `json:"moderation_status"`

	RenderAttempts int     `json:"render_attempts,omitempty"`
	RenderError    *string `json:"render_error,omitempty"`
	EditManifest   *string `json:"edit_manifest,omitempty"`

	PublishedAt *time.Time `json:"published_at,omitempty"`

	ViewCount    int64 `json:"view_count"`
	LikeCount    int64 `json:"like_count"`
	CommentCount int64 `json:"comment_count"`
	SaveCount    int64 `json:"save_count"`
	ShareCount   int64 `json:"share_count"`

	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
	DeletedAt *time.Time `json:"deleted_at,omitempty"`
}

type ReelLiveBroadcast struct {
	SessionID        string    `json:"session_id"`
	Status           string    `json:"status"`
	Title            string    `json:"title"`
	EpisodeID        int64     `json:"episode_id"`
	EpisodeTitle     string    `json:"episode_title"`
	PodcastTitle     string    `json:"podcast_title"`
	ArtworkURL       *string   `json:"artwork_url,omitempty"`
	ScheduledStartAt time.Time `json:"scheduled_start_at"`
	// TotalListenerEntries records cumulative token-authorized entry issuances from
	// podcast_live_listeners. It represents total historical entries, not verified
	// real-time concurrent attendees.
	TotalListenerEntries int64 `json:"total_listener_entries"`
}

type ReelFeedItem struct {
	Reel Reel `json:"reel"`

	Creator *ReelCreatorSummary `json:"creator,omitempty"`
	Artist  *ReelArtistSummary  `json:"artist,omitempty"`
	Music   *ReelMusicSummary   `json:"music,omitempty"`

	LiveBroadcast *ReelLiveBroadcast `json:"live_broadcast"`

	Viewer ReelViewerState `json:"viewer"`
}

type ReelCreatorSummary struct {
	UserID int64   `json:"user_id"`
	Name   string  `json:"name"`
	Avatar *string `json:"avatar,omitempty"`
}

type ReelArtistSummary struct {
	ID              int64   `json:"id"`
	Name            string  `json:"name"`
	ProfileImageURL *string `json:"profile_image_url,omitempty"`
}

type ReelMusicSummary struct {
	ID         int64   `json:"id"`
	Title      string  `json:"title"`
	ArtistName string  `json:"artist_name"`
	ImageURL   *string `json:"image_url,omitempty"`
	AudioURL   *string `json:"audio_url,omitempty"`
}

type ReelViewerState struct {
	Liked           bool `json:"liked"`
	Saved           bool `json:"saved"`
	FollowedCreator bool `json:"followed_creator"`
}

type ReelFeedResponse struct {
	Items      []ReelFeedItem `json:"items"`
	NextCursor *string        `json:"next_cursor,omitempty"`
	HasMore    bool           `json:"has_more"`
}

type ReelEditClip struct {
	URL      string  `json:"url"`
	PublicID *string `json:"public_id,omitempty"`
	StartMS  int64   `json:"start_ms"`
	EndMS    int64   `json:"end_ms"`
	Speed    float64 `json:"speed"`
	Volume   float64 `json:"volume"`
	IsMuted  bool    `json:"is_muted"`
}

type ReelEditTextOverlay struct {
	ID        string  `json:"id"`
	Text      string  `json:"text"`
	FontSize  int     `json:"font_size"`
	Color     string  `json:"color"`
	PositionX float64 `json:"position_x"`
	PositionY float64 `json:"position_y"`
	StartMS   int64   `json:"start_ms"`
	EndMS     int64   `json:"end_ms"`
}

type ReelEditSticker struct {
	ID        string  `json:"id"`
	Emoji     string  `json:"emoji"`
	PositionX float64 `json:"position_x"`
	PositionY float64 `json:"position_y"`
	Scale     float64 `json:"scale"`
	StartMS   int64   `json:"start_ms"`
	EndMS     int64   `json:"end_ms"`
}

type ReelEditAudioTrack struct {
	MusicID  *int64   `json:"music_id,omitempty"`
	StartMS  int64    `json:"start_ms"`         // Project timeline start (ms)
	EndMS    int64    `json:"end_ms"`           // Project timeline end (ms)
	OffsetMS int64    `json:"offset_ms"`        // Source song offset start (ms)
	Volume   *float64 `json:"volume,omitempty"` // Music volume level (0 to 1)
}

type ReelEditManifest struct {
	Clips           []ReelEditClip        `json:"clips,omitempty"`
	Filter          string                `json:"filter,omitempty"`
	FilterIntensity *float64              `json:"filter_intensity,omitempty"`
	TextOverlays    []ReelEditTextOverlay `json:"text_overlays,omitempty"`
	Stickers        []ReelEditSticker     `json:"stickers,omitempty"`
	AudioTrack      *ReelEditAudioTrack   `json:"audio_track,omitempty"`
}
